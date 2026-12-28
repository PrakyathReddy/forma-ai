import XCTest

@testable import Forma

final class EngineTests: XCTestCase {
    @MainActor
    func testSharedDemoEndToEnd() async throws {
        let engine = try MovementEngine()
        try engine.reset(.pushup, language: "en-IN")
        let measured = try (0..<279).compactMap { try engine.simulation($0).rep }
        XCTAssertEqual(measured.map(\.number), [1, 2, 3])
        XCTAssertEqual(measured.compactMap(\.change), ["repeated", "improved"])
        XCTAssertEqual(measured.compactMap(\.after), [24, 0])
        XCTAssertEqual(measured.last?.evidence?.count, 33)
        XCTAssertTrue(measured.allSatisfy { $0.score != nil && $0.lift != nil && $0.lower != nil })
        XCTAssertEqual(engine.command("Why did you say that?"), "why")
        XCTAssertEqual(engine.command("Was that better?"), "progress")
        XCTAssertEqual(engine.command("stop"), "stop")
        try engine.reset(.pushup, language: "te-IN")
        XCTAssertEqual(engine.command("ఆపు"), "stop")
        XCTAssertTrue(engine.prompt("remaining", n: 4).contains("4"))
        XCTAssertNil(try engine.simulation(0).rep)
    }

    @MainActor
    func testLiveBridgeCountsOnlyCompleteCycles() async throws {
        let engine = try MovementEngine()
        for exercise in Exercise.allCases {
            try engine.reset(exercise, language: "en-IN")
            var t = 0.0
            func feed(_ phase: Double) throws -> Reading {
                let points = try engine.pose(exercise, phase: phase)
                defer { t += 40 }
                return try engine.measure(BodyFrame(points: points, ms: t, width: 460, height: 320, gesture: nil))
            }
            for i in -20...34 { _ = try feed(max(0, Double(i) / 68)) }
            try engine.pause()
            for i in 35...90 { XCTAssertEqual(try feed(min(1, Double(i) / 68)).count, 0) }
            for i in -20...88 { _ = try feed(min(1, max(0, Double(i) / 68))) }
            XCTAssertEqual(try feed(1).count, 1, exercise.name)
            try engine.pause()
            XCTAssertEqual(try feed(0).count, 1)
        }
    }

    @MainActor
    func testDemoCancellationReleasesSessionAndCannotRestart() async throws {
        let session = Workout()
        session.start(.squat, target: 10, language: "en-IN", voiceOn: true, simulated: true)
        XCTAssertFalse(session.audio)
        XCTAssertFalse(session.listening)
        XCTAssertEqual(session.stage, .active)
        session.pause()
        XCTAssertEqual(session.stage, .paused)
        session.resume()
        session.background()
        XCTAssertEqual(session.stage, .paused)
        session.resume()
        XCTAssertEqual(session.stage, .active)
        session.home()
        try await Task.sleep(for: .milliseconds(150))
        XCTAssertEqual(session.stage, .home)
        XCTAssertNil(session.reading)
        XCTAssertTrue(session.reps.isEmpty)
        XCTAssertTrue(session.points.isEmpty)
    }

    @MainActor
    func testEverySelectableSimulatedExerciseAndLength() async throws {
        let engine = try MovementEngine()
        for exercise in Exercise.allCases {
            try engine.reset(exercise, language: "en-IN")
            var measured: [MeasuredRep] = []
            for i in 0..<(30 * 93) {
                let frame = try engine.simulation(i)
                if let rep = frame.rep {
                    measured.append(rep)
                    XCTAssertEqual(rep.number, i / 93 + 1)
                }
                XCTAssertEqual(frame.count, measured.count)
            }
            XCTAssertEqual(measured.map(\.number), Array(1...30), exercise.name)
            XCTAssertTrue(measured.allSatisfy { $0.score != nil })
            XCTAssertThrowsError(try engine.simulation(30 * 93))
        }
    }

    @MainActor
    func testNoCameraOrMicOnTestSetAndPauseFreezesProgress() async throws {
        let session = Workout()
        session.start(.press, target: 0, language: "en-IN", voiceOn: true, simulated: true)
        XCTAssertEqual(session.goal, 1)
        XCTAssertEqual(session.exercise, .press)
        try await Task.sleep(for: .milliseconds(230))
        session.pause()
        let held = session.reading?.angle
        XCTAssertFalse(session.audio)
        XCTAssertFalse(session.canAnswer)
        XCTAssertFalse(session.camera.session.isRunning)
        try await Task.sleep(for: .milliseconds(200))
        XCTAssertEqual(session.reading?.angle, held)
        session.resume()
        session.finish()
        XCTAssertEqual(session.stage, .home)
        session.start(.deadlift, target: 70, language: "te-IN", voiceOn: true, simulated: true)
        XCTAssertEqual(session.goal, 30)
        XCTAssertTrue(session.reps.isEmpty)
        session.home()
    }
}
