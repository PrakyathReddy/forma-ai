import AVFoundation
import XCTest

@testable import Forma

final class GuidedSetTests: XCTestCase {
    @MainActor
    func testCompleteConversationRunsFromMeasurementsAndAcceptedReply() throws {
        let engine = try MovementEngine()
        try engine.reset(.pushup, language: "en-IN")
        let guide = GuidedSet(replies: try .bundled(), muted: true)
        var reps = [MeasuredRep]()
        var visited = [GuidedMoment]()
        for tick in 0..<GuidedMoment.length {
            if let rep = try guide.advance(engine: engine, reps: reps)?.rep { reps.append(rep) }
            if guide.moment != visited.last { visited.append(guide.moment) }
            let accepted = tick >= GuidedMoment.retry.start
            XCTAssertEqual(guide.goal, accepted ? 3 : 8)
            XCTAssertEqual(guide.banked, accepted ? 2 : 0)
            if tick >= GuidedMoment.cue.start && tick < GuidedMoment.retry.start {
                XCTAssertEqual(reps.count, 2)
            }
            if guide.moment == .offer || guide.moment == .yes {
                XCTAssertEqual(guide.proposal, FinishOffer(target: 3, banked: 2, remaining: 1, accepted: false))
            }
        }
        XCTAssertTrue(guide.finished)
        XCTAssertEqual(guide.progress, 1)
        XCTAssertEqual(visited, GuidedMoment.allCases)
        XCTAssertEqual(reps.map(\.number), [1, 2, 3])
        XCTAssertEqual(reps.compactMap(\.change), ["repeated", "improved"])
        XCTAssertEqual(reps.compactMap(\.after), [24, 0])
        XCTAssertEqual(guide.replay.mapValues(\.count), [1: 93, 2: 93, 3: 93])
        XCTAssertGreaterThan(guide.remainingTime, 0)
        XCTAssertNil(try guide.advance(engine: engine, reps: reps))
    }

    @MainActor
    func testRejectExpiredAmbiguousAndStopReplies() throws {
        let engine = try MovementEngine()
        let replies = try GuidedReplies.bundled()
        for response in [replies.yes, "stop", "maybe", "yes, stop"] {
            let result = try engine.finishOffer(
                goal: 8, completed: 2, seconds: 20, elapsedMs: 6000, reply: response)
            XCTAssertEqual(result?.accepted == true, response == replies.yes)
        }
        XCTAssertNil(
            try engine.finishOffer(goal: 8, completed: 2, seconds: 20, elapsedMs: 16001, reply: replies.yes))
    }

    @MainActor
    func testVoiceResourcesDecodeAndFitWithoutOverlap() throws {
        for moment in GuidedMoment.allCases where moment != .retry {
            let url = try XCTUnwrap(moment.sound, moment.rawValue)
            let player = try AVAudioPlayer(contentsOf: url)
            XCTAssertGreaterThan(player.duration, 0.25)
            XCTAssertLessThan(player.duration / moment.speechRate + 0.12, Double(moment.samples) * 0.04, moment.rawValue)
        }
        XCTAssertEqual(Double(GuidedMoment.length) * 0.04, 40, accuracy: 1)
    }

    @MainActor
    func testPauseSoundAndAbandonWithoutMicrophoneOrPersistence() async throws {
        let session = Workout()
        session.startShowcase()
        let guide = try XCTUnwrap(session.guide)
        try await Task.sleep(for: .milliseconds(300))
        XCTAssertGreaterThan(guide.tick, 0)
        XCTAssertFalse(guide.captionsOnly)
        XCTAssertEqual(guide.lastVoice, .welcome)
        XCTAssertFalse(session.audio)
        XCTAssertFalse(session.canAnswer)
        XCTAssertFalse(session.listening)
        XCTAssertFalse(session.camera.session.isRunning)
        session.background()
        XCTAssertEqual(session.stage, .paused)
        let pauseTick = guide.tick
        try await Task.sleep(for: .milliseconds(180))
        XCTAssertEqual(guide.tick, pauseTick)
        guide.toggleSound(paused: true)
        XCTAssertTrue(guide.muted)
        session.resume()
        try await Task.sleep(for: .milliseconds(180))
        XCTAssertGreaterThan(guide.tick, pauseTick)
        session.finish()
        XCTAssertEqual(session.stage, .home)
        XCTAssertNil(session.guide)
        XCTAssertTrue(session.replayFrames.isEmpty)
    }
}
