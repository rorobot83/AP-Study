// Runs the server with a FAKE Claude so you can check everything works
// without an API key and without spending money.  Run: npm test
process.env.NODE_ENV = 'test';
process.env.AI_ENABLED = 'true';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url))); // keep test data inside this folder (works with spaces in the path)
import fs from 'node:fs';
fs.rmSync('data', { recursive: true, force: true });

const { setClient } = await import('../agent/agent.js');
const { setVerifier, setAppCheckVerifier } = await import('../auth.js');
const { store: testStore } = await import('../store.js');

// A fake Firebase token checker: "good-alice" and "good-bob" are valid and verified,
// "good-carol" is valid but hasn't verified her email, anything else is expired.
setVerifier(async (token) => {
  const users = { 'good-alice': 'alice', 'good-bob': 'bob', 'good-carol': 'carol', 'good-dave': 'dave', 'good-erin': 'erin' };
  if (!users[token]) throw new Error('invalid token');
  return { uid: users[token], email: `${users[token]}@example.com`, emailVerified: token !== 'good-carol' };
});
const { default: app } = await import('../server.js');
const { StudyAI } = await import('../client/studyAI.js');

// A fake Claude that answers in the same format the real one does.
let chatCalls = 0;
setClient({
  messages: {
    async create(req) {
      const forced = req.tool_choice?.name;
      if (forced === 'return_flashcards')
        return toolUse(forced, { cards: [{ term: 'Stamp Act (1765)', definition: 'First direct British tax on colonists.', unit: 3 }] });
      const asked = JSON.stringify(req.messages);
      if (asked.includes('AIFAIL')) throw Object.assign(new Error('fake AI outage'), { status: 500 });
      if (forced === 'return_quiz')
        return toolUse(forced, { questions: [{ stimulus: '', source: '', question: 'Q?', choices: ['a', 'b', 'c', 'd'], answerIndex: 2, explanation: 'Because.', unit: asked.includes('STRAY') ? 42 : 3 }] });
      if (forced === 'return_grade' && asked.includes('OVERSCORE'))
        return toolUse(forced, { rows: [{ row: 'Thesis/Claim', points: 5, max: 1, reason: 'x' }, { row: 'Evidence', points: -2, max: 2, reason: 'y' }, { row: 'Analysis', points: 9, max: 9, reason: 'z' }], topFixes: [], exampleRewrite: '', encouragement: '' });
      if (forced === 'return_grade')
        return toolUse(forced, { rows: [{ row: 'Thesis/Claim', points: 1, max: 1, reason: 'Clear claim.' }, { row: 'Evidence', points: 1, max: 2, reason: 'Some examples.' }], topFixes: ['a', 'b'], exampleRewrite: 'x', encouragement: 'Nice.' });
      // Chat: first call uses a tool, second call answers in words.
      chatCalls++;
      const last = req.messages[req.messages.length - 1];
      if (Array.isArray(last.content) && last.content[0].type === 'tool_result')
        return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'I added 1 card for you!' }], usage: {} };
      if (!JSON.stringify(req.system).includes('Coach')) throw new Error('system prompt missing');
      return {
        stop_reason: 'tool_use',
        content: [{ type: 'tool_use', id: 't1', name: 'add_flashcards', input: { cards: [{ term: 'Common Sense', definition: 'Paine pamphlet, 1776.', unit: 3 }] } }],
      };
    },
  },
});
const toolUse = (name, input) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'x', name, input }] });

const server = app.listen(0);
const url = `http://localhost:${server.address().port}`;
const ai = new StudyAI(url, 'test-student', 'apush');
let failed = 0;
const check = (name, ok) => { console.log(`${ok ? '✓' : '✗'} ${name}`); if (!ok) failed++; };

