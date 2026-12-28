import AVFoundation
import CryptoKit
import Foundation

private enum VoiceError: LocalizedError {
    case permission, microphone, transcription
    var errorDescription: String? {
        switch self {
        case .permission: return "Enable microphone access for Forma in Settings to answer by voice."
        case .microphone: return "The microphone is unavailable. Check your audio connection."
        case .transcription: return "I couldn’t hear your reply. Check your connection and try again."
        }
    }
}

// The engine owns the callback thread. Only the bounded sample buffer crosses
// that boundary. No audio is written to disk, including on cancellation.
private final class ReplyTap: @unchecked Sendable {
    private let lock = NSLock()
    private var clip: VoiceClip
    private var invalid = false
    init?(sampleRate: Double) {
        guard let clip = VoiceClip(sampleRate: sampleRate) else { return nil }
        self.clip = clip
    }

    func install(on input: AVAudioInputNode) {
        input.installTap(onBus: 0, bufferSize: 2048, format: nil) { [self] buffer, _ in
            lock.withLock {
                guard let channel = buffer.floatChannelData?[0], buffer.stride == 1,
                    buffer.format.sampleRate == Double(clip.rate)
                else {
                    invalid = true
                    return
                }
                clip.append(UnsafeBufferPointer(start: channel, count: Int(buffer.frameLength)))
            }
        }
    }

    func finished() throws -> Bool {
        try lock.withLock {
            guard !invalid else { throw VoiceError.microphone }
            return clip.complete
        }
    }

    func audio() throws -> Data? {
        try lock.withLock {
            guard !invalid else { throw VoiceError.microphone }
            return clip.wav()
        }
    }
}

private final class NoVoiceRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession, task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}

@MainActor
final class VoiceService {
    var onListening: ((Bool) -> Void)?
    var onInterruption: (() -> Void)?

    private let audio = AVAudioSession.sharedInstance()
    private var activated = false
    private var engine: AVAudioEngine?
    private var player: AVAudioPlayer?
    private var speech: AVSpeechSynthesizer?
    private var network: URLSession?
    private var observers: [NSObjectProtocol] = []
    private var active = false
    private var turn = 0

    init() {
        let center = NotificationCenter.default
        observers.append(
            center.addObserver(
                forName: AVAudioSession.interruptionNotification, object: audio, queue: .main
            ) { [weak self] note in
                guard let kind = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
                    kind == AVAudioSession.InterruptionType.began.rawValue
                else { return }
                MainActor.assumeIsolated { self?.interrupt() }
            })
        observers.append(
            center.addObserver(
                forName: AVAudioSession.routeChangeNotification, object: audio, queue: .main
            ) { [weak self] note in
                guard let kind = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
                    kind == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue
                else { return }
                MainActor.assumeIsolated { self?.interrupt() }
            })
    }

    deinit {
        for observer in observers { NotificationCenter.default.removeObserver(observer) }
    }

    private func interrupt() {
        guard active else { return }
        stop()
        onInterruption?()
    }

    func stop() {
        turn &+= 1
        active = false
        network?.invalidateAndCancel()
        network = nil
        player?.stop()
        player = nil
        speech?.stopSpeaking(at: .immediate)
        speech = nil
        releaseAudio()
    }

    private func releaseAudio() {
        let recording = engine != nil
        if let engine {
            engine.stop()
            engine.inputNode.removeTap(onBus: 0)
            self.engine = nil
        }
        if activated {
            try? audio.setActive(false, options: .notifyOthersOnDeactivation)
            activated = false
        }
        if recording { onListening?(false) }
    }

    private func check(_ id: Int) throws {
        guard id == turn, !Task.isCancelled else { throw CancellationError() }
    }

    func speak(_ text: String, lang: String) async {
        guard !Task.isCancelled, !text.isEmpty else { return }
        stop()
        active = true
        let id = turn
        defer { if id == turn { stop() } }
        let body = try? JSONEncoder().encode(["text": text, "lang": lang])
        var remote: AVAudioPlayer?
        if let body, let wav = try? await post(body, to: .speak) {
            remote = try? AVAudioPlayer(data: wav)
        }
        guard id == turn, !Task.isCancelled else { return }
        do {
            try audio.setCategory(.playback, mode: .spokenAudio, options: .duckOthers)
            try audio.setActive(true)
            activated = true
            remote?.enableRate = true
            remote?.rate = 1.25
            if let remote, remote.play() {
                player = remote
            } else {
                let utterance = AVSpeechUtterance(string: text)
                utterance.rate = AVSpeechUtteranceDefaultSpeechRate * 1.18
                utterance.voice = AVSpeechSynthesisVoice(language: lang == "od-IN" ? "or-IN" : lang)
                let synth = AVSpeechSynthesizer()
                synth.usesApplicationAudioSession = true
                speech = synth
                synth.speak(utterance)
            }
            // Wait for playback to end before a check-in can open the microphone.
            let deadline = ContinuousClock.now + .seconds(30)
            repeat {
                try await Task.sleep(for: .milliseconds(50))
                try check(id)
                if .now >= deadline { throw VoiceError.microphone }
            } while player?.isPlaying == true || speech?.isSpeaking == true
        } catch {
            if id == turn && !Task.isCancelled { interrupt() }
        }
    }

