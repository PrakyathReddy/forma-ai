import AVFoundation
import SwiftUI
import Vision

struct BodyFrame: Sendable {
    let points: [JointPoint]
    let ms: Double
    let width: Int
    let height: Int
    let gesture: String?
}

enum CameraError: LocalizedError {
    case unavailable, permission, interrupted, tracking

    var errorDescription: String? {
        switch self {
        case .unavailable: "No front camera available. Try the demo or use an iPhone with a front camera."
        case .permission: "Allow camera access for Forma in Settings to start tracking."
        case .interrupted: "Camera interrupted. Return to Forma and start the camera again."
        case .tracking: "Movement tracking stopped. Restart the camera to try again."
        }
    }
}

@MainActor
final class CameraService {
    let session = AVCaptureSession()
    var onFrame: ((BodyFrame) -> Void)?
    var onFailure: ((String) -> Void)?

    // Keep old and new sessions ordered even if the user immediately restarts.
    private let queue = DispatchQueue(label: "ai.beyondmatter.forma.capture", qos: .userInitiated)
    private var capture: PoseCapture?
    private var generation = UUID()

    func start() async throws {
        stop()
        let token = generation
        guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front)
        else { throw CameraError.unavailable }
        let granted = await AVCaptureDevice.requestAccess(for: .video)
        guard generation == token, !Task.isCancelled else { throw CancellationError() }
        guard granted else { throw CameraError.permission }

        let pipe = PoseCapture(session: session, device: device, queue: queue) { [weak self] frame in
            guard let self, generation == token else { return }
            onFrame?(frame)
        } failure: { [weak self] error in
            guard let self, generation == token else { return }
            stop()
            onFailure?(error.localizedDescription)
        }
        capture = pipe
        do {
            try await pipe.start()
            guard generation == token, !Task.isCancelled else { throw CancellationError() }
        } catch {
            if generation == token { stop() }
            throw error
        }
    }

    func stop() {
        generation = UUID()
        capture?.stop()
        capture = nil
    }

    deinit { capture?.stop() }
}

struct CameraPreview: UIViewRepresentable {
    let session: AVCaptureSession

    final class Surface: UIView {
        override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
        var preview: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
    }

    func makeUIView(context: Context) -> Surface {
        let surface = Surface()
        surface.preview.videoGravity = .resizeAspect
        surface.preview.session = session
        return surface
    }

    func updateUIView(_ surface: Surface, context: Context) {
        // Front preview layers mirror automatically. The detector input never mirrors.
        if surface.preview.session !== session { surface.preview.session = session }
    }
}

// iPhone front sensors don't all share the same physical orientation.
// Keep frames aligned with the portrait preview even when starting on a stand.
private func portraitAngle(for device: AVCaptureDevice) -> CGFloat {
    let coordinator = AVCaptureDevice.RotationCoordinator(device: device, previewLayer: nil)
    #if compiler(>=6.4)
        if #available(iOS 27, *) {
            return coordinator.videoRotationAngleRelative(toDeviceOrientation: .portrait)
        }
    #endif
    return coordinator.videoRotationAngleForHorizonLevelCapture
}

// All mutable capture state, including event subscriptions, is confined to
// the serial capture queue. Only value-type landmark data leaves that queue.
private final class PoseCapture: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate, @unchecked Sendable {
    let device: AVCaptureDevice
    let session: AVCaptureSession
    let queue: DispatchQueue
    let deliver: @MainActor (BodyFrame) -> Void
    let failure: @MainActor (CameraError) -> Void
    private let output = AVCaptureVideoDataOutput()
    private var pose: PoseDetector?
    private let hands = VNDetectHumanHandPoseRequest()
    private let deliverySlot = DispatchSemaphore(value: 1)
    private var observers: [NSObjectProtocol] = []
    private var input: AVCaptureDeviceInput?
    private var latch = GestureHold()
    private var lastHands = -Double.infinity
    private var missed = 0

    init(
        session: AVCaptureSession, device: AVCaptureDevice, queue: DispatchQueue,
        deliver: @escaping @MainActor (BodyFrame) -> Void,
        failure: @escaping @MainActor (CameraError) -> Void
    ) {
        self.device = device
        self.session = session
        self.queue = queue
        self.deliver = deliver
        self.failure = failure
        super.init()
        hands.maximumHandCount = 2
    }

