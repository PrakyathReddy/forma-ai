// Offline pose benchmark. Run from the project root on macOS 26+ after
// resolving the app's Swift package on Apple silicon. Set DD to the path
// to the project’s DerivedData folder. These commands use zsh or bash.
//
// node scripts/build-ios-engine.mjs
// flags=()
// for dir in "$DD"/SourcePackages/artifacts/mediapipe/MediaPipeTasks*/*.xcframework/macos-arm64; do
//     flags+=(-F "$dir" -Xlinker -rpath -Xlinker "$dir")
// done
// xcrun swiftc -O "${flags[@]}" ios/Forma/PoseDetector.swift ios/FormaTests/MovementReplay.swift scripts/pose-benchmark.swift -o "$TMPDIR/forma-pose"
// "$TMPDIR/forma-pose" "$HOME/Library/Caches/forma-ai/movement-2026-12-27"
//
// For iOS 26+ on a booted iPhone simulator, run scripts/test-ios-clips.sh.
// Reuses the app's detector and landmarks. No frame exports or network calls.
// These clips are used for development. The results describe recorded footage,
// not the accuracy of a live iPhone camera on unseen users.

import Foundation
import JavaScriptCore

@main
@MainActor
private enum Replay {
    enum Failure: Error { case invalidArguments, engine }

    static func main() async throws {
        guard CommandLine.arguments.count == 2 else { throw Failure.invalidArguments }
        let folder = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
        let source = try String(contentsOfFile: "ios/Generated/Engine.js", encoding: .utf8)
        guard let context = JSContext(), let engine = context.evaluateScript(source + "\n;FormaEngine"),
              context.exception == nil, engine.isObject else { throw Failure.engine }
        _ = try await MovementReplay.run(
            folder: folder, model: URL(fileURLWithPath: "public/pose.task").path,
            manifest: URL(fileURLWithPath: "tests/fixtures/movement.json"),
            reset: { move in
                _ = engine.invokeMethod("reset", withArguments: [move == "squat" ? 0 : 1, "en-IN"])
                guard context.exception == nil else { throw Failure.engine }
            },
            measure: { joints, ms, width, height in
                let points = joints.map { ["x": $0.x, "y": $0.y, "visibility": $0.visibility] }
                guard let r = engine.invokeMethod("frame", withArguments: [points, ms, width, height]),
                    context.exception == nil, r.isObject else { throw Failure.engine }
                let rep = r.forProperty("rep")
                let counted = rep?.isObject == true
                return ReplaySample(
                    ready: r.forProperty("ready")?.toBool() == true,
                    counted: counted, scored: counted && rep?.forProperty("score")?.isNumber == true
                )
            })
    }
}
