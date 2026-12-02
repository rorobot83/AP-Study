# Adding the Study AI to your iOS app (Swift)

Your iPhone app talks to the Study AI server, and the server talks to Claude. The server is what keeps your API key secret, so set it up first. Follow steps 1–5 in the main `README.md`, then come back here.

```
 iPhone app (Swift)  ──►  Study AI server (your secret key)  ──►  Claude
```

Requires **iOS 17+** and **Xcode 15+**.

## 1. Add the files to Xcode

Drag these three files from the `ios` folder into your project in Xcode's left sidebar. When asked, tick **Copy items if needed** and your app's target.

| File | What it is |
|---|---|
| `StudyAI.swift` | **Required.** Talks to the server: chat, flashcards, quiz, grading, progress. |
| `CoachChatView.swift` | A ready-made chat screen for Coach. |
| `StudyFeatureViews.swift` | Ready-made screens for grading writing, AI quizzes, and AI flashcards. |

Press **⌘B** to build. If it builds, you're set.

## 2. Allow your app to reach the server while testing

While testing, the server runs on your Mac at `http://` (not `https://`), and iOS blocks that by default. To allow it:

1. In Xcode, click your project, then your app target, then the **Info** tab.
2. Hover over any row, click **+**, and add **App Transport Security Settings**.
3. Click its arrow, add a row inside it: **Allow Local Networking** = **YES**.

You won't need this once the server is online with an `https://` address.

## 3. Point the app at the server

Open `StudyAI.swift` and find `StudyAIConfig`:

```swift
static let serverURL = URL(string: "http://localhost:3001")!
```

- **iPhone Simulator** on the same Mac as the server: leave it as `localhost`.
- **A real iPhone** on the same Wi-Fi: use your Mac's network name instead. Find it in **System Settings → General → Sharing** (at the bottom, something like `Jordans-MacBook.local`), so the address is `http://Jordans-MacBook.local:3001`. The first time, iOS asks for permission to use the local network. Tap **Allow**. To control what that prompt says, add **Privacy - Local Network Usage Description** in the Info tab.
- **After you put the server online:** `https://your-server-address.com`

Make sure the server is running (`npm start`) whenever you test.

## 4. Use it

Create one `StudyAI` for the signed-in student and pass it to your screens:

```swift
import SwiftUI

struct StudyTabs: View {
    // Use your app's real user id here so each student's progress stays separate.
    @State private var ai = StudyAI(studentId: "student-123", course: "apush")
    @State private var myDeck: [Flashcard] = []

    var body: some View {
        TabView {
            NavigationStack {
                CoachChatView(ai: ai) { newCards in
                    myDeck.append(contentsOf: newCards)   // Coach made flashcards
                }
            }
            .tabItem { Label("Coach", systemImage: "sparkles") }

            NavigationStack { AIQuizView(ai: ai, units: [3, 4], count: 10) }
                .tabItem { Label("Quiz", systemImage: "checklist") }

            NavigationStack { GradeWritingView(ai: ai) }
                .tabItem { Label("Grade", systemImage: "pencil.and.list.clipboard") }
        }
    }
}
```

### Using the AI from your own code

Every call is `async` and can fail, so use `try await` inside a `Task` or a `.task { }` modifier:

```swift
// Chat
let reply = try await ai.ask("Explain the Stamp Act")
print(reply.reply)

// Flashcards on any topic
let cards = try await ai.makeFlashcards(topic: "Jacksonian Democracy", count: 8)

// AP-style quiz
let questions = try await ai.makeQuiz(units: [5], count: 10, focus: "causes of the Civil War")

// Grade an essay
let result = try await ai.grade(type: "LEQ", prompt: promptText, response: essayText)
print("\(result.total)/\(result.max)")

// IMPORTANT: after any quiz, game, or flashcard review your app already has,
// report the results. This is how Coach learns what the student is weak at.
try await ai.saveResults([
    StudyResult(unit: 3, correct: false, term: "Stamp Act"),
    StudyResult(unit: 4, correct: true, term: "Monroe Doctrine"),
])

// Progress for a stats screen
let progress = try await ai.getProgress()
for unit in progress.units {
    print("Period \(unit.unit): \(unit.accuracy.map { "\($0)%" } ?? "not tried")")
}
```

Show errors with `error.localizedDescription`. They're written to be readable by students (for example "Couldn't reach the study server…").

## Troubleshooting

| Problem | Fix |
|---|---|
| "Couldn't reach the study server" | Is `npm start` running? Is the address in `StudyAIConfig` right? On a real iPhone, are both devices on the same Wi-Fi? |
| Error mentioning App Transport Security | Do step 2. |
| "Something went wrong with the AI" | Look at the terminal where the server is running. It prints the real error, which is usually a missing or wrong API key in `.env`. |
| "Too many requests" | You hit the per-minute limit. Change `REQUESTS_PER_MINUTE` in `.env`. |
| Build error in a `.swift` file | Check your app's minimum iOS version is 17.0 (target → General → Minimum Deployments). |

## Next: sign-in

To let students create accounts with email and password, follow **`SETUP-SIGN-IN.md`**.

## Never do this

Don't put your Anthropic API key in your Swift code, even temporarily. Anyone who downloads an app can pull text out of it, and they could use your key to run up charges on your account. The key belongs only in the server's `.env` file.
