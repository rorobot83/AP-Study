// ============================================================
// LIMITS: keeps AI costs and abuse under control.
//
// Every AI route (/api/chat, /api/flashcards, /api/quiz, /api/grade) runs:
//   aiSwitch      -> AI_ENABLED must be "true", or AI answers 503 (the off switch)
//   verifiedEmail -> signed-in students must have verified their email (403)
//   rateLimit     -> REQUESTS_PER_MINUTE per student (429)
//   dailyLimit    -> DAILY_AI_LIMIT per student per day, and
//                    GLOBAL_DAILY_AI_LIMIT for the whole app per day
//
// Days roll over at midnight in DAY_TIMEZONE (default America/New_York).
// ============================================================
import { store } from './store.js';

// Largest text the server accepts, in characters.
export const MAX_LENGTH = {
  message: 2000, // one chat message from a student
  essay: 12000, // a response sent for scoring
  documents: 4000, // DBQ document notes
  prompt: 2000, // the essay question
  topic: 200, // flashcard topic and quiz focus
};

const num = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
export const dailyAILimit = () => num(process.env.DAILY_AI_LIMIT, 30);
export const globalDailyAILimit = () => num(process.env.GLOBAL_DAILY_AI_LIMIT, 5000);
// A hidden safety cap on AI tokens per student per day. Normal studying never gets near it;
// it stops very long chats or pasted walls of text from running up the bill.
export const dailyTokenLimit = () => num(process.env.DAILY_TOKEN_LIMIT, 150000);

// How many uses each AI request counts as. Bigger jobs cost more to run, so they count more.
// Keep in sync with AILimits.uses(for:) in the app's StudyAI.swift.
export const WRITING_USES = { SAQ: 1, DBQ: 3, SYNTHESIS: 3 }; // every other essay type: 2
export function usesFor(req) {
  if (req.path === '/api/grade') {
    const type = String(req.body?.type || '').toUpperCase();
    return WRITING_USES[type] ?? 2;
  }
  return 1; // chat message, AI flashcards, AI quiz
}
export const aiEnabled = () => process.env.AI_ENABLED === 'true';

// Today's date, like "2027-03-14", in the app's time zone.
export function today(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.DAY_TIMEZONE || 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

const refuse = (res, status, error, extra = {}) => res.status(status).json({ error, ...extra });

// ---- The off switch ----
export function aiSwitch(_req, res, next) {
  if (!aiEnabled()) {
    return refuse(res, 503, 'Coach is taking a short break. Flashcards, quizzes and games still work.', { reason: 'ai_off' });
  }
  next();
}

// ---- Verified email ----
// Anyone can make free accounts, so AI needs a verified email.
// (Unsigned requests only get this far when REQUIRE_LOGIN=false, i.e. while testing.)
export function verifiedEmail(req, res, next) {
  if (req.signedIn && !req.emailVerified) {
    return refuse(res, 403, 'Verify your email to use Coach.', { reason: 'email_not_verified' });
  }
  next();
}

// ---- Per-minute limit (in memory; resets when the server restarts) ----
const hits = new Map();
export function rateLimit(req, res, next) {
  const limit = num(process.env.REQUESTS_PER_MINUTE, 20);
  const key = req.studentId || req.ip;
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < 60_000);
  if (recent.length >= limit) {
    return refuse(res, 429, 'Too many requests. Wait a minute and try again.', { reason: 'per_minute' });
  }
  recent.push(now);
  hits.set(key, recent);
  next();
}

// Forget students whose last request was over a minute ago, so the map can't grow forever.
export function pruneHits(now = Date.now()) {
  for (const [key, times] of hits) {
    if (times.every((t) => now - t >= 60_000)) hits.delete(key);
  }
  return hits.size;
}
setInterval(pruneHits, 5 * 60_000).unref();

// ---- Daily limits (saved in the store, so restarts don't reset them) ----
export async function dailyLimit(req, res, next) {
  try {
    const day = today();
    const key = req.studentId || `ip:${req.ip}`;
    const used = await store.getAIUse(key, day);
    if (used.total >= globalDailyAILimit()) {
      return refuse(res, 503, 'Coach is very busy today. Please try again tomorrow. Flashcards, quizzes and games still work.', { reason: 'global_limit' });
    }
    // Allowed while at least 1 use is left, even if this request counts as more (no stuck last uses).
    if (used.student >= dailyAILimit()) {
      return refuse(res, 429, "You've used today's AI limit. It resets at midnight.", { reason: 'daily_limit', remaining: 0 });
    }
    if ((used.tokens || 0) >= dailyTokenLimit()) {
      return refuse(res, 429, "You've done a lot with Coach today. Take a break and come back after midnight. Flashcards, quizzes and games still work.", { reason: 'token_limit', remaining: 0 });
    }
    const uses = usesFor(req);
    const counted = await store.countAIUse(key, day, uses);
    // Remembered so the route can give the uses back if the AI fails, and record the tokens it used.
    res.locals.aiCharge = { key, day, uses };
    res.locals.aiRemaining = Math.max(0, dailyAILimit() - counted.student);
    next();
  } catch (err) {
    next(err);
  }
}

// How many AI uses this student has left today (for GET /api/usage).
export async function usageFor(studentId) {
  const used = await store.getAIUse(studentId, today());
  return { limit: dailyAILimit(), used: used.student, remaining: Math.max(0, dailyAILimit() - used.student) };
}

// ---- Size checks ----
export function checkLength(value, field, max) {
  if (value === undefined || value === null) return;
  if (String(value).length > max) {
    const e = new Error(`${field} is too long (limit ${max.toLocaleString('en-US')} characters).`);
    e.status = 400;
    throw e;
  }
}