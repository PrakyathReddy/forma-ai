import AVFoundation
import CryptoKit
import Foundation
#if os(iOS)
@testable import Forma
#endif

private struct Clip: Decodable {
    let id, move, file, sha256: String
    let returns: [Double]
}

struct ReplayStats {
    var clips = 0, frames = 0, ready = 0
    var clipsWithReps = 0, firstMatched = 0, neverReady = 0
    var scored = 0, labeled = 0, matches = 0, extras = 0

    // One-to-one matching against return timestamps, as in tests/score-movement.mjs.
    mutating func record(_ detections: [Double], expected: [Double]) {
        clips += 1
        labeled += expected.count
        if !expected.isEmpty { clipsWithReps += 1 }
        var remaining = expected[...]
        let limit = 0.6 + 1e-9
        for time in detections {
            while let ref = remaining.first, ref < time - limit { remaining.removeFirst() }
            if let ref = remaining.first, abs(time - ref) <= limit {
                if remaining.startIndex == 0 { firstMatched += 1 }
                matches += 1
                remaining.removeFirst()
            } else { extras += 1 }
        }
    }
}


struct ReplaySample {
    let ready: Bool
    let counted: Bool
    let scored: Bool
}

// Use the same 15 Hz source timestamps, pose detector and one-to-one matching
// on both hosts. Each caller exercises its own path into the movement engine.
@available(iOS 26.0, macOS 26.0, *)
@MainActor
enum MovementReplay {
    enum Failure: Error { case invalidClip(String), frame }

    static func run(
        folder: URL, model: String, manifest: URL,
        reset: (String) throws -> Void,
        measure: ([JointPoint], Double, Int, Int) throws -> ReplaySample
    ) async throws -> [String: ReplayStats] {
        let clips = try JSONDecoder().decode([Clip].self, from: Data(contentsOf: manifest))
        var results: [String: ReplayStats] = [:]
        var hashes = Set<String>()
        print(ProcessInfo.processInfo.operatingSystemVersionString, "· MediaPipeTasksVision",
              SHA256.hash(data: try Data(contentsOf: URL(fileURLWithPath: model))))
        for move in ["squat", "pushup"] {
            var stats = ReplayStats()
            for clip in clips where clip.move == move {
                guard clip.file.hasSuffix(".mp4"), !clip.file.contains("/") else {
                    throw Failure.invalidClip(clip.id)
                }
                let file = folder.appendingPathComponent(clip.file)
                let hash = SHA256.hash(data: try Data(contentsOf: file)).map { String(format: "%02x", $0) }.joined()
                guard hash == clip.sha256, hashes.insert(hash).inserted else { throw Failure.invalidClip(clip.id) }
                let asset = AVURLAsset(url: file)
                guard let track = try await asset.loadTracks(withMediaType: .video).first,
                      try await track.load(.preferredTransform).isIdentity else { throw Failure.invalidClip(clip.id) }
                let reader = try AVAssetReader(asset: asset)
                let output = AVAssetReaderTrackOutput(track: track, outputSettings: [
                    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA
                ])
                let provider = reader.outputProvider(for: output)
                try reader.start()

                let detector = try PoseDetector(modelPath: model)
                try reset(move)
                let readyBefore = stats.ready
                var step = 1
                var times: [Double] = []
                while let sample = try await provider.next() {
                    // First source frame at or after each 15 Hz tick. Preserve the real timestamp.
                    let t = sample.presentationTimeStamp.seconds
                    guard t + 0.000001 >= Double(step) / 15 else { continue }
                    step = 1 + Int((t + 0.000001) * 15)
                    try sample.withUnsafeSampleBuffer { buffer in
                        guard let image = buffer.imageBuffer else { throw Failure.frame }
                        try autoreleasepool {
                            let w = CVPixelBufferGetWidth(image), h = CVPixelBufferGetHeight(image)
                            let joints = try detector.detect(image, ms: t * 1000)
                            let result = try measure(joints, t * 1000, w, h)
                            stats.frames += 1
                            if result.ready { stats.ready += 1 }
                            if result.counted { times.append(t) }
                            if result.scored { stats.scored += 1 }
                        }
                    }
                }
                guard reader.status == .completed else { throw Failure.invalidClip(clip.id) }
                if !clip.returns.isEmpty, stats.ready == readyBefore { stats.neverReady += 1 }
                stats.record(times, expected: clip.returns)
                print(clip.id, "expected", clip.returns.count, "detected", times.map { String(format: "%.2f", $0) })
                fflush(stdout)
            }
            print(move, stats)
            results[move] = stats
        }
        return results
    }
}
