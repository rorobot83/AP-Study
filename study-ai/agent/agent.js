// ============================================================
// THE AGENT: the part that talks to Claude.
//
// chat()           -> a conversation with Coach that can use tools
// makeFlashcards() -> flashcards on any topic
// makeQuiz()       -> AP-style multiple-choice questions
// gradeWriting()   -> scores an SAQ / LEQ / DBQ with the AP rubric
// ============================================================
import Anthropic from '@anthropic-ai/sdk';
import { AsyncLocalStorage } from 'node:async_hooks';
import { getCourse, clampUnit } from './courses.js';
import { coachPrompt, flashcardPrompt, quizPrompt, gradePrompt, RUBRICS } from './prompts.js';
import { toolDefinitions, runTool, OUTPUT_SHAPES } from './tools.js';
import { store, progressSummary } from '../store.js';
import { MAX_LENGTH } from '../limits.js';

const MODEL = process.env.MODEL || 'claude-sonnet-5-5';
// A cheaper, faster model for simple jobs (flashcards). Falls back to MODEL.
const MODEL_FAST = process.env.MODEL_FAST || MODEL;
const MAX_TOOL_ROUNDS = 3; // each round is a separate paid call, so keep this small

// The client reads ANTHROPIC_API_KEY from your .env file.
// (Tests swap in a fake client so they don't cost money.)
let client = null;
export function setClient(c) {
  client = c;
}
function getClient() {
  if (!client) {
    // Retries busy (429/529) answers with backoff. ANTHROPIC_WORKSPACE_ID is only needed for an
    // API key that isn't tied to a workspace (Console, Settings, Workspaces, copy the ID).
    const workspace = process.env.ANTHROPIC_WORKSPACE_ID;
    client = new Anthropic({
      maxRetries: 3,
      ...(workspace ? { defaultHeaders: { 'anthropic-workspace-id': workspace } } : {}),
    });
  }
  return client;
}

// ---------- Token tracking ----------
// Every AI call made inside withUsage() adds its tokens to the tally, so the server can apply the
// hidden daily token cap. Cache reads are 90% cheaper, so they count as a tenth.
const usageScope = new AsyncLocalStorage();
export async function withUsage(fn) {
  const tally = { tokens: 0 };
  const result = await usageScope.run(tally, fn);
  return { result, tokens: tally.tokens };
}
async function create(params) {
  const res = await getClient().messages.create(params);
  const u = res?.usage || {};
  const tally = usageScope.getStore();
  if (tally) {
    tally.tokens += (u.input_tokens || 0) + (u.output_tokens || 0) + (u.cache_creation_input_tokens || 0)
      + Math.round((u.cache_read_input_tokens || 0) / 10);
  }
  return res;
}

// ---------- Chat with tools ----------
// messages: [{ role: "user" | "assistant", content: "text" }, ...]  (the last one must be from the user)
export async function chat({ studentId, courseId, messages }) {
  const course = getCourse(courseId);
  const ctx = { studentId, courseId, course, actions: [] };
  const summary = progressSummary(await store.getProgress(studentId, courseId, course));

  // Keep the last 10 messages: enough to follow the conversation, and later messages don't get pricier.
  const convo = cleanMessages(messages).slice(-10);
  while (convo.length && convo[0].role !== 'user') convo.shift();
  if (!convo.length || convo[convo.length - 1].role !== 'user') {
    throw httpError(400, 'messages must end with a message from the user');
  }

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const res = await create({
      model: MODEL,
      max_tokens: 1500,
      // The long course notes and rubrics are cached, so repeat calls cost less.
      system: [{ type: 'text', text: coachPrompt(course, summary), cache_control: { type: 'ephemeral' } }],
      tools: toolDefinitions,
      messages: convo,
    });

    // Claude is finished: return its words plus anything it did.
    if (res.stop_reason !== 'tool_use') {
      return { reply: textOf(res), actions: ctx.actions };
    }

    // Claude asked to use one or more tools: run them and send back the results.
    convo.push({ role: 'assistant', content: res.content });
    const results = [];
    for (const block of res.content) {
      if (block.type !== 'tool_use') continue;
      const output = await runTool(block.name, block.input, ctx);
      results.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(output) });
    }
    convo.push({ role: 'user', content: results });
  }

  return { reply: "Sorry, I got stuck on that one. Could you ask it a different way?", actions: ctx.actions };
}

