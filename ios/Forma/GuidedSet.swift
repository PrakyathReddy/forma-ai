import AVFoundation
import Observation

struct FinishOffer: Decodable, Equatable {
    let target, banked, remaining: Int
    let accepted: Bool
}

// Saaras transcripts of the bundled synthetic athlete, plus the validated
// time constraint from /api/adjust. The app never opens a mic in this mode.
struct GuidedReplies: Decodable {
    let why, limit, yes, better: String
    let seconds: Int

    static func bundled() throws -> Self {
        guard let url = Bundle.main.url(forResource: "forma-transcript", withExtension: "json") else {
            throw MovementEngine.Failure.bundle
        }
        return try JSONDecoder().decode(Self.self, from: Data(contentsOf: url))
    }
}

enum GuidedMoment: String, CaseIterable {
    case welcome, cue, why, evidence, limit, offer, yes, retry, better, progress, finish

    // 25 Hz, matching the guide capture clock. Includes a short reading gap
    // between voices. These durations also drive silent and paused playback.
    // Preserve the camera timeline and the athlete's natural replies.
    var speechRate: Double { athlete ? 1 : 1.25 }
    var samples: Int {
        moving || athlete ? originalSamples : Int(ceil(Double(originalSamples) / speechRate))
    }

    private var originalSamples: Int {
        switch self {
        case .welcome: 186
        case .cue: 84
        case .why: 59
        case .evidence: 200
        case .limit: 110
        case .offer: 105
        case .yes: 44
        case .retry: 93
        case .better: 61
        case .progress: 92
        case .finish: 86
        }
    }

    var athlete: Bool { [.why, .limit, .yes, .better].contains(self) }
    var moving: Bool { self == .welcome || self == .retry }
    var start: Int { Self.allCases.prefix(while: { $0 != self }).reduce(0) { $0 + $1.samples } }
    static let length = allCases.reduce(0) { $0 + $1.samples }

    var sound: URL? {
        guard self != .retry else { return nil }
        return Bundle.main.url(forResource: "forma-" + rawValue, withExtension: "mp3")
    }
}

@MainActor @Observable
final class GuidedSet {
    static let initialTarget = 8
    let replies: GuidedReplies
    private(set) var moment = GuidedMoment.welcome
    private(set) var tick = 0
    private(set) var proposal: FinishOffer?
    private(set) var muted: Bool
    private(set) var replay: [Int: [[JointPoint]]] = [:]
    @ObservationIgnored private let voice = GuidedAudio()
    @ObservationIgnored private var generation = 0
    @ObservationIgnored private(set) var lastVoice: GuidedMoment?
    private(set) var captionsOnly = false

    init(replies: GuidedReplies, muted: Bool = false) {
        self.replies = replies
        self.muted = muted
    }

    var banked: Int { proposal?.accepted == true ? proposal?.banked ?? 0 : 0 }
    var goal: Int { proposal?.accepted == true ? proposal?.target ?? Self.initialTarget : Self.initialTarget }
    var elapsed: Int { tick - moment.start }
    var finished: Bool { tick >= GuidedMoment.length }
    var progress: Double { Double(tick) / Double(GuidedMoment.length) }
    var remainingTime: Int {
        max(0, replies.seconds - max(0, (tick - GuidedMoment.offer.start) / 25))
    }

    // This is a simulated capture timeline, not wall time. A viewer pausing
    // the demo freezes the example athlete and their time budget together.
    func advance(engine: MovementEngine, reps: [MeasuredRep]) throws -> Reading? {
        guard !finished else { return nil }
        if elapsed == moment.samples {
            guard let next = GuidedMoment.allCases.first(where: { $0.start == tick }) else {
                throw MovementEngine.Failure.analysis
            }
            try enter(next, engine: engine, reps: reps)
            moment = next
        }
        if elapsed == 0 { playLine() }
        defer { tick += 1 }
        if moment.moving {
            let index = moment == .welcome ? elapsed : 186 + elapsed
            let reading = try engine.showcaseFrame(index, tick: tick)
            guard let frame = reading.points, frame.count == 33 else { throw MovementEngine.Failure.analysis }
            replay[index / 93 + 1, default: []].append(frame)
            return reading
        }
        if tick < GuidedMoment.retry.start {
            try engine.showcaseHold(tick)
        }
        return nil
    }

