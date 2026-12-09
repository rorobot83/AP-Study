// ============================================================
// SERVER: the web address your app talks to.
// Start it with:  npm start
// Then your app sends requests to http://localhost:3001/api/...
// ============================================================
import 'dotenv/config';
import express from 'express';
import Anthropic from '@anthropic-ai/sdk';
import cors from 'cors';
import { chat, makeFlashcards, makeQuiz, gradeWriting, withUsage } from './agent/agent.js';
import helmet from 'helmet';
import { COURSES, getCourse, clampUnit } from './agent/courses.js';
import { store } from './store.js';
import { identify, describeSignIn, signInEnabled, loginRequired, checkAppCheck, appCheckRequired } from './auth.js';
import { aiSwitch, verifiedEmail, rateLimit, dailyLimit, usageFor, checkLength, MAX_LENGTH, aiEnabled, dailyAILimit, globalDailyAILimit } from './limits.js';

const app = express();
app.set('trust proxy', 1); // behind Railway's proxy, so req.ip is the real client
app.use(helmet());

// One log line per request (no personal data): "POST /api/chat -> 403 (120 ms) reason=email_not_verified".
// Shows up in Railway's Deploy Logs, so you can see why a request failed.
app.use((req, res, next) => {
  if (process.env.NODE_ENV === 'test') return next();
  const started = Date.now();
  const json = res.json.bind(res);
  res.json = (body) => {
    res.locals.logReason = body?.reason || (res.statusCode >= 400 ? body?.error : undefined);
    return json(body);
  };
  res.on('finish', () => {
    if (req.path === '/' && req.method === 'GET') return; // skip Railway's health checks
    const reason = res.locals.logReason ? ` reason=${String(res.locals.logReason).slice(0, 120)}` : '';
    console.log(`${req.method} ${req.path} -> ${res.statusCode} (${Date.now() - started} ms)${reason}`);
  });
  next();
});
app.use(express.json({ limit: '200kb' }));

// Only let your own app call this server (set ALLOWED_ORIGIN in .env).
const origins = (process.env.ALLOWED_ORIGIN || '*').split(',').map((s) => s.trim());
app.use(cors({ origin: origins.includes('*') ? '*' : origins }));

// Wraps each route so errors become clean JSON messages for your app.
// AI routes also report how many AI uses the student has left today.
const route = (fn) => async (req, res) => {
  const charge = () => res.locals.aiCharge;
  try {
    const { result: data, tokens } = await withUsage(() => fn(req));
    if (charge() && tokens) {
      store.addAITokens(charge().key, charge().day, tokens).catch((e) => console.error('Could not record tokens:', e.message));
    }
    res.json(res.locals.aiRemaining === undefined ? data : { ...data, remaining: res.locals.aiRemaining });
  } catch (err) {
    // The AI request failed, so give the student back the uses it counted.
    if (charge()) {
      const { key, day, uses } = charge();
      res.locals.aiCharge = undefined;
      try {
        const counted = await store.countAIUse(key, day, -uses);
        res.locals.aiRemaining = Math.max(0, dailyAILimit() - counted.student);
      } catch (e) {
        console.error('Could not give back AI uses:', e.message);
      }
    }
    // Errors from Anthropic (the AI provider). Students get a plain message; the details go to the logs.
    if (err instanceof Anthropic.APIError) {
      console.error(`AI provider error ${err.status ?? ''}: ${err.message}`);
      const busy = err.status === 429 || err.status === 529 || !err.status || err.status >= 500;
      return res.status(503).json({
        error: busy
          ? 'Coach is busy right now. Wait a minute and try again.'
          : 'Coach is having trouble right now. Please try again later.',
        reason: busy ? 'ai_busy' : 'ai_provider',
      });
    }
    const status = err.status && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Something went wrong with the AI. Please try again.' : err.message });
  }
};

const need = (body, ...fields) => {
  for (const f of fields) {
    if (body[f] === undefined || body[f] === '') {
      const e = new Error(`${f} is required`);
      e.status = 400;
      throw e;
    }
  }
};

// Every /api request needs to know who the student is (and may need to be signed in).
const needStudent = (req) => {
  if (!req.studentId) {
    const e = new Error('studentId is required (or sign in)');
    e.status = 400;
    throw e;
  }
  return req.studentId;
};

