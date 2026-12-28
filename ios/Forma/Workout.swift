import AVFoundation
import Observation
import SwiftUI

@MainActor @Observable
final class Workout {
    enum Stage { case home, starting, active, paused, checkIn, suspended, review }
    private(set) var stage = Stage.home
    private(set) var exercise = Exercise.squat
    private(set) var goal = 10
    private(set) var demo = false
    private(set) var guide: GuidedSet?
    var showcase: Bool { guide != nil }
    var originalGoal: Int { showcase ? GuidedSet.initialTarget : goal }
    var showcaseSeconds: Int { guide?.replies.seconds ?? 0 }
    var showcaseBanked: Int { guide?.banked ?? 0 }
    var replayFrames: [Int: [[JointPoint]]] { guide?.replay ?? [:] }
    private(set) var audio = false
    private(set) var listening = false
    private(set) var canAnswer = false
    private(set) var message = ""
    private(set) var points: [JointPoint] = []
    private(set) var aspect = 9.0 / 16
    private(set) var reps: [MeasuredRep] = []
    private(set) var angles: [Double] = []
    private(set) var reading: Reading?
    private(set) var isAnswering = false
    let camera = CameraService()

    @ObservationIgnored private let engine = try? MovementEngine()
    @ObservationIgnored private let voice = VoiceService()
    @ObservationIgnored private var language = "en-IN"
    @ObservationIgnored private var demoIndex = 0
    @ObservationIgnored private var session: Task<Void, Never>?
    @ObservationIgnored private var speech: Task<Void, Never>?
    @ObservationIgnored private var timeout: Task<Void, Never>?
    @ObservationIgnored private var lastHint: String?
    @ObservationIgnored private var lastSpoken = ContinuousClock.now
    @ObservationIgnored private var began = false
    @ObservationIgnored private var observingQuestion = false

    init() {
        camera.onFrame = { [weak self] frame in self?.accept(frame) }
        camera.onFailure = { [weak self] error in self?.suspend(error) }
        voice.onListening = { [weak self] active in
            guard let self else { return }
            listening = active
            if stage == .checkIn {
                message = active ? "Listening…" : "Checking your reply…"
            }
        }
        voice.onInterruption = { [weak self] in self?.suspend("Audio interrupted. Resume when you’re ready.") }
    }

    func startShowcase() {
        start(
            .pushup, target: GuidedSet.initialTarget, language: "en-IN", voiceOn: false,
            simulated: true, guided: true)
    }

    func start(
        _ move: Exercise, target: Int, language: String, voiceOn: Bool, simulated: Bool = false,
        guided: Bool = false, conversational: Bool = false
    ) {
        release()
        guide = nil
        exercise = move
        goal = min(30, max(1, target))
        self.language = language
        demo = simulated
        recent.removeAll()
        self.conversational = conversational && voiceOn && !guided
        audio = voiceOn && (!simulated || self.conversational)
        canAnswer = false
        reps = []
        began = false
        demoIndex = 0
        aspect = simulated ? 460.0 / 320 : 9.0 / 16
        do {
            guard let engine else { throw MovementEngine.Failure.bundle }
            if guided {
                guard simulated, exercise == .pushup, goal == GuidedSet.initialTarget else {
                    throw MovementEngine.Failure.analysis
                }
                guide = GuidedSet(replies: try .bundled())
            }
            try engine.reset(exercise, language: language)
            connect()
        } catch {
            stage = .suspended
            message = error.localizedDescription
        }
    }

    private func connect() {
        UIApplication.shared.isIdleTimerDisabled = true
        stage = .starting
        if demo {
            if conversational {
                message = "Preparing voice coach…"
                session = Task {
                    let allowed = await AVAudioApplication.requestRecordPermission()
                    guard !Task.isCancelled, stage == .starting else { return }
                    canAnswer = allowed && audio
                    resume()
                }
                return
            }
            resume()
            return
        }
        message = exercise.setup
        session = Task {
            do {
                try await camera.start()
                guard !Task.isCancelled else { return }
                // Request permission while the phone is still in reach. Only a
                // recording starts after the session enters the active state.
                if audio {
                    let allowed = await AVAudioApplication.requestRecordPermission()
                    guard !Task.isCancelled else { return }
                    canAnswer = audio && allowed
                }
                resume()
            } catch {
                if !Task.isCancelled { suspend(error.localizedDescription) }
            }
        }
    }

    private func runDemo() {
        session?.cancel()
        session = Task {
            var nextFrame = ContinuousClock.now
            while !Task.isCancelled, stage == .active, !(guide?.finished ?? (demoIndex >= goal * 93)) {
                do {
                    if conversational && isAnswering {
                        try await Task.sleep(for: .milliseconds(40))
                        nextFrame = .now
                        continue
                    }
                    guard let engine else { throw MovementEngine.Failure.bundle }
                    let next: Reading?
                    if let guide {
                        next = try guide.advance(engine: engine, reps: reps)
                        goal = guide.goal
                    } else {
                        next = try engine.simulation(demoIndex)
                        demoIndex += 1
                    }
                    if let next {
                        points = next.points ?? []
                        update(next)
                    }
                    // Keep the illustrated clock independent of render time.
                    // If the app stalls, continue without dropping observations.
                    nextFrame += .milliseconds(40)
                    if .now > nextFrame { nextFrame = .now }
                    try await Task.sleep(until: nextFrame, clock: .continuous)
                } catch {
                    if !Task.isCancelled { suspend(error.localizedDescription) }
                    return
                }
            }
            if !Task.isCancelled, stage == .active { finish() }
        }
    }

