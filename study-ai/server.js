// StudyAI.swift
// How the app talks to the Study AI server (the `study-ai/` folder next to this project).
// The server holds the Anthropic API key — never put the key in the app.
//
// Example:
//   let ai = StudyAI(studentId: StudentIdentity.id, course: course.slug)
//   let reply = try await ai.ask("Explain the Missouri Compromise")
//   print(reply.reply)

import Foundation

// MARK: - Settings

nonisolated enum StudyAIConfig {
    /// Where your Study AI server is running.
    /// - Simulator or Mac app on the same Mac as the server: http://localhost:3001
    /// - Real iPhone while testing: http://YOUR-MAC-NAME.local:3001 (see study-ai/README.md)
    /// - After you put the server online: https://your-server-address.com
    ///
    // Your server's public address (Railway, your service, Settings, Networking, Public Networking).
    // Builds from Xcode use it too, so you can test AI on your phone without running the server on your Mac.
    // To test a server running on your Mac instead, use "http://localhost:3001" here (Simulator only).
    static let serverURL = URL(string: "https://ap-study-production.up.railway.app")!
}

/// The most text the server accepts, in characters. Keep in sync with MAX_LENGTH in study-ai/limits.js.
nonisolated enum AILimits {
    static let message = 2000     // one Coach chat message
    static let essay = 12000      // a response sent for scoring
    static let documents = 4000   // DBQ document or synthesis source notes
    static let prompt = 2000      // the essay question
    static let topic = 200        // flashcard topic and quiz focus
}

// MARK: - Data the server sends back

struct Flashcard: Codable, Identifiable, Hashable, Sendable {
    var id: String
    var term: String
    var definition: String
    var unit: Int?

    init(id: String = UUID().uuidString, term: String, definition: String, unit: Int?) {
        self.id = id
        self.term = term
        self.definition = definition
        self.unit = unit
    }

    // Cards the AI makes without saving have no id yet, so we give them one.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decodeIfPresent(String.self, forKey: .id) ?? UUID().uuidString
        term = try c.decode(String.self, forKey: .term)
        definition = try c.decode(String.self, forKey: .definition)
        unit = try c.decodeIfPresent(Int.self, forKey: .unit)
    }
}

/// An AP-style question written by the AI. (Named `AIQuizQuestion` so it doesn't clash
/// with the app's own `QuizQuestion`, which is built from the term library.)
struct AIQuizQuestion: Codable, Identifiable, Hashable, Sendable {
    var id = UUID()
    var stimulus: String?      // a short source excerpt or description (may be empty)
    var source: String?        // who/what wrote it and when
    var question: String
    var choices: [String]      // always 4
    var answerIndex: Int       // 0...3
    var explanation: String
    var unit: Int

    enum CodingKeys: String, CodingKey {
        case stimulus, source, question, choices, answerIndex, explanation, unit
    }
}

struct GradeRow: Codable, Identifiable, Hashable, Sendable {
    var id = UUID()
    var row: String            // e.g. "Thesis/Claim"
    var points: Int
    var max: Int
    var reason: String

    enum CodingKeys: String, CodingKey { case row, points, max, reason }
}

struct GradeResult: Codable, Hashable, Sendable {
    var type: String           // "SAQ", "LEQ", or "DBQ"
    var total: Int
    var max: Int
    var rows: [GradeRow]
    var topFixes: [String]
    var exampleRewrite: String
    var encouragement: String
}

/// One result from a quiz, game, or flashcard review in your app.
struct StudyResult: Codable, Sendable {
    var unit: Int
    var correct: Bool
    var term: String?
}

struct ChatMessage: Codable, Identifiable, Hashable, Sendable {
    enum Role: String, Codable, Sendable { case user, assistant }
    var id = UUID()
    var role: Role
    var content: String

    enum CodingKeys: String, CodingKey { case role, content }
}

/// Something Coach did during a chat, like adding flashcards.
struct ChatAction: Codable, Sendable {
    var type: String           // "flashcards_added"
    var cards: [Flashcard]?
}

struct ChatReply: Codable, Sendable {
    var reply: String
    var actions: [ChatAction]
}

struct StudyAIError: LocalizedError {
    let message: String
    /// true when the student's sign-in expired. Your app can call auth.signOut() to show the sign-in screen.
    var needsSignIn = false
    /// Why the server refused, when it says: "daily_limit", "email_not_verified", "ai_off", "global_limit" or "per_minute".
    var reason: String?
    var errorDescription: String? { message }