try {
  await ai.saveResults([{ unit: 3, correct: false, term: 'Stamp Act' }, { unit: 3, correct: true }]);
  const prog = await ai.getProgress();
  check('records results', prog.units.find((u) => u.unit === 3).accuracy === 50 && prog.mostMissed[0].term === 'Stamp Act');

  const chat = await ai.ask('Make me a flashcard on Common Sense');
  check('chat replies', chat.reply === 'I added 1 card for you!');
  check('chat runs tools and reports actions', chat.actions[0]?.type === 'flashcards_added' && chat.actions[0].cards.length === 1);
  check('chat history kept', ai.history.length === 2);
  check('cards saved', (await ai.getCards()).cards.length === 1);

  const fc = await ai.makeFlashcards('Revolution', { save: true });
  check('flashcards', fc.cards[0].term === 'Stamp Act (1765)' && (await ai.getCards()).cards.length === 2);

  const quiz = await ai.makeQuiz({ units: [3], count: 1 });
  check('quiz', quiz.questions.length === 1 && quiz.questions[0].answerIndex === 2);

  const grade = await ai.grade('LEQ', 'Evaluate...', 'The Revolution changed politics because of many reasons and examples.');
  check('grade totals points', grade.total === 2 && grade.max === 6);

  let err = '';
  try { await ai.grade('ESSAY', 'p', 'a long enough response for grading here'); } catch (e) { err = e.message; }
  check('rejects bad input with a clear message', err.includes('type must be one of'));

  err = '';
  try { await new StudyAI(url, 's', 'nope').ask('hi'); } catch (e) { err = e.message; }
  check('rejects unknown course', err.includes('Unknown course'));

  // ---------- Sign-in ----------
  const signedInAs = (token, studentId = 'ignored') => new StudyAI(url, studentId, 'apush', { getToken: async () => token });

  // Sign-in off: tokens are ignored and the studentId is used, like before.
  let me = await signedInAs('good-alice', 'anon-1').me();
  check('sign-in off: uses studentId', me.studentId === 'anon-1' && me.signedIn === false && me.signIn.enabled === false);

  // Sign-in on, optional.
  process.env.FIREBASE_PROJECT_ID = 'test-project';
  process.env.REQUIRE_LOGIN = 'false';

  me = await signedInAs('good-alice').me();
  check('valid token: server knows who you are', me.studentId === 'alice' && me.signedIn && me.email === 'alice@example.com');

  // Alice claims to be Bob in the body; the server must trust her token instead.
  const alice = signedInAs('good-alice', 'bob');
  await alice.saveResults([{ unit: 4, correct: false, term: 'Monroe Doctrine' }]);
  const aliceProgress = await alice.getProgress();
  const bobProgress = await signedInAs('good-bob').getProgress();
  check(
    "can't pretend to be another student",
    aliceProgress.units.find((u) => u.unit === 4).wrong === 1 && bobProgress.units.find((u) => u.unit === 4).wrong === 0,
  );

  err = null;
  try { await signedInAs('expired-token').ask('hi'); } catch (e) { err = e; }
  check('expired token: 401 asking to sign in again', err?.needsSignIn && err.message.includes('sign in again'));

  me = await new StudyAI(url, 'anon-2', 'apush').me();
  check('sign-in optional: no token still works', me.studentId === 'anon-2' && me.signedIn === false);

  err = null;
  try { await new StudyAI(url, 'anon-2', 'apush').deleteMyData(); } catch (e) { err = e; }
  check("can't delete data without signing in", err?.needsSignIn === true);

  // Delete account: erases Alice's data in every course and nobody else's.
  await signedInAs('good-bob').saveResults([{ unit: 2, correct: true }]);
  const deleted = await signedInAs('good-alice').deleteMyData();
  const afterDelete = await signedInAs('good-alice').getProgress();
  const bobAfter = await signedInAs('good-bob').getProgress();
  check(
    'delete my data removes only my progress',
    deleted.ok && deleted.removedCourses >= 1 &&
      afterDelete.units.every((u) => u.right + u.wrong === 0) && afterDelete.totalCards === 0 &&
      bobAfter.units.find((u) => u.unit === 2).right === 1,
  );

  // Sign-in required.
  process.env.REQUIRE_LOGIN = 'true';
  err = null;
  try { await new StudyAI(url, 'anon-3', 'apush').getProgress(); } catch (e) { err = e; }
  check('sign-in required: refuses requests without a token', err?.needsSignIn && err.message === 'Please sign in first.');

  me = await signedInAs('good-bob').me();
  check('sign-in required: signed-in students still work', me.studentId === 'bob' && me.signIn.required === true);

  const health = await (await fetch(url)).json();
  check('health check reports sign-in status', health.signIn.enabled === true && health.signIn.required === true);

  // ---------- Spending and abuse limits ----------
  const failure = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };
  const bob = signedInAs('good-bob');

  const reply = await bob.ask('hi');
  check('AI replies include remaining uses', reply.remaining === 29);

  err = await failure(() => signedInAs('good-carol').ask('hi'));
  check('unverified email: 403 asking to verify', err?.status === 403 && err.reason === 'email_not_verified' && err.message.includes('Verify your email'));

  err = await failure(() => bob.ask('x'.repeat(2001)));
  check('chat message over 2,000 characters is refused', err?.status === 400 && err.message.includes('too long'));
  err = await failure(() => bob.makeFlashcards('y'.repeat(201)));
  check('topic over 200 characters is refused', err?.status === 400);
  err = await failure(() => bob.grade('LEQ', 'p', 'z'.repeat(12001)));
  check('essay over 12,000 characters is refused', err?.status === 400);
  let usage = await bob.usage();
  check('refused requests do not use up the daily limit', usage.used === 1 && usage.remaining === 29 && usage.aiEnabled === true);

  process.env.DAILY_AI_LIMIT = '2';
  bob.newChat();
  await bob.makeQuiz({ units: [3], count: 1 });
  err = await failure(() => bob.makeQuiz({ units: [3], count: 1 }));
  check('daily limit: 429 with a friendly message', err?.status === 429 && err.reason === 'daily_limit' && err.message.includes('resets at midnight'));
  check('daily limit is per student', (await signedInAs('good-alice').makeQuiz({ units: [3], count: 1 })).remaining === 1);
  delete process.env.DAILY_AI_LIMIT;

  process.env.GLOBAL_DAILY_AI_LIMIT = '3';
  err = await failure(() => signedInAs('good-alice').makeQuiz({ units: [3], count: 1 }));
  check('whole-app daily cap stops everyone', err?.status === 503 && err.reason === 'global_limit');
  delete process.env.GLOBAL_DAILY_AI_LIMIT;

  process.env.AI_ENABLED = 'false';
  err = await failure(() => signedInAs('good-alice').ask('hi'));
  check('off switch: 503 "taking a short break"', err?.status === 503 && err.reason === 'ai_off' && err.message.includes('short break'));
  check('off switch: non-AI routes still work', (await signedInAs('good-alice').saveResults([{ unit: 1, correct: true }])).ok === true);
  process.env.AI_ENABLED = 'true';

  // ---------- Validating what the server receives ----------
  err = await failure(() => new StudyAI(url, 's', 'nope', { getToken: async () => 'good-bob' }).saveResults([{ unit: 1, correct: true }]));
  check('results for an unknown course are refused', err?.status === 400 && err.message.includes('Unknown course'));
  err = await failure(() => new StudyAI(url, 's', 'nope', { getToken: async () => 'good-bob' }).getCards());
  check('cards for an unknown course are refused', err?.status === 400);
  err = await failure(() => bob.saveResults(Array.from({ length: 101 }, () => ({ unit: 1, correct: true }))));
  check('more than 100 results at once is refused', err?.status === 400 && err.message.includes('100'));
  await bob.saveResults([{ unit: 99, correct: false, term: 'Stray' }]);
  check('stray unit numbers land in a real unit', (await bob.getProgress()).units.find((u) => u.unit === 9).wrong === 1);
  const stray = await bob.makeQuiz({ units: [3, 77], count: 1, focus: 'STRAY' });
  check('AI quiz units are clamped to real units', stray.questions[0].unit === 9);
  const over = await bob.grade('DBQ', 'p', 'OVERSCORE response that is long enough to be scored here.');
  check('grades never go past each row or the rubric', over.rows[0].points === 1 && over.rows[1].points === 0 && over.total <= over.max && over.max === 7);
  bob.newChat();
  check('chat replies no longer include token usage', !('usage' in (await bob.ask('hi'))));

  // ---------- Consent, reports, App Check, storage ----------
  check('tests use the file store', testStore.kind === 'file');
  check('consent is recorded', (await bob.setConsent(true)).ok && (await testStore.getConsent('bob')).allowed === true);
  err = await failure(() => bob.report('chat', 'Coach said 1+1=3', 'wrong math'));
  check('reports are saved', err === null && (await testStore.listReports()).some((r) => r.studentId === 'bob' && r.kind === 'chat'));
  err = await failure(() => bob.report('nonsense', 'x'));
  check('reports need a known kind', err?.status === 400);
  await signedInAs('good-bob').deleteMyData();
  check('delete my data also removes consent and reports', (await testStore.getConsent('bob')) === null && !(await testStore.listReports()).some((r) => r.studentId === 'bob'));

  process.env.REQUIRE_APP_CHECK = 'true';
  setAppCheckVerifier(async (token) => { if (token !== 'real-app') throw new Error('bad'); });
  err = await failure(() => bob.usage());
  check('App Check required: requests without a token are refused', err?.status === 401);
  const appCheckOk = await fetch(url + '/api/me', { headers: { Authorization: 'Bearer good-bob', 'X-Firebase-AppCheck': 'real-app' } });
  check('App Check required: real app token is accepted', appCheckOk.status === 200);
  delete process.env.REQUIRE_APP_CHECK;

  // ---------- Weighted uses, refunds, token cap ----------
  const { today } = await import('../limits.js');
  const w = signedInAs('good-dave');
  const essay = 'a response that is long enough to be graded here';
  check('DBQ grading counts as 3 uses', (await w.grade('DBQ', 'p', essay)).remaining === 27);
  check('LEQ grading counts as 2 uses', (await w.grade('LEQ', 'p', essay)).remaining === 25);
  check('SAQ grading counts as 1 use', (await w.grade('SAQ', 'p', essay)).remaining === 24);
  check('a chat message counts as 1 use', (await w.ask('hi')).remaining === 23);
  err = await failure(() => w.grade('ESSAY', 'p', essay));
  check('a refused grading gives its uses back', err?.status === 400 && (await w.usage()).used === 7);
  err = await failure(() => w.grade('DBQ', 'p', 'AIFAIL ' + essay));
  check('a failed AI request gives its uses back', err?.status === 500 && (await w.usage()).used === 7);
  process.env.DAILY_AI_LIMIT = '8';
  check('the last use can still grade a DBQ', (await w.grade('DBQ', 'p', essay)).remaining === 0);
  err = await failure(() => w.ask('hi again'));
  check('then the daily limit applies', err?.status === 429 && err.reason === 'daily_limit');
  delete process.env.DAILY_AI_LIMIT;
  const t = signedInAs('good-erin');
  await testStore.addAITokens('erin', today(), 200000);
  err = await failure(() => t.ask('hi'));
  check('hidden token cap: friendly 429', err?.status === 429 && err.reason === 'token_limit' && err.message.includes('midnight'));

  const { pruneHits } = await import('../limits.js');
  check('old per-minute entries are cleaned up', pruneHits(Date.now() + 61_000) === 0);
} finally {
  server.close();
  fs.rmSync('data', { recursive: true, force: true });
}
console.log(failed ? `\n${failed} test(s) failed` : '\nAll tests passed');
process.exit(failed ? 1 : 0);