    // The audio is fixed. Never play a line whose observation, decision or
    // count isn't supported by this run through the measurement engine.
    private func enter(_ next: GuidedMoment, engine: MovementEngine, reps: [MeasuredRep]) throws {
        let failure = MovementEngine.Failure.analysis
        switch next {
        case .cue:
            guard reps.count == 2, let rep = reps.last, rep.change == "repeated",
                rep.cue == "Move your shoulders and hips together.",
                rep.before?.rounded() == 24, rep.after?.rounded() == 24, rep.evidence != nil
            else { throw failure }
            try engine.beginQuestion()
        case .evidence:
            guard engine.command(replies.why) == "why" else { throw failure }
        case .offer:
            guard replies.seconds == 20,
                let offer = try engine.finishOffer(
                    goal: goal, completed: reps.count,
                    seconds: replies.seconds, elapsedMs: 0, reply: ""),
                !offer.accepted, offer.banked == reps.count, offer.remaining == 1, offer.target == 3
            else { throw failure }
            proposal = offer
        case .retry:
            guard
                let accepted = try engine.finishOffer(
                    goal: goal, completed: reps.count,
                    seconds: replies.seconds, elapsedMs: (tick - GuidedMoment.offer.start) * 40,
                    reply: replies.yes),
                accepted.accepted, accepted.target == proposal?.target,
                accepted.banked == reps.count, accepted.remaining == proposal?.remaining
            else { throw failure }
            proposal = accepted
        case .better:
            guard reps.count == goal, let rep = reps.last, rep.change == "improved",
                rep.before?.rounded() == 24, rep.after?.rounded() == 0, rep.evidence != nil
            else { throw failure }
        case .progress:
            guard engine.command(replies.better) == "progress",
                reps.last?.progress == "Your shoulders and hips moved more in sync that time."
            else { throw failure }
        case .finish:
            guard reps.count == goal, goal == 3, banked == 2 else { throw failure }
        default: break
        }
    }

    private func playLine() {
        guard !muted, moment != .retry, !captionsOnly else { return }
        generation += 1
        let token = generation
        voice.play(moment.sound, at: Double(elapsed) * 0.04 * moment.speechRate, rate: Float(moment.speechRate)) { [weak self, moment] success in
            guard let self, token == generation else { return }
            if success {
                lastVoice = moment
            } else {
                captionsOnly = true
                stopAudio()
            }
        }
    }

    func toggleSound(paused: Bool) {
        muted.toggle()
        stopAudio()
        if !muted && !paused { playLine() }
    }

    func resumeAudio() {
        if tick > 0 && !finished { playLine() }
    }

    func stopAudio() {
        generation += 1
        voice.stop()
    }
}

// Confine the player and all AVAudioSession operations to one serial queue.
// Even a rapid restart always deactivates the old session before the next clip.
private final class GuidedAudio: @unchecked Sendable {
    private static let queue = DispatchQueue(label: "ai.beyondmatter.forma.demo-audio", qos: .userInitiated)
    private var player: AVAudioPlayer?
    private var activated = false

    func play(_ url: URL?, at offset: Double, rate: Float, result: @escaping @MainActor @Sendable (Bool) -> Void) {
        Self.queue.async { [self] in
            player?.stop()
            player = nil
            do {
                guard let url else { throw MovementEngine.Failure.bundle }
                let clip = try AVAudioPlayer(contentsOf: url)
                // A viewer may resume in the reading gap after speech.
                guard offset < clip.duration else { return }
                if !activated {
                    let audio = AVAudioSession.sharedInstance()
                    try audio.setCategory(.playback, mode: .spokenAudio, options: [.mixWithOthers])
                    try audio.setActive(true)
                    activated = true
                }
                clip.enableRate = true
                clip.rate = rate
                clip.currentTime = offset
                guard clip.play() else { throw MovementEngine.Failure.analysis }
                player = clip
                Task { @MainActor in result(true) }
            } catch {
                Task { @MainActor in result(false) }
            }
        }
    }

    func stop() {
        Self.queue.async { [self] in
            player?.stop()
            player = nil
            if activated {
                try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
                activated = false
            }
        }
    }
}