    // Enqueue before the first suspension so a rapid stop cannot overtake start.
    @MainActor
    func start() async throws {
        try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in
            queue.async { [self] in
                do {
                    try configure()
                    for name in [
                        AVCaptureSession.wasInterruptedNotification, AVCaptureSession.runtimeErrorNotification,
                    ] {
                        observers.append(
                            NotificationCenter.default.addObserver(
                                forName: name, object: session, queue: nil
                            ) { [weak self] _ in
                                DispatchQueue.main.async { [weak self] in self?.failure(.interrupted) }
                            })
                    }
                    session.startRunning()
                    guard session.isRunning else { throw CameraError.interrupted }
                    done.resume()
                } catch {
                    done.resume(throwing: error)
                }
            }
        }
    }

    private func configure() throws {
        guard let path = Bundle.main.path(forResource: "pose", ofType: "task") else { throw CameraError.tracking }
        pose = try PoseDetector(modelPath: path)
        session.beginConfiguration()
        defer { session.commitConfiguration() }
        session.automaticallyConfiguresApplicationAudioSession = false
        if session.canSetSessionPreset(.hd1280x720) { session.sessionPreset = .hd1280x720 }
        guard let camera = try? AVCaptureDeviceInput(device: device), session.canAddInput(camera)
        else { throw CameraError.unavailable }
        session.addInput(camera)
        input = camera
        output.alwaysDiscardsLateVideoFrames = true
        output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
        guard session.canAddOutput(output) else { throw CameraError.unavailable }
        session.addOutput(output)
        let rotation = portraitAngle(for: device)
        guard let connection = output.connection(with: .video), connection.isVideoRotationAngleSupported(rotation)
        else { throw CameraError.unavailable }
        connection.videoRotationAngle = rotation
        if connection.isVideoMirroringSupported {
            connection.automaticallyAdjustsVideoMirroring = false
            connection.isVideoMirrored = false
        }
        output.setSampleBufferDelegate(self, queue: queue)
    }

    func stop() {
        queue.async { [self] in
            observers.forEach { NotificationCenter.default.removeObserver($0) }
            observers.removeAll()
            output.setSampleBufferDelegate(nil, queue: nil)
            session.stopRunning()
            session.beginConfiguration()
            if session.outputs.contains(output) { session.removeOutput(output) }
            if let input { session.removeInput(input) }
            self.input = nil
            self.pose = nil
            session.commitConfiguration()
        }
    }

    func captureOutput(
        _ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer,
        from connection: AVCaptureConnection
    ) {
        let ms = sampleBuffer.presentationTimeStamp.seconds * 1000
        guard let pose, ms.isFinite, let image = sampleBuffer.imageBuffer,
            deliverySlot.wait(timeout: .now()) == .success
        else { return }
        let width = CVPixelBufferGetWidth(image)
        let height = CVPixelBufferGetHeight(image)
        let handler = VNImageRequestHandler(cvPixelBuffer: image, orientation: .up)
        let points: [JointPoint]
        do {
            points = try pose.detect(image, ms: ms)
            missed = 0
        } catch {
            points = Array(repeating: .missing, count: 33)
            missed += 1
            if missed == 10 { DispatchQueue.main.async { [failure] in failure(.tracking) } }
        }

        // Run the more expensive hand detector independently at ~10 Hz. A
        // missing hand result must never suppress a valid body measurement.
        var gesture: String?
        if ms - lastHands >= 95 || ms <= lastHands {
            lastHands = ms
            if missed == 0, !pose.ambiguous, (try? handler.perform([hands])) != nil {
                let candidates = (hands.results ?? []).compactMap {
                    HandSignal.detect($0, size: CGSize(width: width, height: height))
                }
                gesture = latch.update(candidates, ms: ms)
            } else {
                latch.interrupt()
            }
        }
        let frame = BodyFrame(points: points, ms: ms, width: width, height: height, gesture: gesture)
        DispatchQueue.main.async { [deliver, deliverySlot] in
            defer { deliverySlot.signal() }
            deliver(frame)
        }
    }
}

