// ============================================================
// Copy this file into YOUR APP. It's how your app talks to the study AI.
// Works in websites, React, React Native / Expo, and anything that runs JavaScript.
//
// Example:
//   import { StudyAI } from './studyAI.js';
//   const ai = new StudyAI('http://localhost:3001', 'student-123', 'apush');
//   const { reply } = await ai.ask('Explain the Missouri Compromise');
//
// With sign-in (Firebase), pass a function that returns the student's ID token:
//   const ai = new StudyAI('http://localhost:3001', user.uid, 'apush', {
//     getToken: () => user.getIdToken(),
//   });
// ============================================================

export class StudyAI {
  constructor(serverUrl, studentId, course = 'apush', { getToken } = {}) {
    this.url = serverUrl.replace(/\/$/, '');
    this.studentId = studentId; // any id that stays the same for this student (their user id)
    this.course = course;
    this.getToken = getToken; // optional: () => Promise<string>, sent as "Authorization: Bearer ..."
    this.history = []; // the chat so far, so Coach remembers the conversation
  }

  // Chat with Coach. Returns { reply, actions }.
  // If actions includes { type: "flashcards_added", cards }, add those cards to your app's deck.
  async ask(message) {
    this.history.push({ role: 'user', content: message });
    try {
      const data = await this.#post('/api/chat', { messages: this.history });
      this.history.push({ role: 'assistant', content: data.reply });
      return data;
    } catch (err) {
      this.history.pop(); // forget the failed message so the student can retry
      throw err;
    }
  }

  newChat() {
    this.history = [];
  }

  // Returns { cards: [{ term, definition, unit }] }. Set save: true to also store them on the server.
  makeFlashcards(topic, { unit, count = 8, save = false } = {}) {
    return this.#post('/api/flashcards', { topic, unit, count, save });
  }

  // Returns { questions: [{ stimulus, source, question, choices, answerIndex, explanation, unit }] }
  makeQuiz({ units = [], count = 10, focus = '' } = {}) {
    return this.#post('/api/quiz', { units, count, focus });
  }

  // type: "SAQ" | "LEQ" | "DBQ". Returns { total, max, rows, topFixes, exampleRewrite, encouragement }
  grade(type, prompt, response, documents = '') {
    return this.#post('/api/grade', { type, prompt, response, documents });
  }

  // Call this after any quiz, game, or flashcard review in your app so Coach knows weak spots.
  // results: [{ unit: 3, correct: true, term: "Stamp Act" }]
  saveResults(results) {
    return this.#post('/api/results', { results });
  }

  async getProgress() {
    return this.#get(`/api/progress?studentId=${encodeURIComponent(this.studentId)}&course=${this.course}`);
  }

  async getCards() {
    return this.#get(`/api/cards?studentId=${encodeURIComponent(this.studentId)}&course=${this.course}`);
  }

  // Record that the student allowed (or turned off) AI features.
  setConsent(allowed, version = '1') {
    return this.#post('/api/consent', { allowed, version });
  }

  // Report a wrong or inappropriate answer. kind: "chat" | "quiz" | "flashcards" | "grade" | "term"
  report(kind, content, note = '') {
    return this.#post('/api/report', { kind, content, note });
  }

  // Today's AI allowance: { limit, used, remaining, aiEnabled }
  async usage() {
    return this.#get(`/api/usage?studentId=${encodeURIComponent(this.studentId)}`);
  }

  // Who the server thinks you are: { studentId, signedIn, email, signIn: { enabled, required } }
  async me() {
    return this.#get(`/api/me?studentId=${encodeURIComponent(this.studentId)}`);
  }

  // Erases everything the server saved for this student (call before deleting their account).
  async deleteMyData() {
    return this.#read(await fetch(this.url + '/api/me', { method: 'DELETE', headers: await this.#headers() }));
  }

  async #headers(extra = {}) {
    const headers = { ...extra };
    if (this.getToken) {
      const token = await this.getToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  }

  async #post(path, body) {
    const res = await fetch(this.url + path, {
      method: 'POST',
      headers: await this.#headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ studentId: this.studentId, course: this.course, ...body }),
    });
    return this.#read(res);
  }

  async #get(path) {
    return this.#read(await fetch(this.url + path, { headers: await this.#headers() }));
  }

  async #read(res) {
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.reason = data.reason; // e.g. "daily_limit", "email_not_verified", "ai_off"
      err.needsSignIn = res.status === 401; // the student should sign in again
      throw err;
    }
    return data;
  }
}