// ---------- Flashcards ----------
export async function makeFlashcards({ studentId, courseId, topic, unit, count = 8, save = false }) {
  const course = getCourse(courseId);
  if (!topic) throw httpError(400, 'topic is required');
  count = clamp(count, 1, 20);
  const avoid = studentId ? (await store.getCards(studentId, courseId)).map((c) => c.term).slice(0, 200) : [];
  const data = await structured(flashcardPrompt(course, { topic, unit, count, avoid }), OUTPUT_SHAPES.flashcards, 3000, MODEL_FAST);
  let cards = (data.cards || []).slice(0, count).map((c) => ({ ...c, unit: clampUnit(course, c.unit) }));
  if (save && studentId) cards = await store.addCards(studentId, courseId, cards);
  return { cards };
}

// ---------- Quiz ----------
export async function makeQuiz({ studentId, courseId, units, count = 10, focus = '' }) {
  const course = getCourse(courseId);
  count = clamp(count, 1, 20);
  const real = new Set(course.units.map((u) => u.n));
  units = (Array.isArray(units) ? units : []).map(Number).filter((n) => real.has(n));
  if (!units.length) units = [...real];
  const summary = studentId ? progressSummary(await store.getProgress(studentId, courseId, course)) : 'Unknown.';
  const data = await structured(quizPrompt(course, { units, count, focus, progressSummary: summary }), OUTPUT_SHAPES.quiz, 6000);
  const questions = (data.questions || [])
    .filter((q) => Array.isArray(q.choices) && q.choices.length === 4 && q.answerIndex >= 0 && q.answerIndex < 4)
    .map((q) => ({ ...q, unit: clampUnit(course, q.unit) ?? units[0] }));
  return { questions };
}

// ---------- Grade writing ----------
export async function gradeWriting({ courseId, type, prompt, response, documents }) {
  const course = getCourse(courseId);
  type = String(type || '').toUpperCase();
  if (!course.writing.includes(type)) throw httpError(400, `type must be one of: ${course.writing.join(', ')}`);
  if (!response || response.trim().length < 20) throw httpError(400, 'response is too short to grade');
  const data = await structured(gradePrompt(course, { type, prompt, response, documents }), OUTPUT_SHAPES.grade, 3000);
  const max = RUBRICS[type].max;
  // Never trust the AI's arithmetic: keep each row within 0...its max, and the total within the rubric.
  const rows = (data.rows || []).map((r) => {
    const rowMax = clamp(r.max, 0, max);
    return { ...r, max: rowMax, points: Math.min(rowMax, Math.max(0, Math.round(Number(r.points) || 0))) };
  });
  const total = Math.min(max, rows.reduce((s, r) => s + r.points, 0));
  return { type, ...data, rows, total, max };
}

// ---------- Helpers ----------

// Ask Claude for data in an exact shape by requiring it to call a "return_..." tool.
async function structured(prompt, shape, maxTokens, model = MODEL) {
  const res = await create({
    model,
    max_tokens: maxTokens,
    tools: [shape],
    tool_choice: { type: 'tool', name: shape.name },
    messages: [{ role: 'user', content: prompt }],
  });
  const block = res.content.find((b) => b.type === 'tool_use');
  if (!block) throw httpError(502, 'The AI did not return data. Please try again.');
  return block.input;
}

function textOf(res) {
  return res.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim();
}

// Only allow plain text messages from the app, and merge back-to-back messages from the same side.
function cleanMessages(messages) {
  if (!Array.isArray(messages)) throw httpError(400, 'messages must be a list');
  const out = [];
  for (const m of messages) {
    if (!m || !['user', 'assistant'].includes(m.role)) continue;
    // Student messages are capped (the server already rejects longer ones); Coach's own replies can be longer.
    const max = m.role === 'user' ? MAX_LENGTH.message : 8000;
    const content = String(m.content ?? '').slice(0, max).trim();
    if (!content) continue;
    const last = out[out.length - 1];
    if (last && last.role === m.role) last.content += '\n\n' + content;
    else out.push({ role: m.role, content });
  }
  return out;
}

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Number(n) || lo));

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}