    @ObservationIgnored private var conversational = false
    @ObservationIgnored private var recent = [[String]]()

    private var demoHint: String {
        switch exercise {
        case .squat: "Watch the knee bend and straighten."
        case .pushup: "Watch the shoulders and hips."
        case .deadlift: "Watch the hips move back."
        case .press: "Watch both arms press up."
        case .curl: "Watch the elbow bend and straighten."
        }
    }

    func repeatSet() {
        guard stage == .review && demo else { return }
        if showcase {
            startShowcase()
            return
        }
        start(exercise, target: goal, language: language, voiceOn: audio, simulated: true, conversational: conversational)
    }

    func resume() {
        guard engine != nil else { return }
        observingQuestion = false
        if stage == .suspended {
            connect()
            return
        }
        cancelAudio()
        stage = .active
        if !demo || demoIndex == 0 { message = demo ? demoHint : exercise.setup }
        if demo {
            guide?.resumeAudio()
            runDemo()
            if conversational { converse(introduce: demoIndex == 0) }
        } else {
            armTimeout()
            lastHint = nil
            lastSpoken = .now - .seconds(5)
            if conversational && began { converse(introduce: false) }
        }
    }

    private func armTimeout() {
        timeout?.cancel()
        timeout = Task {
            do { try await Task.sleep(for: .seconds(45)) } catch { return }
            suspend("Camera off after 45 seconds without a rep. Resume when you’re ready.")
        }
    }

    private func accept(_ frame: BodyFrame) {
        guard stage == .active || stage == .paused || stage == .checkIn else { return }
        if frame.gesture == "finish" {
            finish()
            return
        }
        let alreadyChecking = observingQuestion
        if alreadyChecking {
            do { try engine?.duringQuestion(frame) } catch {
                suspend(error.localizedDescription)
                return
            }
        }
        switch frame.gesture {
        case "checkIn":
            if stage != .checkIn { canAnswer ? ask() : pause() }
            if observingQuestion && !alreadyChecking {
                do { try engine?.duringQuestion(frame) } catch { suspend(error.localizedDescription) }
            }
            return
        case "resume" where stage == .paused || stage == .checkIn:
            resume()
            return
        default: break
        }
        guard stage == .active, let engine else { return }
        points = frame.points
        aspect = Double(frame.width) / Double(frame.height)
        do { update(try engine.measure(frame)) } catch { suspend(error.localizedDescription) }
    }

    private func update(_ result: Reading) {
        let wasReady = reading?.ready == true
        reading = result
        if !result.ready {
            angles.removeAll(keepingCapacity: true)
            message = demo ? demoHint : result.hint
            if !demo, audio, result.hint != lastHint,
                ContinuousClock.now - lastSpoken > .seconds(6),
                let line = result.spokenHint
            {
                lastHint = result.hint
                say(line)
            }
            return
        }
        if !wasReady {
            message = demo ? demoHint : "Ready. Start moving at your pace."
            if !demo {
                cancelAudio()
                if conversational { converse(introduce: !began) }
                else if !began { say(engine?.prompt("begin")) }
                began = true
                lastHint = nil
            }
        }
        if let angle = result.angle {
            angles.append(angle)
            if angles.count > 110 { angles.removeFirst() }
        }
        guard let rep = result.rep else { return }
        reps.append(rep)
        message = rep.cue ?? (rep.score == nil ? "Counted. No clear path score." : "Rep \(rep.number) counted.")
        if reps.count >= goal && !showcase {
            finish()
            return
        }
        if !demo {
            armTimeout()
            if let line = rep.cue {
                if conversational { converse(introduce: false, cue: line) }
                else { say(line) }
            } else if !conversational { cancelAudio() }
        }
    }

