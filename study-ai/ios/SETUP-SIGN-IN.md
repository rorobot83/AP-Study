# Adding email sign-in (Firebase)

When you're done, students create an account with their email and a password and stay signed in between launches. They can reset a forgotten password and delete their account. The AI server knows for certain who each student is, so nobody can see someone else's progress.

**How it works:**
```
 1. Student signs in on the iPhone  ──►  Firebase checks the password
 2. Firebase gives the app a token (a signed pass that expires every hour and refreshes itself)
 3. The app sends that token with every request  ──►  Study AI server checks it with Firebase
```
Passwords never touch your server or your code. Firebase stores them securely.

Firebase's email sign-in is free for the number of users a student app will have.

---

## Part 1: Create the Firebase project (about 10 minutes)

1. Go to https://console.firebase.google.com and sign in with a Google account.
2. Click **Create a project**. Name it (e.g. "AP Study Hall"). You can turn off Google Analytics.
3. In the left menu choose **Build → Authentication → Get started**.
4. Under **Sign-in method**, click **Email/Password**, turn on the first switch, and click **Save**.
5. Go back to the project overview (house icon) and click the **iOS+** button to add an iPhone app:
   - **Apple bundle ID:** copy it from Xcode (click your project, then your target, then the **General** tab, then **Bundle Identifier**, e.g. `com.yourname.APStudyHall`). It must match exactly.
   - Click **Register app**, then **Download GoogleService-Info.plist**.
   - Skip the rest of Firebase's steps. You'll do them below.
6. Click the gear icon, then **Project settings**, and copy the **Project ID** (e.g. `ap-study-hall-1a2b3`).

## Part 2: Set up the server

Open the server's `.env` file and add your Project ID:

```
FIREBASE_PROJECT_ID=ap-study-hall-1a2b3
REQUIRE_LOGIN=false
```

In the server folder, run `npm install` (it adds Firebase's server library), then `npm start`. You should see:

```
Sign-in: on (sign-in optional)
```

Leave `REQUIRE_LOGIN=false` while you set up the app. Once sign-in works in the app, change it to `true` so the server refuses anyone who isn't signed in.

## Part 3: Set up the iPhone app

### 3a. Add Firebase to Xcode
1. Drag **GoogleService-Info.plist** into your Xcode project (tick **Copy items if needed** and your app target).
2. In Xcode choose **File → Add Package Dependencies…**
3. Paste `https://github.com/firebase/firebase-ios-sdk` into the search box and click **Add Package**. It takes a minute to download.
4. When asked which products to add, tick **FirebaseAuth** only and click **Add Package**.

### 3b. Start Firebase when the app launches
Open the file in your project that has `@main` in it (usually named after your app) and add the two marked lines:

```swift
import SwiftUI
import FirebaseCore                     // ← add

@main
struct APStudyHallApp: App {
    init() { FirebaseApp.configure() }  // ← add

    var body: some Scene {
        WindowGroup {
            RootView()                  // ← show sign-in first (see 3d)
        }
    }
}
```

### 3c. Add the new files
Drag these from the `ios` folder into Xcode:
- `AuthManager.swift`: signs students in and out
- `SignInView.swift`: the sign-in screen, an Account screen, and `RootView`

Also replace your old `StudyAI.swift` with the new one from this folder. It now sends the sign-in token.

### 3d. Show sign-in before your app
`RootView` shows the sign-in screen until the student is signed in, then shows `StudyHome`. Open `SignInView.swift` and find `StudyHome`. That's where your app's real screens go. Add tabs for your flashcards, games, and anything else you've built, next to the Coach, Quiz, Grade, and Account tabs that are already there.

If your app already has its own main screen, put it inside `StudyHome` and pass `ai` to anything that uses the AI.

Press **⌘R** to run. You should be able to create an account, sign out, and sign back in.

## Part 4: Check it end to end

1. Create an account in the app.
2. In the Firebase console, open **Authentication → Users**. Your new account should be listed.
3. Chat with Coach. If it answers, the server accepted your token.
4. Set `REQUIRE_LOGIN=true` in `.env` and restart the server (`Ctrl+C`, then `npm start`). Everything should still work in the app.

---

## Using sign-in in your own code

```swift
auth.userId          // the student's permanent id. Use it to save their data in your app.
auth.email           // their email
auth.isEmailVerified // did they tap the link in the verification email?
auth.signOut()

// If the server says the sign-in expired, send them back to the sign-in screen:
do {
    let reply = try await ai.ask("...")
} catch let error as StudyAIError where error.needsSignIn {
    auth.signOut()
}
```

## Good to know

- **Verification email:** new accounts get one automatically. Students can still use the app before verifying. The Account screen reminds them. To change the email's wording, go to the Firebase console: **Authentication → Templates**.
- **Password reset:** "Forgot password?" sends a reset link. Firebase hosts the page where they pick a new password.
- **Deleting accounts:** Apple requires apps that let people create accounts to also let them delete them. The Account screen does this and erases their saved progress on the server too. If it asks them to sign in again first, that's a Firebase security rule for sensitive actions.
- **Students under 13:** if your app could have students under 13, US law (COPPA) has extra rules about collecting their email. Most AP students are older, but say "for ages 13+" in your App Store listing to be safe.

## Troubleshooting

| Problem | Fix |
|---|---|
| App crashes on launch mentioning `FirebaseApp.configure` | `GoogleService-Info.plist` isn't in the app. Drag it in again and tick your target. |
| "No such module 'FirebaseAuth'" | Do step 3a again and make sure **FirebaseAuth** is ticked for your app target. |
| Sign-in errors with "operation not allowed" | You haven't turned on Email/Password (Part 1, step 4). |
| App says "Your sign-in has expired" | The server's `FIREBASE_PROJECT_ID` doesn't match the project in your `GoogleService-Info.plist`. |
| "Please sign in first." | `REQUIRE_LOGIN=true` and the app didn't send a token. Make sure you create `StudyAI(auth: auth)`, not `StudyAI(studentId:)`. |
