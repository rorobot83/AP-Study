// ============================================================
// STORE: remembers each student's flashcards, results, AI use,
// consent and reports.
//
// Two versions with the same functions (all async):
//   - Firestore: used when FIREBASE_SERVICE_ACCOUNT is set (production on Railway).
//   - File:      saves to data/students.json (testing on your Mac, and npm test).
// Set STORE=file to force the file version even with a service account.
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import { firebaseApp, hasServiceAccount } from './firebase.js';

const newId = () => Math.random().toString(36).slice(2, 10);
const MAX_CARDS = 500; // per student per course
const MAX_MISSED = 300; // most-missed terms kept per student per course

// Shared rules so both versions behave the same.
function cleanNewCards(existing, cards) {
  const have = new Set(existing.map((c) => c.term.toLowerCase()));
  const added = [];
  for (const c of cards) {
    if (existing.length + added.length >= MAX_CARDS) break;
    const term = String(c.term || '').trim().slice(0, 200);
    const definition = String(c.definition || '').trim().slice(0, 2000);
    if (!term || !definition || have.has(term.toLowerCase())) continue;
    added.push({ id: newId(), term, definition, unit: Number(c.unit) || null, createdAt: Date.now() });
    have.add(term.toLowerCase());
  }
  return added;
}

function applyResults(r, results) {
  r.stats ||= {};
  r.missed ||= {};
  for (const x of results) {
    const unit = Number(x.unit);
    if (!unit) continue;
    const s = (r.stats[unit] ||= { right: 0, wrong: 0 });
    x.correct ? s.right++ : s.wrong++;
    if (!x.correct && x.term) r.missed[x.term] = (r.missed[x.term] || 0) + 1;
  }
  const entries = Object.entries(r.missed);
  if (entries.length > MAX_MISSED) {
    r.missed = Object.fromEntries(entries.sort((a, b) => b[1] - a[1]).slice(0, MAX_MISSED));
  }
  return r;
}

function progressOf(r, course, cardCount) {
  const stats = r?.stats || {};
  const units = course.units.map((u) => {
    const s = stats[u.n] || { right: 0, wrong: 0 };
    const total = s.right + s.wrong;
    return { unit: u.n, title: u.title, right: s.right, wrong: s.wrong, accuracy: total ? Math.round((100 * s.right) / total) : null };
  });
  const mostMissed = Object.entries(r?.missed || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([term, misses]) => ({ term, misses }));
  return { units, mostMissed, totalCards: cardCount };
}

// ---------- File version ----------
export function fileStore(file = path.join(process.cwd(), 'data', 'students.json')) {
  let db = {};
  try {
    db = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    db = {};
  }
  let saveTimer = null;
  const persist = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(db, null, 2));
    }, 300);
  };
  const record = (studentId, courseId) => (db[`${studentId}:${courseId}`] ||= { cards: [], stats: {}, missed: {} });

  return {
    kind: 'file',
    async getCards(studentId, courseId) {
      return record(studentId, courseId).cards;
    },
    async addCards(studentId, courseId, cards) {
      const r = record(studentId, courseId);
      const added = cleanNewCards(r.cards, cards);
      r.cards.push(...added);
      persist();
      return added;
    },
    async recordResults(studentId, courseId, results) {
      applyResults(record(studentId, courseId), results);
      persist();
    },
    async getProgress(studentId, courseId, course) {
      const r = record(studentId, courseId);
      return progressOf(r, course, r.cards.length);
    },
    // amount: how many uses this request costs (negative gives uses back after a failed request).
    async countAIUse(key, day, amount = 1) {
      const u = (db.__usage ||= {});
      for (const k of Object.keys(u)) if (!k.endsWith(`_${day}`)) delete u[k]; // keep only today's counters
      const student = Math.max(0, (u[`${key}_${day}`] || 0) + amount);
      const total = Math.max(0, (u[`_all_${day}`] || 0) + amount);
      u[`${key}_${day}`] = student;
      u[`_all_${day}`] = total;
      persist();
      return { student, total };
    },
    async addAITokens(key, day, tokens) {
      const u = (db.__usage ||= {});
      u[`tokens:${key}_${day}`] = (u[`tokens:${key}_${day}`] || 0) + tokens;
      persist();
    },
    async getAIUse(key, day) {
      const u = db.__usage || {};
      return { student: u[`${key}_${day}`] || 0, total: u[`_all_${day}`] || 0, tokens: u[`tokens:${key}_${day}`] || 0 };
    },
    async setConsent(studentId, consent) {
      (db.__consent ||= {})[studentId] = { ...consent, at: Date.now() };
      persist();
    },
    async getConsent(studentId) {
      return db.__consent?.[studentId] || null;
    },
    async addReport(report) {
      (db.__reports ||= []).push({ id: newId(), ...report, createdAt: Date.now() });
      persist();
    },
    async listReports() {
      return db.__reports || [];
    },
    async deleteStudent(studentId) {
      let removed = 0;
      for (const key of Object.keys(db)) {
        if (key.startsWith('__')) continue;
        // Keys look like "studentId:courseId"; course ids never contain ":".
        if (key.slice(0, key.lastIndexOf(':')) === studentId) {
          delete db[key];
          removed++;
        }
      }
      if (db.__consent) delete db.__consent[studentId];
      if (db.__reports) db.__reports = db.__reports.filter((r) => r.studentId !== studentId);
      persist();
      return removed;
    },
  };
}