    var isDailyLimit: Bool { reason == "daily_limit" }
    var needsVerifiedEmail: Bool { reason == "email_not_verified" }
}

// MARK: - The client

@MainActor
@Observable
final class StudyAI {
    let serverURL: URL
    let studentId: String
    var course: String

    /// The chat so far, so Coach remembers the conversation.
    private(set) var history: [ChatMessage] = []

    /// AI uses the student has left today, from the server's latest answer (nil until known).
    private(set) var remainingToday: Int?

    /// Returns the signed-in student's token, which is sent with every request.
    private let tokenProvider: (() async throws -> String?)?

    #if canImport(FirebaseAuth)
    /// Use this one with sign-in. The server checks the token and knows who the student is.
    convenience init(auth: AuthManager, serverURL: URL = StudyAIConfig.serverURL, course: String = "apush") {
        self.init(serverURL: serverURL, studentId: auth.userId ?? "", course: course,
                  tokenProvider: { try await auth.idToken() })
    }
    #endif

    /// Without sign-in (testing only): studentId is any id that stays the same for this student.
    init(serverURL: URL = StudyAIConfig.serverURL, studentId: String, course: String = "apush",
         tokenProvider: (() async throws -> String?)? = nil) {
        self.serverURL = serverURL
        self.studentId = studentId
        self.course = course
        self.tokenProvider = tokenProvider
    }

    // ---------- Coach chat ----------

    /// Sends a message to Coach. Check `actions` for flashcards Coach added.
    func ask(_ message: String) async throws -> ChatReply {
        history.append(ChatMessage(role: .user, content: message))
        do {
            let reply: ChatReply = try await post("api/chat", ChatBody(messages: history))
            history.append(ChatMessage(role: .assistant, content: reply.reply))
            return reply
        } catch {
            history.removeLast() // forget the failed message so the student can try again
            throw error
        }
    }

    func newChat() {
        history = []
    }

    // ---------- Flashcards ----------

    /// Set save to true to also store the cards on the server.
    func makeFlashcards(topic: String, unit: Int? = nil, count: Int = 8, save: Bool = false) async throws -> [Flashcard] {
        let res: CardsResponse = try await post("api/flashcards", FlashcardBody(topic: topic, unit: unit, count: count, save: save))
        return res.cards
    }

    // ---------- Quiz ----------

    /// Pass an empty units list to cover every unit.
    func makeQuiz(units: [Int] = [], count: Int = 10, focus: String = "") async throws -> [AIQuizQuestion] {
        let res: QuizResponse = try await post("api/quiz", QuizBody(units: units, count: count, focus: focus))
        return res.questions
    }

    // ---------- Grade writing ----------

    /// type: "SAQ", "LEQ", or "DBQ"
    func grade(type: String, prompt: String, response: String, documents: String = "") async throws -> GradeResult {
        try await post("api/grade", GradeBody(type: type, prompt: prompt, response: response, documents: documents))
    }

    // ---------- Progress ----------

    /// Call after any quiz, game, or flashcard review so Coach learns weak spots. No AI cost.
    func saveResults(_ results: [StudyResult]) async throws {
        let _: OKResponse = try await post("api/results", ResultsBody(results: results))
    }

    // ---------- Daily AI allowance ----------

    /// Asks the server how many AI uses are left today and updates `remainingToday`. No AI cost.
    func refreshUsage() async {
        var components = URLComponents(url: serverURL.appendingPathComponent("api/usage"), resolvingAgainstBaseURL: false)
        components?.queryItems = [URLQueryItem(name: "studentId", value: studentId)]
        guard let url = components?.url else { return }
        let usage: UsageResponse? = try? await send(URLRequest(url: url))
        if let usage { remainingToday = usage.remaining }
    }

    // ---------- Consent and reports ----------

    /// Records on the server whether the student allowed AI features. No AI cost.
    func setConsent(_ allowed: Bool, version: String) async throws {
        let _: OKResponse = try await post("api/consent", ConsentBody(allowed: allowed, version: version))
    }

    /// Reports a wrong or inappropriate AI answer. kind: "chat", "quiz", "flashcards", "grade", or "term".
    func report(kind: String, content: String, note: String = "") async throws {
        let body = ReportBody(kind: kind, content: String(content.prefix(4000)), note: String(note.prefix(1000)))
        let _: OKResponse = try await post("api/report", body)
    }

