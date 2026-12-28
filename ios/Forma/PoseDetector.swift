import CoreVideo
import Foundation
import MediaPipeTasksVision

struct JointPoint: Codable, Sendable {
    let x: Double
    let y: Double
    let visibility: Double
    static let missing = JointPoint(x: 0, y: 0, visibility: 0)
}

// Synchronous video mode runs on the serial capture queue. It keeps timestamps
// tied to acquisition and allows AVFoundation to discard late frames.
final class PoseDetector {
    private let landmarker: PoseLandmarker
    private(set) var ambiguous = false

    init(modelPath: String) throws {
        var options = PoseLandmarkerOptions()
        options.baseOptions.modelAssetPath = modelPath
        options.runningMode = .video
        // Single-person mode retains MediaPipe temporal smoothing.
        options.numPoses = 1
        landmarker = try PoseLandmarker(options: options)
    }

    static func singlePerson(_ poses: [[JointPoint]]) -> [JointPoint] {
        guard poses.count == 1, poses[0].count == 33 else {
            return Array(repeating: .missing, count: 33)
        }
        return poses[0].map { point in
            guard (0...1).contains(point.x), (0...1).contains(point.y),
                (0...1).contains(point.visibility)
            else { return .missing }
            return point
        }
    }

    func detect(_ pixelBuffer: CVPixelBuffer, ms: Double) throws -> [JointPoint] {
        let frame = try MPImage(pixelBuffer: pixelBuffer)
        let result = try landmarker.detect(videoFrame: frame, timestampInMilliseconds: Int(ms))
        ambiguous = result.landmarks.count > 1
        return Self.singlePerson(
            result.landmarks.map { pose in
                pose.map {
                    JointPoint(x: Double($0.x), y: Double($0.y), visibility: Double($0.visibility ?? 0))
                }
            })
    }
}