// ---------- Firestore version ----------
// Layout:
//   students/{studentId}                        -> { aiConsent }
//   students/{studentId}/courses/{courseId}     -> { stats, missed }
//   students/{studentId}/courses/{courseId}/cards/{cardId}
//   usage/{day}_{studentId}  and  usage/{day}__all   -> { count, day }
//   reports/{id}
export function firestoreStore() {
  let dbPromise = null;
  const db = () =>
    (dbPromise ||= (async () => {
      const { getFirestore } = await import('firebase-admin/firestore');
      return getFirestore(await firebaseApp());
    })());
  // Document ids can't contain "/", so encode anything unusual (like "ip:1.2.3.4").
  const id = (s) => encodeURIComponent(String(s));
  const courseDoc = async (s, c) => (await db()).doc(`students/${id(s)}/courses/${id(c)}`);

  const getCards = async (studentId, courseId) => {
    const snap = await (await courseDoc(studentId, courseId)).collection('cards').orderBy('createdAt').limit(MAX_CARDS).get();
    return snap.docs.map((d) => d.data());
  };

  return {
    kind: 'firestore',
    getCards,
    async addCards(studentId, courseId, cards) {
      const added = cleanNewCards(await getCards(studentId, courseId), cards);
      if (!added.length) return added;
      const ref = await courseDoc(studentId, courseId);
      const batch = (await db()).batch();
      for (const c of added) batch.set(ref.collection('cards').doc(c.id), c);
      await batch.commit();
      return added;
    },
    async recordResults(studentId, courseId, results) {
      const ref = await courseDoc(studentId, courseId);
      await (await db()).runTransaction(async (t) => {
        const r = (await t.get(ref)).data() || { stats: {}, missed: {} };
        t.set(ref, applyResults(r, results));
      });
    },
    async getProgress(studentId, courseId, course) {
      const ref = await courseDoc(studentId, courseId);
      const [snap, count] = await Promise.all([ref.get(), ref.collection('cards').count().get()]);
      return progressOf(snap.data(), course, count.data().count);
    },
    async countAIUse(key, day, amount = 1) {
      const d = await db();
      const mine = d.doc(`usage/${day}_${id(key)}`);
      const all = d.doc(`usage/${day}__all`);
      return d.runTransaction(async (t) => {
        const [a, b] = await Promise.all([t.get(mine), t.get(all)]);
        const student = Math.max(0, (a.data()?.count || 0) + amount);
        const total = Math.max(0, (b.data()?.count || 0) + amount);
        t.set(mine, { count: student, day }, { merge: true });
        t.set(all, { count: total, day }, { merge: true });
        return { student, total };
      });
    },
    async addAITokens(key, day, tokens) {
      const { FieldValue } = await import('firebase-admin/firestore');
      await (await db()).doc(`usage/${day}_${id(key)}`).set({ tokens: FieldValue.increment(tokens), day }, { merge: true });
    },
    async getAIUse(key, day) {
      const d = await db();
      const [a, b] = await Promise.all([d.doc(`usage/${day}_${id(key)}`).get(), d.doc(`usage/${day}__all`).get()]);
      return { student: a.data()?.count || 0, total: b.data()?.count || 0, tokens: a.data()?.tokens || 0 };
    },
    async setConsent(studentId, consent) {
      await (await db()).doc(`students/${id(studentId)}`).set({ aiConsent: { ...consent, at: Date.now() } }, { merge: true });
    },
    async getConsent(studentId) {
      return (await (await db()).doc(`students/${id(studentId)}`).get()).data()?.aiConsent || null;
    },
    async addReport(report) {
      await (await db()).collection('reports').add({ ...report, createdAt: Date.now() });
    },
    async listReports() {
      const snap = await (await db()).collection('reports').orderBy('createdAt', 'desc').limit(200).get();
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
    async deleteStudent(studentId) {
      const d = await db();
      const ref = d.doc(`students/${id(studentId)}`);
      const courses = await ref.collection('courses').listDocuments();
      await d.recursiveDelete(ref); // the student, every course and every card
      const reports = await d.collection('reports').where('studentId', '==', studentId).get();
      if (!reports.empty) {
        const batch = d.batch();
        reports.docs.forEach((r) => batch.delete(r.ref));
        await batch.commit();
      }
      return courses.length;
    },
  };
}

// The store the server uses. Tests can swap in another with setStore().
export let store = hasServiceAccount() && process.env.STORE !== 'file' ? firestoreStore() : fileStore();
export function setStore(s) {
  store = s;
}

// A one-line summary the AI reads at the start of every conversation.
export function progressSummary(progress) {
  const tried = progress.units.filter((u) => u.accuracy !== null);
  if (!tried.length) return 'No quiz or game results yet.';
  const parts = tried.map((u) => `Unit ${u.unit}: ${u.accuracy}% of ${u.right + u.wrong}`);
  const missed = progress.mostMissed.slice(0, 6).map((m) => m.term);
  return parts.join('; ') + (missed.length ? `. Most missed: ${missed.join(', ')}` : '');
}