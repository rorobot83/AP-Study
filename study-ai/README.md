# Study AI: an AI study agent for your AP app

This is a small server that runs the AI. Your app sends it a message and it sends back an answer. It's powered by Claude.

**Why a separate server?** Using the AI requires a secret API key. If you put the key inside your app, anyone could dig it out and run up charges on your account. The key stays on this server, and your app only ever talks to the server.

```
 Your app  ──►  Study AI server (holds your secret key)  ──►  Claude
```

## What it can do

| Feature | What your app sends | What comes back |
|---|---|---|
| **Coach chat** | the conversation so far | a reply, plus any actions (like "added 5 flashcards") |
| **Make flashcards** | a topic | a list of cards |
| **Make a quiz** | units, number of questions, optional focus | AP-style multiple-choice questions |
| **Grade writing** | SAQ/LEQ/DBQ prompt and the student's answer | rubric score with reasons and fixes |
| **Track weak spots** | results from your own quizzes and games | (saved; Coach uses them automatically) |

Coach is an *agent*: during a chat it can look up a student's progress and add flashcards to their deck by itself.

---

## Setup (about 10 minutes)

### 1. Install Node.js
Download the **LTS** version from https://nodejs.org and install it. To check that it worked, open a terminal (Terminal on Mac, Command Prompt on Windows) and type:
```
node --version
```
You should see a number like `v22...`.

### 2. Get a Claude API key
1. Go to https://console.anthropic.com and sign up.
2. Add a little credit under **Billing**. A few dollars lasts a long time while testing.
3. Go to **API Keys**, then **Create Key**, and copy it. It starts with `sk-ant-`.

### 3. Set up this folder
Unzip this folder, open a terminal **inside it**, and run:
```
npm install
```
Then make your settings file. Copy `.env.example`, name the copy `.env`, and paste your key after `ANTHROPIC_API_KEY=`.

### 4. Check it works (free)
```
npm test
```
This uses a fake AI, so it costs nothing. You should see **All tests passed**.

### 5. Start it
```
npm start
```
You'll see `Study AI running at http://localhost:3001`. Open that link in your browser. If you see `{"ok":true,...}`, it's running. Leave this terminal open while you use it.

---

## Connect it to your app

**iPhone app in Swift?** Follow **`ios/SETUP-iOS.md`**. It has the Swift code and ready-made SwiftUI screens. Then add email sign-in with **`ios/SETUP-SIGN-IN.md`**.

**JavaScript app (website, React, React Native)?** Copy **`client/studyAI.js`** into your app's code. Then:

```js
import { StudyAI } from './studyAI.js';

// Use the student's user id from your app (anything that stays the same for them).
const ai = new StudyAI('http://localhost:3001', currentUser.id, 'apush');

// Chat with Coach
const { reply, actions } = await ai.ask('Explain the causes of the Civil War');
showMessage(reply);
for (const a of actions) {
  if (a.type === 'flashcards_added') addToMyDeck(a.cards); // Coach made cards, so put them in your app
}

// Flashcards on any topic
const { cards } = await ai.makeFlashcards('Progressive Era reforms', { count: 8 });

// AP-style quiz
const { questions } = await ai.makeQuiz({ units: [5, 6], count: 10 });
// each question: { stimulus, source, question, choices: [4], answerIndex, explanation, unit }

// Grade an essay
const result = await ai.grade('LEQ', promptText, studentEssay);
// result: { total: 4, max: 6, rows: [{ row, points, max, reason }], topFixes, exampleRewrite, encouragement }

// After ANY quiz, game, or flashcard review in your app, report results.
// This is how Coach learns weak spots. It's free (no AI call).
await ai.saveResults([
  { unit: 3, correct: false, term: 'Stamp Act' },
  { unit: 4, correct: true,  term: 'Monroe Doctrine' },
]);
```

Every call can fail (no internet, server off), so wrap them in `try { ... } catch (err) { showError(err.message) }`.

**Not using JavaScript?** (Swift, Flutter, Python, etc.) The server is plain web requests, so any language works. Send a `POST` with JSON to the addresses below.

### Web addresses (API reference)
All `POST` bodies are JSON and include `course` (e.g. `"apush"`). With sign-in, send the header `Authorization: Bearer <Firebase ID token>`. Without sign-in (testing), include `studentId` instead.

