import UIKit
import Vision
import XCTest

@testable import Forma

final class CameraTests: XCTestCase {
    private let size = CGSize(width: 720, height: 1280)
    private let hand: [VNHumanHandPoseObservation.JointName: CGPoint] = [
        .wrist: CGPoint(x: 200, y: 250), .middleMCP: CGPoint(x: 300, y: 250),
        .indexPIP: CGPoint(x: 330, y: 210), .indexTip: CGPoint(x: 272, y: 213),
        .middlePIP: CGPoint(x: 330, y: 240), .middleTip: CGPoint(x: 274, y: 245),
        .ringPIP: CGPoint(x: 330, y: 270), .ringTip: CGPoint(x: 273, y: 275),
        .littlePIP: CGPoint(x: 315, y: 300), .littleTip: CGPoint(x: 278, y: 299),
        .thumbMP: CGPoint(x: 241, y: 250), .thumbTip: CGPoint(x: 241, y: 130),
    ]

    func testAbsentPartialAndMultiplePosesCannotCount() {
        let joints = Array(repeating: JointPoint(x: 0.2, y: 0.3, visibility: 0.92), count: 33)
        for poses in [[], [[JointPoint.missing]], [joints, joints]] {
            let empty = PoseDetector.singlePerson(poses)
            XCTAssertEqual(empty.count, 33)
            XCTAssertTrue(empty.allSatisfy { $0.visibility == 0 })
        }
        var cropped = joints
        cropped[11] = JointPoint(x: 1.1, y: 0.2, visibility: 1)
        let valid = PoseDetector.singlePerson([cropped])
        XCTAssertEqual(valid[11].visibility, 0)
        XCTAssertEqual(valid[12].visibility, 0.92)
    }

    func testNativeModelLoadsAndRejectsEmptyImage() throws {
        let path = try XCTUnwrap(Bundle.main.path(forResource: "pose", ofType: "task"))
        let model = try PoseDetector(modelPath: path)
        var buffer: CVPixelBuffer?
        XCTAssertEqual(
            CVPixelBufferCreate(nil, 640, 480, kCVPixelFormatType_32BGRA, nil, &buffer), kCVReturnSuccess)
        let image = try XCTUnwrap(buffer)
        CVPixelBufferLockBaseAddress(image, [])
        memset(try XCTUnwrap(CVPixelBufferGetBaseAddress(image)), 0, CVPixelBufferGetDataSize(image))
        CVPixelBufferUnlockBaseAddress(image, [])
        let result = try model.detect(image, ms: 200)
        XCTAssertEqual(result.count, 33)
        XCTAssertTrue(result.allSatisfy { $0.visibility == 0 })
    }

    func testNativeDetectorOnBundledStudioPhoto() throws {
        let model = try PoseDetector(modelPath: XCTUnwrap(Bundle.main.path(forResource: "pose", ofType: "task")))
        let url = try XCTUnwrap(Bundle.main.url(forResource: "strength", withExtension: "jpg"))
        let image = try XCTUnwrap(CIImage(contentsOf: url))
        var buffer: CVPixelBuffer?
        XCTAssertEqual(
            CVPixelBufferCreate(
                nil, Int(image.extent.width), Int(image.extent.height),
                kCVPixelFormatType_32BGRA, nil, &buffer), kCVReturnSuccess)
        let pixels = try XCTUnwrap(buffer)
        CIContext().render(image, to: pixels)
        let points = try model.detect(pixels, ms: 100)
        XCTAssertEqual(points.count, 33)
        XCTAssertTrue(points[11].visibility > 0.7 || points[12].visibility > 0.7)
        XCTAssertGreaterThan(points[0].x, 0.5)
        XCTAssertLessThan(points[0].y, 0.5)
    }

    func testThumbMustExtendPastCurledFingers() {
        var points = hand
        XCTAssertEqual(HandSignal.classify(points, size: size)?.action, "resume")
        points[.thumbTip] = CGPoint(x: 250, y: 310)
        XCTAssertNil(HandSignal.classify(points, size: size))
        points[.thumbTip] = CGPoint(x: 250, y: 370)
        XCTAssertEqual(HandSignal.classify(points, size: size)?.action, "finish")
        points[.ringTip] = nil
        XCTAssertNil(HandSignal.classify(points, size: size))
    }

    func testCheckInNeedsTwoSeparatedUprightFingers() {
        var points = hand.mapValues { CGPoint(x: $0.y, y: 600 - $0.x) }
        points[.indexTip] = CGPoint(x: 180, y: 195)
        points[.middleTip] = CGPoint(x: 260, y: 190)
        XCTAssertEqual(HandSignal.classify(points, size: size)?.action, "checkIn")
        points[.indexTip] = CGPoint(x: 240, y: 195)
        XCTAssertNil(HandSignal.classify(points, size: size))
    }

    func testRequiresOneSteadyHandAndRelease() {
        let up = HandSignal(action: "resume", wrist: .zero, palm: 60)
        let other = HandSignal(action: "resume", wrist: CGPoint(x: 300, y: 0), palm: 60)
        var hold = GestureHold()
        for t in stride(from: 0.0, through: 700, by: 100) { XCTAssertNil(hold.update([up], ms: t)) }
        XCTAssertNil(hold.update([other], ms: 900))
        XCTAssertNil(hold.update([other], ms: 1500))
        XCTAssertNil(hold.update([other], ms: 1800))
        XCTAssertNil(hold.update([other], ms: 2100))
        XCTAssertEqual(hold.update([other], ms: 2400), "resume")
        hold.interrupt()
        for t in stride(from: 2500.0, through: 3900, by: 100) { XCTAssertNil(hold.update([other], ms: t)) }
        XCTAssertNil(hold.update([], ms: 4000))
        XCTAssertNil(hold.update([], ms: 4300))
        for t in stride(from: 4400.0, through: 5200, by: 100) { XCTAssertNil(hold.update([up], ms: t)) }
        XCTAssertEqual(hold.update([up], ms: 5300), "resume")
    }

    func testFinishOverridesPreviousCommandAndDoesNotRepeat() {
        let resume = HandSignal(action: "resume", wrist: .zero, palm: 50)
        let finish = HandSignal(action: "finish", wrist: .zero, palm: 50)
        var hold = GestureHold()
        var commands: [String] = []
        for i in 0...30 {
            let signals = i < 10 ? [resume] : [resume, finish]
            if let action = hold.update(signals, ms: Double(i * 100)) { commands.append(action) }
        }
        XCTAssertEqual(commands, ["resume", "finish"])
    }
}