    func listen() async throws -> String {
        try Task.checkCancellation()
        stop()
        active = true
        let id = turn
        defer { if id == turn { stop() } }
        let granted = await AVAudioApplication.requestRecordPermission()
        try check(id)
        guard granted else { throw VoiceError.permission }
        let wav: Data?
        do {
            let input = AVAudioEngine()
            try audio.setCategory(.record, mode: .default, options: .allowBluetoothHFP)
            try audio.setActive(true)
            activated = true
            let format = input.inputNode.outputFormat(forBus: 0)
            guard format.channelCount > 0, format.commonFormat == .pcmFormatFloat32,
                let tap = ReplyTap(sampleRate: format.sampleRate)
            else {
                throw VoiceError.microphone
            }
            tap.install(on: input.inputNode)
            engine = input
            try input.start()
            let deadline = ContinuousClock.now + .seconds(8)
            onListening?(true)
            while .now < deadline {
                try await Task.sleep(for: .milliseconds(40))
                try check(id)
                guard input.isRunning else { throw VoiceError.microphone }
                if try tap.finished() { break }
            }
            // Release hardware before encoding or sending a single byte.
            releaseAudio()
            try check(id)
            wav = try tap.audio()
        } catch {
            try check(id)
            throw VoiceError.microphone
        }
        guard let wav else { return "" }
        struct Transcript: Decodable { let text: String }
        do {
            let data = try await post(wav, to: .listen)
            try check(id)
            return try JSONDecoder().decode(Transcript.self, from: data)
                .text.trimmingCharacters(in: .whitespacesAndNewlines)
        } catch {
            try check(id)
            throw VoiceError.transcription
        }
    }

    struct Response: Decodable {
        let kind: String
        let reply: String
    }

    func opening(_ move: Int, lang: String) async throws -> String {
        struct Opening: Decodable { let line: String }
        let data = try JSONSerialization.data(withJSONObject: ["kind": "opening", "currentId": move, "lang": lang])
        let response = try await post(data, to: .coach)
        try Task.checkCancellation()
        return try JSONDecoder().decode(Opening.self, from: response).line
    }

    func respond(_ text: String, move: Int, lang: String, recent: [[String]]) async throws -> Response {
        let payload: [String: Any] = [
            "text": text, "lang": lang, "currentId": move, "handsFree": true,
            "dialogue": Array(recent.suffix(3)),
            "prior": ["seconds": 300, "quiet": false, "standing": false, "avoid": [Int]()] as [String: Any]
        ]
        let response = try await post(JSONSerialization.data(withJSONObject: payload), to: .adjust)
        try Task.checkCancellation()
        return try JSONDecoder().decode(Response.self, from: response)
    }

    private func post(_ data: Data, to endpoint: VoiceEndpoint) async throws -> Data {
        let request = endpoint.request(data)
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.timeoutIntervalForResource = endpoint == .speak ? 4 : 10
        let session = URLSession(configuration: config)
        network = session
        defer {
            session.invalidateAndCancel()
            if network === session { network = nil }
        }
        let (result, response) = try await session.data(for: request, delegate: NoVoiceRedirects())
        guard (response as? HTTPURLResponse)?.statusCode == 200 else {
            throw VoiceError.transcription
        }
        return result
    }
}

enum VoiceEndpoint: String {
    case listen, speak, coach, adjust

    func request(_ data: Data) -> URLRequest {
        let origin = "https://forma.beyondmatter.ai"
        var request = URLRequest(url: URL(string: origin + "/api/" + rawValue)!)
        request.httpMethod = "POST"
        request.httpBody = data
        request.setValue(origin, forHTTPHeaderField: "Origin")
        request.setValue("1", forHTTPHeaderField: "X-Forma")
        request.setValue(self == .listen ? "audio/wav" : "application/json", forHTTPHeaderField: "Content-Type")
        // CloudFront signs the exact payload digest at the Forma gateway.
        let digest = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
        request.setValue(digest, forHTTPHeaderField: "x-amz-content-sha256")
        return request
    }
}