    // ---------- Account ----------

    /// Deletes everything the server saved for this student. AuthManager.deleteAccount calls this.
    func deleteMyData() async throws {
        var request = URLRequest(url: serverURL.appendingPathComponent("api/me"))
        request.httpMethod = "DELETE"
        let _: OKResponse = try await send(request)
    }

    // MARK: - Networking (you shouldn't need to change this)

    private func post<Body: Encodable, Response: Decodable>(_ path: String, _ body: Body) async throws -> Response {
        var request = URLRequest(url: serverURL.appendingPathComponent(path))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.timeoutInterval = 120 // AI answers can take a little while
        request.httpBody = try JSONEncoder().encode(Envelope(studentId: studentId, course: course, body: body))
        return try await send(request)
    }

    private func send<Response: Decodable>(_ original: URLRequest) async throws -> Response {
        var request = original
        if let tokenProvider {
            let token: String?
            do {
                token = try await tokenProvider()
            } catch {
                throw StudyAIError(message: "Your sign-in has expired. Please sign in again.", needsSignIn: true)
            }
            if let token {
                request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            }
        }

        // Proves the request comes from the real app (Firebase App Check), once it's set up.
        if let appCheckToken = await AppCheckSetup.token() {
            request.setValue(appCheckToken, forHTTPHeaderField: "X-Firebase-AppCheck")
        }

        let result: (Data, URLResponse)
        do {
            result = try await URLSession.shared.data(for: request)
        } catch {
            if error is CancellationError || (error as? URLError)?.code == .cancelled { throw CancellationError() }
            throw StudyAIError(message: "Couldn't reach Coach. Check your internet connection and try again.")
        }
        let (data, response) = result
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            let serverError = try? JSONDecoder().decode(ServerError.self, from: data)
            if serverError?.reason == "daily_limit" { remainingToday = 0 }
            #if DEBUG
            // While testing, show who answered and what they said, to find where an error comes from.
            if serverError == nil {
                let host = (response as? HTTPURLResponse)?.url?.host() ?? "?"
                let snippet = String(decoding: data.prefix(200), as: UTF8.self)
                throw StudyAIError(message: "Request failed (\(status)) from \(host): \(snippet)", needsSignIn: status == 401, reason: nil)
            }
            #endif
            throw StudyAIError(message: serverError?.error ?? "Request failed (\(status)).", needsSignIn: status == 401, reason: serverError?.reason)
        }
        // AI answers also say how many uses are left today.
        if let remaining = (try? JSONDecoder().decode(RemainingInfo.self, from: data))?.remaining {
            remainingToday = remaining
        }
        do {
            return try JSONDecoder().decode(Response.self, from: data)
        } catch {
            throw StudyAIError(message: "The server sent something unexpected. Try again.")
        }
    }
}

// MARK: - Request and response shapes (private)

/// Adds studentId and course to every request body.
private struct Envelope<Body: Encodable>: Encodable {
    let studentId: String
    let course: String
    let body: Body

    enum Keys: String, CodingKey { case studentId, course }

    func encode(to encoder: Encoder) throws {
        try body.encode(to: encoder)
        var c = encoder.container(keyedBy: Keys.self)
        try c.encode(studentId, forKey: .studentId)
        try c.encode(course, forKey: .course)
    }
}

private struct ChatBody: Encodable { let messages: [ChatMessage] }
private struct FlashcardBody: Encodable { let topic: String; let unit: Int?; let count: Int; let save: Bool }
private struct QuizBody: Encodable { let units: [Int]; let count: Int; let focus: String }
private struct GradeBody: Encodable { let type: String; let prompt: String; let response: String; let documents: String }
private struct ResultsBody: Encodable { let results: [StudyResult] }
private struct ConsentBody: Encodable { let allowed: Bool; let version: String }
private struct ReportBody: Encodable { let kind: String; let content: String; let note: String }
private struct CardsResponse: Decodable { let cards: [Flashcard] }
private struct QuizResponse: Decodable { let questions: [AIQuizQuestion] }
private struct OKResponse: Decodable { let ok: Bool }
private struct ServerError: Decodable { let error: String; let reason: String? }
private struct RemainingInfo: Decodable { let remaining: Int? }
private struct UsageResponse: Decodable { let remaining: Int }