// Rejects oversized text before it counts against the daily limit.
// check(body) throws a 400 for anything too long.
const sizes = (check) => (req, res, next) => {
  try {
    check(req.body || {});
    next();
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
};

// Every AI route: off switch, verified email, per-minute limit, size check, daily limit.
const ai = (check) => [aiSwitch, verifiedEmail, rateLimit, sizes(check), dailyLimit];

// ---- Health check: open http://localhost:3001 in a browser to see if it's running ----
app.get('/', (_req, res) =>
  res.json({ ok: true, courses: Object.keys(COURSES), signIn: { enabled: signInEnabled(), required: loginRequired() } }),
);

// Works out who is calling: checks the sign-in token, or falls back to studentId (see auth.js).
app.use('/api', checkAppCheck, identify);

// ---- Chat with Coach ----
// body: { course: "apush", messages: [{ role: "user", content: "Explain the Stamp Act" }] }
// returns: { reply: "...", actions: [ { type: "flashcards_added", cards: [...] } ] }
app.post('/api/chat', ai((b) => {
  for (const m of Array.isArray(b.messages) ? b.messages : []) {
    if (m?.role === 'user') checkLength(m.content, 'Your message', MAX_LENGTH.message);
  }
}), route(async (req) => {
  const { body } = req;
  need(body, 'course', 'messages');
  return chat({ studentId: needStudent(req), courseId: body.course, messages: body.messages });
}));

// ---- Make flashcards ----
// body: { course, topic: "New Deal", unit: 7, count: 8, save: true }
// returns: { cards: [{ term, definition, unit }] }
app.post('/api/flashcards', ai((b) => checkLength(b.topic, 'Topic', MAX_LENGTH.topic)), route(async (req) => {
  const { body } = req;
  need(body, 'course', 'topic');
  return makeFlashcards({ ...body, studentId: req.studentId, courseId: body.course });
}));

// ---- Make a quiz ----
// body: { course, units: [3, 4], count: 10, focus: "causes of the Revolution" }
// returns: { questions: [{ stimulus, source, question, choices[4], answerIndex, explanation, unit }] }
app.post('/api/quiz', ai((b) => checkLength(b.focus, 'Focus', MAX_LENGTH.topic)), route(async (req) => {
  const { body } = req;
  need(body, 'course');
  return makeQuiz({ ...body, studentId: req.studentId, courseId: body.course });
}));

// ---- Grade writing ----
// body: { course, type: "LEQ", prompt: "...", response: "...", documents: "..." (DBQ only, optional) }
// returns: { total, max, rows: [{ row, points, max, reason }], topFixes, exampleRewrite, encouragement }
app.post('/api/grade', ai((b) => {
  checkLength(b.response, 'Your response', MAX_LENGTH.essay);
  checkLength(b.documents, 'Document notes', MAX_LENGTH.documents);
  checkLength(b.prompt, 'The prompt', MAX_LENGTH.prompt);
}), route(async (req) => {
  const { body } = req;
  need(body, 'course', 'type', 'response');
  return gradeWriting({ ...body, courseId: body.course });
}));

// ---- Save results from your app's own quizzes, games, and flashcards ----
// This is how Coach learns what the student is weak at. No AI cost.
// body: { course, results: [{ unit: 3, correct: false, term: "Stamp Act" }] }
app.post('/api/results', route(async (req) => {
  const { body } = req;
  need(body, 'course', 'results');
  const course = getCourse(body.course);
  if (!Array.isArray(body.results)) throw Object.assign(new Error('results must be a list'), { status: 400 });
  if (body.results.length > 100) throw Object.assign(new Error('Send at most 100 results at a time.'), { status: 400 });
  const results = body.results.map((r) => ({
    unit: clampUnit(course, r?.unit),
    correct: r?.correct === true,
    term: typeof r?.term === 'string' ? r.term.slice(0, 200) : undefined,
  }));
  await store.recordResults(needStudent(req), body.course, results);
  return { ok: true };
}));

// ---- Read progress (for a progress screen in your app) ----
// GET /api/progress?course=apush   (plus &studentId=... when not signed in)
app.get('/api/progress', route(async (req) => {
  need(req.query, 'course');
  const course = getCourse(req.query.course);
  return await store.getProgress(needStudent(req), req.query.course, course);
}));

// ---- The student's saved cards (including ones Coach added) ----
// GET /api/cards?course=apush   (plus &studentId=... when not signed in)
app.get('/api/cards', route(async (req) => {
  need(req.query, 'course');
  getCourse(req.query.course);
  return { cards: await store.getCards(needStudent(req), req.query.course) };
}));

// ---- How many AI uses are left today (for the AI Coach screen) ----
// returns: { limit, used, remaining, aiEnabled }
app.get('/api/usage', route(async (req) => ({ ...(await usageFor(needStudent(req))), aiEnabled: aiEnabled() })));

// ---- Record that the student allowed (or turned off) AI features ----
// body: { allowed: true, version: "1" }
// Keeps a record of the permission the app asked for before sharing text with the AI.
app.post('/api/consent', route(async (req) => {
  const { body } = req;
  if (typeof body.allowed !== 'boolean') throw Object.assign(new Error('allowed must be true or false'), { status: 400 });
  const version = String(body.version ?? '1').slice(0, 20);
  await store.setConsent(needStudent(req), { allowed: body.allowed, version });
  return { ok: true };
}));

// ---- Report a wrong or inappropriate AI answer, or a mistake in a built-in term ----
// body: { course, kind: "chat" | "quiz" | "flashcards" | "grade" | "term", content: "...", note: "..." }
const REPORT_KINDS = ['chat', 'quiz', 'flashcards', 'grade', 'term'];
app.post('/api/report', rateLimit, route(async (req) => {
  const { body } = req;
  need(body, 'course', 'kind', 'content');
  getCourse(body.course);
  if (!REPORT_KINDS.includes(body.kind)) throw Object.assign(new Error(`kind must be one of: ${REPORT_KINDS.join(', ')}`), { status: 400 });
  await store.addReport({
    studentId: needStudent(req),
    course: body.course,
    kind: body.kind,
    content: String(body.content).slice(0, 4000),
    note: typeof body.note === 'string' ? body.note.slice(0, 1000) : '',
  });
  return { ok: true };
}));

// ---- Who the server thinks you are (handy for checking sign-in) ----
// returns: { studentId, signedIn, email, signIn: { enabled, required } }
app.get('/api/me', route(async (req) => ({
  studentId: req.studentId,
  signedIn: req.signedIn,
  email: req.email,
  signIn: { enabled: signInEnabled(), required: loginRequired() },
})));

// ---- Erase everything saved for this student (used by "Delete account" in the app) ----
// With sign-in on, this only works with a valid sign-in token, so nobody can erase
// someone else's progress just by knowing their id.
app.delete('/api/me', route(async (req) => {
  if (signInEnabled() && !req.signedIn) {
    throw Object.assign(new Error('Please sign in first.'), { status: 401 });
  }
  const removed = await store.deleteStudent(needStudent(req));
  return { ok: true, removedCourses: removed };
}));

// Last stop for errors from middleware (for example, the database). Logs a clear hint and sends JSON
// the app can show, instead of Express's HTML error page.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  const text = String(err?.message || err);
  let hint = '';
  if (/NOT_FOUND/i.test(text)) hint = ' -> Firestore database not found. Firebase console > Firestore Database > Create database.';
  else if (/PERMISSION_DENIED|insufficient permissions/i.test(text)) hint = ' -> The service account cannot use Firestore. Check FIREBASE_SERVICE_ACCOUNT is from this Firebase project.';
  else if (/credential|private key|JSON/i.test(text)) hint = ' -> FIREBASE_SERVICE_ACCOUNT looks wrong. Paste the whole downloaded .json file into the Railway variable.';
  console.error(`Server error on ${req.method} ${req.path}: ${text}${hint}`);
  res.status(500).json({ error: 'Something went wrong on our side. Please try again in a minute.', reason: 'server_error' });
});

if (process.env.NODE_ENV !== 'test') {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.warn('\n⚠  No ANTHROPIC_API_KEY found. Copy .env.example to .env and add your key.\n');
  }
  const port = Number(process.env.PORT) || 3001;
  app.listen(port, () => {
    console.log(`Study AI running at http://localhost:${port}`);
    console.log(describeSignIn());
    console.log(`Storage: ${store.kind === 'firestore' ? 'Firestore' : 'file (data/students.json), for testing only'}`);
    console.log(`App Check: ${appCheckRequired() ? 'required' : 'not required'}`);
    console.log(aiEnabled()
      ? `AI: on (${dailyAILimit()} uses per student per day, ${globalDailyAILimit()} for everyone)`
      : 'AI: OFF (set AI_ENABLED=true in .env to turn Coach on)');
  });
}

export default app;