// Pixel distances keep the gesture tests independent of the preview aspect ratio.
struct HandSignal {
    let action: String
    let wrist: CGPoint
    let palm: CGFloat

    static func detect(_ hand: VNHumanHandPoseObservation, size: CGSize) -> HandSignal? {
        guard let joints = try? hand.recognizedPoints(.all) else { return nil }
        return classify(
            joints.compactMapValues { p in
                guard p.confidence >= 0.45, (0...1).contains(p.x), (0...1).contains(p.y) else { return nil }
                return CGPoint(x: p.x * size.width, y: (1 - p.y) * size.height)
            }, size: size)
    }

    static func classify(_ points: [VNHumanHandPoseObservation.JointName: CGPoint], size: CGSize) -> HandSignal? {
        func point(_ key: VNHumanHandPoseObservation.JointName) -> CGPoint? { points[key] }
        guard let wrist = point(.wrist), let middle = point(.middleMCP),
            let indexTip = point(.indexTip), let middleTip = point(.middleTip),
            let indexPIP = point(.indexPIP), let middlePIP = point(.middlePIP),
            let ringTip = point(.ringTip), let littleTip = point(.littleTip),
            let ringPIP = point(.ringPIP), let littlePIP = point(.littlePIP)
        else { return nil }
        let palm = distance(middle, wrist)
        guard palm >= 0.026 * min(size.width, size.height) else { return nil }
        func folded(_ tip: CGPoint, _ joint: CGPoint) -> Bool {
            distance(tip, wrist) < distance(joint, wrist) + 0.08 * palm
        }
        guard folded(ringTip, ringPIP), folded(littleTip, littlePIP) else { return nil }
        if indexPIP.y - indexTip.y > 0.33 * palm, middlePIP.y - middleTip.y > 0.33 * palm,
            distance(indexTip, middleTip) > distance(indexPIP, middlePIP) + 0.17 * palm,
            middle.y < wrist.y - 0.45 * palm
        {
            return HandSignal(action: "checkIn", wrist: wrist, palm: palm)
        }
        guard folded(indexTip, indexPIP), folded(middleTip, middlePIP),
            let thumb = point(.thumbTip), let base = point(.thumbMP),
            abs(thumb.y - base.y) > max(0.45 * palm, abs(thumb.x - base.x) * 1.35)
        else { return nil }
        let up = thumb.y < base.y
        let fingers = [indexTip, middleTip, ringTip, littleTip, indexPIP, middlePIP, ringPIP, littlePIP]
        guard fingers.allSatisfy({ (up ? $0.y - thumb.y : thumb.y - $0.y) > 0.16 * palm })
        else { return nil }
        return HandSignal(action: up ? "resume" : "finish", wrist: wrist, palm: palm)
    }
}

private func distance(_ a: CGPoint, _ b: CGPoint) -> CGFloat { hypot(a.x - b.x, a.y - b.y) }

struct GestureHold {
    private var pending: HandSignal?
    private var latched: String?
    private var release: Double?
    private var previous = -Double.infinity
    private var since = 0.0

    // A tracking failure breaks an in-progress hold, but cannot prove release.
    mutating func interrupt() {
        pending = nil
        release = nil
    }

    mutating func update(_ signals: [HandSignal], ms: Double) -> String? {
        guard ms.isFinite else {
            interrupt()
            return nil
        }
        if ms <= previous || ms - previous > 400 { interrupt() }
        previous = ms
        // A stop takes priority, including during a previously latched command.
        guard
            let signal = signals.first(where: { $0.action == "finish" }) ?? signals.first(where: {
                $0.action == "checkIn"
            }) ?? signals.first
        else {
            pending = nil
            if let release {
                if ms - release >= 250 { latched = nil }
            } else {
                release = ms
            }
            return nil
        }
        release = nil
        guard let prior = pending, prior.action == signal.action,
            distance(prior.wrist, signal.wrist) <= max(prior.palm, signal.palm) * 1.5
        else {
            pending = signal
            since = ms
            return nil
        }
        let stop = signal.action == "finish"
        guard latched == nil || (stop && latched != "finish"), ms - since >= (stop ? 650 : 850)
        else { return nil }
        latched = signal.action
        return signal.action
    }
}
