import Foundation
import JavaScriptCore

enum Exercise: Int, CaseIterable, Identifiable {
    case squat = 0
    case pushup = 1
    case curl = 6
    case deadlift = 40
    case press = 48

    var id: Int { rawValue }
    var name: String {
        switch self {
        case .squat: "Bodyweight squat"
        case .pushup: "Push-up"
        case .curl: "Standing curl"
        case .deadlift: "Romanian deadlift"
        case .press: "Overhead press"
        }
    }
    var joint: String {
        switch self {
        case .squat: "Knee"
        case .deadlift: "Hip"
        default: "Elbow"
        }
    }
    var view: String { self == .press ? "Front view" : "Side view" }
    var gear: String { self == .deadlift || self == .press ? "Barbell" : "No equipment" }
    var setup: String {
        switch self {
        case .squat: "Stand sideways with your shoulders, hips and ankles in frame. Hold still to start."
        case .pushup:
            "Place the phone low and slightly forward of your side. Start in a high plank with your feet visible."
        case .curl: "Turn sideways with your arm straight. Keep your shoulder, elbow, wrist and hip visible."
        case .deadlift: "Start upright with the bar at your thighs. Keep your entire side in view."
        case .press:
            "Face the camera with both hands at shoulder height. Leave room above your head for the press."
        }
    }
}

struct CoachingLanguage: Identifiable {
    let id: String
    let name: String
    static let options = [
        ("en-IN", "English"), ("te-IN", "తెలుగు"), ("hi-IN", "हिन्दी"),
        ("ta-IN", "தமிழ்"), ("kn-IN", "ಕನ್ನಡ"), ("bn-IN", "বাংলা"),
        ("mr-IN", "मराठी"), ("gu-IN", "ગુજરાતી"), ("ml-IN", "മലയാളം"),
        ("pa-IN", "ਪੰਜਾਬੀ"), ("od-IN", "ଓଡ଼ିଆ"),
    ].map { CoachingLanguage(id: $0.0, name: $0.1) }
}

struct MeasuredRep: Decodable, Identifiable {
    let number: Int
    let score: Double?
    let lift, hold, lower: Double?
    let cue, why, progress, label, change: String?
    let before, after: Double?
    let evidence: [JointPoint]?
    var id: Int { number }
}

struct Reading: Decodable {
    let count: Int
    let ready: Bool
    let hint: String
    let spokenHint: String?
    let angle: Double?
    let phase: String?
    let points: [JointPoint]?
    let rep: MeasuredRep?
}

// Only the locally bundled Forma functions run here. The context cannot
// access the camera, network, device storage or arbitrary Swift objects.
@MainActor
final class MovementEngine {
    private let context: JSContext
    private let api: JSValue
    private let decoder = JSONDecoder()
    enum Failure: LocalizedError {
        case bundle, analysis
        var errorDescription: String? {
            switch self {
            case .bundle: "The movement engine could not load. Rebuild the app to try again."
            case .analysis: "Tracking stopped because a measurement could not be read."
            }
        }
    }

    init(bundle: Bundle = .main) throws {
        guard let url = bundle.url(forResource: "Engine", withExtension: "js"),
            let source = try? String(contentsOf: url, encoding: .utf8),
            let context = JSContext(),
            let api = context.evaluateScript(source + "\n;FormaEngine"),
            context.exception == nil, api.isObject
        else { throw Failure.bundle }
        self.context = context
        self.api = api
    }

    @discardableResult private func call(_ key: String, _ arguments: [Any]) throws -> JSValue {
        context.exception = nil
        guard let value = api.invokeMethod(key, withArguments: arguments),
            context.exception == nil
        else { throw Failure.analysis }
        return value
    }

    private func decode<T: Decodable>(_ key: String, _ arguments: [Any]) throws -> T {
        let value = try call(key, arguments)
        guard
            let string = context.objectForKeyedSubscript("JSON")?
                .invokeMethod("stringify", withArguments: [value])?.toString(),
            let result = try? decoder.decode(T.self, from: Data(string.utf8))
        else {
            throw Failure.analysis
        }
        return result
    }

    func reset(_ exercise: Exercise, language: String) throws {
        try call("reset", [exercise.id, language])
    }

    func pause() throws { try call("pause", []) }

    func beginQuestion() throws { try call("beginQuestion", []) }

    func duringQuestion(_ frame: BodyFrame) throws {
        try call("duringQuestion", input(frame))
    }

    private func input(_ frame: BodyFrame) -> [Any] {
        let points = frame.points.map { ["x": $0.x, "y": $0.y, "visibility": $0.visibility] }
        return [points, frame.ms, frame.width, frame.height]
    }

    func measure(_ frame: BodyFrame) throws -> Reading {
        try decode("frame", input(frame))
    }

    func simulation(_ index: Int) throws -> Reading { try decode("simulation", [index]) }

    func showcaseFrame(_ index: Int, tick: Int) throws -> Reading {
        try decode("showcaseFrame", [index, tick])
    }

    func showcaseHold(_ tick: Int) throws { try call("showcaseHold", [tick]) }

    func finishOffer(goal: Int, completed: Int, seconds: Int, elapsedMs: Int, reply: String) throws
        -> FinishOffer?
    {
        try decode("showcaseFinish", [goal, completed, seconds, elapsedMs, reply])
    }

    func pose(_ exercise: Exercise, phase: Double) throws -> [JointPoint] {
        try decode("pose", [exercise.id, phase])
    }

    func prompt(_ kind: String, n: Int = 0) -> String {
        (try? call("prompt", [kind, n]).toString()) ?? ""
    }

    func command(_ reply: String) -> String {
        (try? call("command", [reply]).toString()) ?? "unknown"
    }
}