    // No simulated user or scripted conversation. The movement engine
    // owns measurements and only the person's words can resume a set.
    private func converse(introduce: Bool, cue: String? = nil) {
        guard audio, conversational, let engine else { return }
        cancelAudio()
        speech = Task {
            if let cue {
                await voice.speak(cue, lang: language)
            } else if introduce, let line = try? await voice.opening(exercise.id, lang: language),
                !Task.isCancelled, reps.isEmpty {
                await voice.speak(line, lang: language)
            }
            while !Task.isCancelled && canAnswer && (stage == .active || stage == .checkIn) {
                do {
                    let question = try await voice.listen()
                    try Task.checkCancellation()
                    if question.isEmpty {
                        if stage == .checkIn { pause(); return }
                        continue
                    }
                    isAnswering = true
                    let intent = engine.command(question)
                    let answer: String
                    switch intent {
                    case "stop": finish(); return
                    case "mute": mute(); return
                    case "pause", "rest", "decline": pause(); return
                    case "resume", "accept":
                        if stage == .checkIn { resume(); return }
                        isAnswering = false
                        continue
                    case "why", "form", "repeat", "progress", "count", "replay":
                        answer = answerFor(intent)
                    default:
                        let turn = try await voice.respond(question, move: exercise.id, lang: language, recent: recent)
                        try Task.checkCancellation()
                        switch turn.kind {
                        case "stop": finish(); return
                        case "answer":
                            answer = turn.reply
                            recent = Array((recent + [[question, answer]]).suffix(3))
                        case "observation": answer = answerFor("form")
                        default: pause("Paused. Review the set before continuing."); return
                        }
                    }
                    isAnswering = true
                    message = answer
                    await voice.speak(answer, lang: language)
                    try Task.checkCancellation()
                    isAnswering = false
                } catch {
                    guard !Task.isCancelled else { return }
                    isAnswering = false
                    canAnswer = false
                    message = error.localizedDescription
                    if stage == .checkIn { pause(message) }
                    return
                }
            }
        }
    }

    private func cancelAudio() {
        speech?.cancel()
        speech = nil
        voice.stop()
        listening = false
        isAnswering = false
    }

    private func say(_ line: String?) {
        guard audio, let line, !line.isEmpty else { return }
        cancelAudio()
        lastSpoken = .now
        speech = Task { await voice.speak(line, lang: language) }
    }

    func pause(_ note: String = "Paused. Give a thumbs up to continue.") {
        cancelAudio()
        if demo {
            session?.cancel()
            guide?.stopAudio()
        } else {
            if !observingQuestion {
                do { try engine?.pause() } catch {
                    suspend(error.localizedDescription)
                    return
                }
            }
            points = []
            angles = []
            reading = nil
            armTimeout()
        }
        stage = .paused
        if !demo { message = note }
    }

    func ask() {
        guard audio, canAnswer, let engine, stage == .active || stage == .paused else { return }
        if conversational && demo {
            pause()
            stage = .checkIn
            converse(introduce: false)
            return
        }
        guard !demo else { return }
        if !observingQuestion {
            do { try engine.beginQuestion() } catch {
                suspend(error.localizedDescription)
                return
            }
            observingQuestion = true
        }
        pause()
        guard stage == .paused else { return }
        stage = .checkIn
        if conversational { converse(introduce: false); return }
        message = engine.prompt("resume")
        speech = Task {
            await voice.speak(message, lang: language)
            guard !Task.isCancelled else { return }
            do {
                let reply = try await voice.listen()
                guard !Task.isCancelled else { return }
                let intent = engine.command(reply)
                switch intent {
                case "stop": finish()
                case "resume", "accept": resume()
                case "mute": mute()
                case "pause", "rest", "decline":
                    observingQuestion = false
                    pause()
                case "why", "form", "repeat", "progress", "count", "replay":
                    let answer = answerFor(intent)
                    message = answer
                    isAnswering = true
                    await voice.speak(answer, lang: language)
                    guard !Task.isCancelled else { return }
                    pause(answer)
                default: pause("I didn’t catch that. Show a V to ask again or thumbs up to resume.")
                }
            } catch {
                guard !Task.isCancelled else { return }
                pause(error.localizedDescription)
            }
        }
    }

    func answerFor(_ intent: String) -> String {
        if intent == "count" { return engine?.prompt("remaining", n: goal - reps.count) ?? "" }
        let rep = reps.last
        let text = intent == "progress" ? rep?.progress : intent == "repeat" ? rep?.cue : rep?.why
        return text ?? rep?.why ?? engine?.prompt("unseen") ?? ""
    }

    func mute() {
        audio = false
        canAnswer = false
        if stage == .checkIn || observingQuestion {
            observingQuestion = false
            pause("Voice off. Give a thumbs up to resume.")
        } else {
            cancelAudio()
        }
    }

    private func release() {
        guide?.stopAudio()
        recent.removeAll()
        observingQuestion = false
        session?.cancel()
        session = nil
        timeout?.cancel()
        timeout = nil
        cancelAudio()
        camera.stop()
        UIApplication.shared.isIdleTimerDisabled = false
        points = []
        reading = nil
        angles = []
    }

    private func suspend(_ reason: String) {
        guard stage != .home, stage != .review else { return }
        release()
        if !demo { try? engine?.pause() }
        stage = .suspended
        message = reason
    }

    func background() {
        cancelAudio()
        if demo && (stage == .active || stage == .checkIn || stage == .starting) {
            pause()
        } else if !demo && stage != .suspended {
            suspend("Session paused. Camera and microphone are off.")
        }
    }

    func finish() {
        let completed = reps.count >= goal
        release()
        if reps.isEmpty {
            home()
            return
        }
        stage = .review
        if completed && !demo {
            let line = [reps.last?.cue, engine?.prompt("complete", n: reps.count)]
                .compactMap { $0 }.joined(separator: " ")
            say(line)
        }
        try? engine?.pause()
    }

    func home() {
        release()
        guide = nil
        try? engine?.reset(.squat, language: "en-IN")
        reps = []
        stage = .home
        demo = false
    }
}