- `POST /api/chat`: `{ messages: [{ role: "user", content: "..." }] }` → `{ reply, actions }`
- `POST /api/flashcards`: `{ topic, unit?, count?, save? }` → `{ cards }`
- `POST /api/quiz`: `{ units?, count?, focus? }` → `{ questions }`
- `POST /api/grade`: `{ type: "SAQ"|"LEQ"|"DBQ", prompt, response, documents? }` → `{ total, max, rows, topFixes, exampleRewrite, encouragement }`
- `POST /api/results`: `{ results: [{ unit, correct, term? }] }` → `{ ok: true }`
- `GET /api/progress?studentId=...&course=...` → accuracy by unit and most-missed terms
- `GET /api/cards?studentId=...&course=...` → the student's saved cards
- `GET /api/me` → who the server thinks you are (handy for checking sign-in)
- `DELETE /api/me` → erase everything saved for this student

---

## Building on it later

The code is split so each kind of change happens in one file:

| I want to… | Edit this file |
|---|---|
| Change how Coach talks or teaches | `agent/prompts.js` |
| Add a new AP class | `agent/courses.js` (copy the `apush` block) |
| Give Coach a new ability (e.g. "make a study schedule") | `agent/tools.js` (add an entry to `TOOLS`) |
| Use a real database instead of a file | `store.js` (keep the same function names) |
| Add a new feature endpoint | `agent/agent.js` + `server.js` |
| Switch to a cheaper or smarter model | `MODEL=` in `.env` |

**Good next upgrades, in order:**
1. **Put it online** so your app works on phones, not just your computer. Render, Railway, and Fly.io can all run a Node app. Set your `.env` values in their dashboard, then change `http://localhost:3001` in your app to the new address.
2. **Real database.** `data/students.json` is fine for testing, but use a real database once you have real users.
3. **Turn on required sign-in.** Email sign-in is built in (see `ios/SETUP-SIGN-IN.md`). Until `FIREBASE_PROJECT_ID` is set, the server trusts whatever `studentId` the app sends. That's fine for testing, but set `REQUIRE_LOGIN=true` before real students use it.
4. **Streaming** so Coach's replies appear word by word.

## Costs

You pay Anthropic per use. One Coach reply usually costs a fraction of a cent with `claude-sonnet-5-5`; `claude-haiku-5-5` costs less. See current prices at https://www.anthropic.com/pricing. The `REQUESTS_PER_MINUTE` setting in `.env` stops any one user from running up a big bill. You can also set a monthly spending limit in the Anthropic console.

## Files

```
study-ai/
├── server.js          the web addresses your app calls
├── store.js           saves students' cards and results
├── auth.js            checks sign-in tokens (Firebase)
├── agent/
│   ├── agent.js       talks to Claude (chat, flashcards, quiz, grading)
│   ├── prompts.js     Coach's instructions + AP rubrics
│   ├── tools.js       abilities Coach can use + data formats
│   └── courses.js     course list (add AP classes here)
├── client/
│   └── studyAI.js     copy this into a JavaScript app
├── ios/               Swift files + SETUP-iOS.md for iPhone apps
├── test/test.js       free test with a fake AI
└── .env.example       copy to .env and add your key
```

---

## Spending and abuse limits

Every AI request (Coach chat, AI quiz, AI flashcards, essay scoring) goes through `limits.js`:

| Check | Setting | What the app sees |
|---|---|---|
| Off switch | `AI_ENABLED` must be `true` | 503 "Coach is taking a short break…" |
| Verified email | (always on when signed in) | 403 "Verify your email to use Coach." |
| Per minute | `REQUESTS_PER_MINUTE` | 429 "Too many requests…" |
| Size | message 2,000 · essay 12,000 · documents 4,000 · topic/focus 200 characters | 400 "… is too long" |
| Per student per day | `DAILY_AI_LIMIT` (default 30) | 429 "You've used today's AI limit…" |
| Whole app per day | `GLOBAL_DAILY_AI_LIMIT` (default 3000) | 503 "Coach is very busy today…" |

Days roll over at midnight in `DAY_TIMEZONE` (default `America/New_York`). Refused requests carry a `reason`
(`ai_off`, `email_not_verified`, `per_minute`, `daily_limit`, `global_limit`), and successful AI replies include
`remaining`. `GET /api/usage` returns `{ limit, used, remaining, aiEnabled }` without using any AI.
