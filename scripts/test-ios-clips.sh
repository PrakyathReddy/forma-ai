#!/bin/bash
# Run from the project root with Forma installed on a booted iOS 26+ simulator.
#   scripts/test-ios-clips.sh [simulator-UDID] [private-clip-directory]
# Set DD to reuse a custom DerivedData folder containing the resolved packages.
# This uses the existing local development clips. No downloads or app resources.
set -euo pipefail
cd "$(dirname "$0")/.."
source_dir=${2:-"$HOME/Library/Caches/forma-ai/movement-2026-12-27"}
if [[ ! -d "$source_dir" ]]; then
    echo "SKIP  The private movement clips are unavailable."
    exit 0
fi

# Resolve the destination only among currently booted iPhone simulators.
udid=$(xcrun simctl list devices booted -j | node --input-type=module -e '
    import { readFileSync } from "node:fs";
    const { devices } = JSON.parse(readFileSync(0, "utf8"));
    const matches = Object.entries(devices)
        .filter(([runtime]) => Number(runtime.match(/\.iOS-(\d+)/)?.[1]) >= 26)
        .flatMap(([, list]) => list)
        .filter(d => d.state === "Booted" && d.deviceTypeIdentifier.includes(".iPhone-"))
        .filter(d => !process.argv[1] || d.udid === process.argv[1]);
    if (matches.length !== 1) {
        console.error("Boot an iOS 26+ iPhone simulator. Pass its UDID if several are running.");
        process.exit(1);
    }
    console.log(matches[0].udid);
' "${1:-}")
# Reinstalling the test host can relocate its Application Support container.
# Resolve the current path again after xcodebuild and during cleanup.
simulator_stage() {
    local root
    root=$(xcrun simctl get_app_container "$udid" ai.beyondmatter.forma data)
    printf '%s/Library/Caches/FormaOfflineClips' "${root:?}"
}
stage=$(simulator_stage)
# Fail if another replay owns this location. Only remove our newly created files.
mkdir -m 700 "$stage"
marker=".replay-$(uuidgen)"
touch "$stage/$marker"
cleanup() {
    if [[ ! -f "$stage/$marker" ]]; then stage=$(simulator_stage); fi
    if [[ -f "$stage/$marker" ]]; then
        rm -f "$stage"/*.mp4 "$stage/manifest.json" "$stage/completed" "$stage/$marker"
        rmdir "$stage"
    fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP
node --input-type=module - "$source_dir" "$stage" <<'JS'
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const [source, stage] = process.argv.slice(2);
const clips = JSON.parse(readFileSync("tests/fixtures/movement.json", "utf8"))
    .filter(({ move }) => move === "squat" || move === "pushup");
for (const { file, sha256 } of clips) {
    if (!/^[a-zA-Z0-9_-]+\.mp4$/.test(file)) throw new Error("Unexpected clip filename");
    const path = join(source, file);
    if (!existsSync(path)) {
        console.log("SKIP  Missing local clip", file);
        process.exit(0);
    }
    const data = readFileSync(path);
    if (createHash("sha256").update(data).digest("hex") !== sha256)
        throw new Error("Unexpected content in " + file);
    writeFileSync(join(stage, file), data, { flag: "wx", mode: 0o600 });
}
writeFileSync(join(stage, "manifest.json"), JSON.stringify(clips), { flag: "wx" });
JS
[[ -f "$stage/manifest.json" ]] || exit 0
options=()
if [[ -n "${DD:-}" ]]; then options+=(-derivedDataPath "$DD"); fi
xcodebuild -project ios/Forma.xcodeproj -scheme Forma \
    -destination "platform=iOS Simulator,id=$udid" -parallel-testing-enabled NO \
    -disableAutomaticPackageResolution -skipPackageUpdates \
    ${options[@]+"${options[@]}"} test -only-testing:FormaTests/SimulatorReplayTests
stage=$(simulator_stage)
if [[ ! -f "$stage/$marker" || ! -f "$stage/completed" ]]; then
    echo "Replay did not complete. Check the selected simulator and test logs." >&2
    exit 1
fi
