#if targetEnvironment(simulator)
import XCTest
@testable import Forma

final class SimulatorReplayTests: XCTestCase {
    // Opt in using scripts/test-ios-clips.sh. No videos are target resources.
    @MainActor
    func testOfflineVideo() async throws {
        guard #available(iOS 26.0, *) else { throw XCTSkip("Video replay requires iOS 26 or later.") }
        let folder = URL.cachesDirectory.appending(path: "FormaOfflineClips")
        let manifest = folder.appending(path: "manifest.json")
        guard FileManager.default.fileExists(atPath: manifest.path) else {
            throw XCTSkip("Use scripts/test-ios-clips.sh to supply the private video fixtures.")
        }
        let model = try XCTUnwrap(Bundle.main.path(forResource: "pose", ofType: "task"))
        let engine = try MovementEngine()
        let results = try await MovementReplay.run(
            folder: folder, model: model, manifest: manifest,
            reset: { try engine.reset($0 == "squat" ? .squat : .pushup, language: "en-IN") },
            measure: { joints, ms, width, height in
                let reading = try engine.measure(
                    BodyFrame(points: joints, ms: ms, width: width, height: height, gesture: nil))
                return ReplaySample(
                    ready: reading.ready, counted: reading.rep != nil, scored: reading.rep?.score != nil)
            })
        // Keep the whole development set, including the three negative controls.
        for (name, clips, labeled) in [("squat", 14, 46), ("pushup", 17, 50)] {
            let stats = try XCTUnwrap(results[name])
            XCTAssertEqual(stats.clips, clips, name)
            XCTAssertEqual(stats.labeled, labeled, name)
            XCTAssertGreaterThan(stats.matches, labeled / 2, name)
            XCTAssertGreaterThan(stats.scored, 0, name)
            XCTAssertEqual(stats.extras, 0, name)
        }
        // A skipped XCTest exits successfully. Let the driver verify replay actually ran.
        try Data().write(to: folder.appending(path: "completed"))
    }
}
#endif
