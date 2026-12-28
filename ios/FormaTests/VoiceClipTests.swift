import XCTest

@testable import Forma

final class VoiceClipTests: XCTestCase {
    private func feed(_ value: Float, samples: Int, to clip: inout VoiceClip) {
        [Float](repeating: value, count: samples).withUnsafeBufferPointer { clip.append($0) }
    }

    func testSilenceAndBriefNoiseStayOnDevice() throws {
        var clip = try XCTUnwrap(VoiceClip(sampleRate: 16000))
        // Two loud windows followed by silence repeated. No consecutive 120 ms.
        for _ in 0..<10 {
            feed(0.8, samples: 1280, to: &clip)
            feed(0, samples: 640, to: &clip)
        }
        feed(0.01, samples: 16000 * 8, to: &clip)
        XCTAssertTrue(clip.complete)
        XCTAssertNil(clip.wav())
    }

    func testWindowCrossingBuffersAndExactTrailingSilence() throws {
        var clip = try XCTUnwrap(VoiceClip(sampleRate: 16000))
        for _ in 0..<15 { feed(0.2, samples: 128, to: &clip) }
        feed(0, samples: 7679, to: &clip)
        XCTAssertFalse(clip.complete)
        feed(0, samples: 1, to: &clip)
        XCTAssertTrue(clip.complete)
        // A callback already queued while removing the tap cannot add to the reply.
        feed(0.5, samples: 500, to: &clip)
        let wav = try XCTUnwrap(clip.wav())
        XCTAssertEqual(wav.count, 44 + (1920 + 7680) * 2)
        XCTAssertEqual(wav.prefix(4), Data("RIFF".utf8))
        XCTAssertEqual(wav[8..<16], Data("WAVEfmt ".utf8))
        XCTAssertEqual(wav[20..<28], Data([1, 0, 1, 0, 0x80, 0x3e, 0, 0]))
        XCTAssertEqual(wav[32..<40], Data([2, 0, 16, 0]) + Data("data".utf8))
    }

    func testLongReplyKeepsThinkingPause() throws {
        var clip = try XCTUnwrap(VoiceClip(sampleRate: 16000))
        feed(0.2, samples: 16000, to: &clip)
        feed(0, samples: 10879, to: &clip)
        XCTAssertFalse(clip.complete)
        feed(0, samples: 1, to: &clip)
        XCTAssertTrue(clip.complete)
    }

    func testEightSecondLimitEvenWithContinuousSound() throws {
        XCTAssertNil(VoiceClip(sampleRate: 0))
        XCTAssertNil(VoiceClip(sampleRate: .nan))
        XCTAssertNil(VoiceClip(sampleRate: 192000))
        var clip = try XCTUnwrap(VoiceClip(sampleRate: 48000))
        feed(-2, samples: 48000 * 9, to: &clip)
        XCTAssertTrue(clip.complete)
        let wav = try XCTUnwrap(clip.wav())
        XCTAssertEqual(wav.count, 44 + 48000 * 8 * 2)
        XCTAssertEqual(wav.suffix(2), Data([1, 128]))
    }

    func testGatewayRequestsSignExactBytesAndSendNoCredentials() {
        let payload = Data("forma".utf8)
        for endpoint in [VoiceEndpoint.listen, .speak] {
            let request = endpoint.request(payload)
            XCTAssertEqual(request.url?.absoluteString, "https://forma.beyondmatter.ai/api/" + endpoint.rawValue)
            XCTAssertEqual(request.httpMethod, "POST")
            XCTAssertEqual(request.httpBody, payload)
            XCTAssertEqual(request.value(forHTTPHeaderField: "Origin"), "https://forma.beyondmatter.ai")
            XCTAssertEqual(request.value(forHTTPHeaderField: "X-Forma"), "1")
            XCTAssertEqual(
                request.value(forHTTPHeaderField: "Content-Type"),
                endpoint == .listen ? "audio/wav" : "application/json")
            XCTAssertEqual(
                request.value(forHTTPHeaderField: "x-amz-content-sha256"),
                "a2a78ada26ac2cbf1e86e768f348ef4c4d23697d6d44d652b81dba6c03cfed5a")
            XCTAssertNil(request.value(forHTTPHeaderField: "Authorization"))
            XCTAssertNil(request.value(forHTTPHeaderField: "Cookie"))
        }
    }

    @MainActor
    func testCancelledTurnCannotOpenMicrophone() async {
        let service = VoiceService()
        service.onListening = { _ in XCTFail("Listening was activated") }
        let turn = Task { @MainActor in
            withUnsafeCurrentTask { $0?.cancel() }
            return try await service.listen()
        }
        do {
            _ = try await turn.value
            XCTFail("Expected cancellation")
        } catch is CancellationError {
            // Cancelled before requesting record permission.
        } catch {
            XCTFail("Unexpected error: \(error)")
        }
    }
}
