# Forma AI on iPhone

[Watch the guided workout (57s)](https://forma.beyondmatter.ai/forma-guided-workout.mp4) · [Video in this repository](../public/forma-guided-workout.mp4) · [Build and test](#build-and-test)

This SwiftUI app focuses on one hands-free set at a time. It supports bodyweight squats, push-ups, standing curls, barbell Romanian deadlifts and barbell overhead presses. Sign-in, plan editing, the full library and synced history remain in the [web app](https://forma.beyondmatter.ai/). Only your settings persist on iPhone.

## Try it in the simulator

On a new checkout, [build the app in Xcode](#build-and-test) first. After that, double-click [Open Forma.command](Open%20Forma.command) in Finder. Tap **Start test workout** once. The guided push-up workout takes about 40 seconds, followed by a side-by-side replay. It runs offline with English and Telugu speech and English captions. You can mute or pause at any time.

1. Forma begins with an eight-rep target. It waits for a repeated body-line shift before giving a cue.
2. The athlete asks why in Telugu. The coach explains the observation while the app replays the second rep at half speed.
3. The athlete has only 20 seconds left. Forma keeps two completed reps, proposes one more, then rechecks the time budget when the athlete agrees.
4. The athlete asks if the next rep improved. Forma compares the same measurement, shows both motions and holds the measured frames. Tap any rep to inspect its timing and path score. **Run again** resets the whole example.

**What the demo measures.** The movement is simulated. Forma feeds illustrated landmarks through its on-device counter, timing and cue logic at 25 Hz. During the conversation the illustrated athlete holds still, so the engine can check that the view stays stable. The shorter goal uses the same [voice plan](../src/voicePlan.ts) as the web app. It reserves 15 seconds for the proposal and reply and budgets at least four seconds per remaining rep. Pausing the simulation also pauses its clock.

**How the voices work.** Sarvam Bulbul produced both stock voices. Saaras transcribed the synthetic athlete in code-mixed mode. Sarvam 105B and the existing [adjustment handler](../adjust.mjs) interpreted the 20-second request. These inputs were generated in advance and bundled with the demo. The app checks the relevant observation and confirmation before playing the corresponding result. It never requests a camera, microphone, account or server connection during the demo. No training history is written. To deliberately regenerate these assets with Sarvam, see [the voice script](../scripts/voice-ios-showcase.mjs). Normal builds and tests use the bundled files.

**Custom sets.** Tap **Edit set** and select one of five exercises to try a silent simulation of 1–30 reps in a selected coaching language. Choose **Guided workout** in the same sheet to return to the narrated example. **Done** applies the selection for this session. **Cancel** leaves it unchanged. The close button ends the set and shows completed reps, if any. Switching apps automatically pauses playback.

The launcher uses an existing simulator installation or the local simulator build at `ios/Generated/Simulator/Forma.app`.

## Live mode on a physical iPhone

1. Use **Edit set** to choose the exercise, rep target and coaching language. The interface is in English. Voice supports English and ten Indian languages. Turning voice off disables speaker cues and microphone use.
2. Stand the phone upright. Keep only yourself in view. Use the front camera and the angle shown on the exercise. Tap **Start hands-free workout**. On the first use, allow the camera and, if voice is on, the microphone. Wait for **Tracking** before moving. Return to the start position if the camera loses sight of you.
3. Hold a V sign for about a second to ask a question, or to pause when voice is off. Release between gestures. When **Listening** appears, ask “Why did you say that?”, “Was that better?” or “How many left?” Say “continue” or “stop” during a reply window. A thumbs up resumes counting. A thumbs down ends the set locally. The on-screen controls work if a gesture is missed.
4. At the target, or after ending early, select each rep in the review to see the available timing, path score, coaching and measured joint positions. Leaving the review clears these details. The path score measures the projected motion of one joint. It cannot establish whether a lift was safe.

## Data and implementation

- AVFoundation captures upright, unmirrored frames. The displayed preview and joint overlay are both mirrored. [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe/tree/v1.5.0) runs the same bundled Pose Landmarker Lite model as the web app. Its single-person setting cannot reliably distinguish bystanders. Apple Vision handles hand signals. Camera frames are never saved or uploaded by Forma.
- [The analysis bridge](engine/index.ts) runs the shared TypeScript movement code inside JavaScriptCore. The iPhone preview requires a steady start for at least 200 ms and three frames. The web preview retains 450 ms. Losing the view or pausing drops partial reps. A question can retain a comparison only across a continuously stable camera view and a fresh start position.
- Voice sends coaching text to Forma’s existing HTTPS speech endpoint for Sarvam Bulbul. A short reply containing sustained sound goes to the transcription endpoint for Saaras. Background noise can trigger transmission. Listening ends after a short pause or eight seconds. Audio buffers are in memory. Apple speech synthesis is the fallback for spoken cues. Stop and gesture handling stay local. No API keys are embedded.
- Switching apps cancels the voice turn and turns off the camera. The camera also turns off after 45 seconds without a rep or interaction. Google’s bundled MediaPipe privacy manifest lists unlinked diagnostic and performance data.

## Build and test

Use an Apple silicon Mac with Xcode 26 or later, Swift 6.2 or later, the iOS simulator and Node 22.18+. From the repository root, `npm ci` prepares the dependencies and model. The build expects `public/pose.task` and regenerates `ios/Generated/Engine.js` without reading the web server's environment file. Set `NODE_BINARY` in Xcode's build settings if Node isn't on the standard Homebrew or system path.

Open [Forma.xcodeproj](Forma.xcodeproj). Select the **Forma** scheme, choose an iPhone running iOS 17 or later, and run. For a physical device, select your own development team under Signing & Capabilities. Xcode resolves Google's pinned Swift package. The project does not include an account, certificate or provisioning profile.

Run **Product → Test** on the simulator. Run `npm test` for the shared TypeScript tests. The normal test run skips the private video check. To include recorded movements, use [scripts/test-ios-clips.sh](../scripts/test-ios-clips.sh) from the repository root with Forma installed in a booted iOS 26+ iPhone simulator and the original clips cached locally. The script verifies the clip hashes and removes its temporary copies after testing. See [pose-benchmark.swift](../scripts/pose-benchmark.swift) for the separate macOS comparison. The video files stay outside the repository.

## Recorded movement check

An offline replay on the iOS 27.3 simulator exercised the native detector and Swift bridge on 31 annotated clips. After the [first-rep update](../docs/benchmark.md#first-rep-update), it matched **79 of 96** annotated returns, missed 17 and counted zero extras. It scored 70. Squats matched 44 of 46 and push-ups matched 35 of 50. First returns improved from 14 of 28 to 20 of 28. All three controls stayed at zero. Three push-up clips never reached a usable start. The previous version matched 70 of 96 and scored 68. The simulator used prerecorded camera frames. No live microphone or iPhone camera was involved.

### Earlier macOS comparison

The development run used the native macOS MediaPipe 1.5.0 runtime, the same model, [detector](Forma/PoseDetector.swift) and JavaScriptCore bundle as the app. It sampled 4,838 frames from 31 clips at 15 Hz. Each return could match one annotation within 600 ms.

| Movement | Clips | Matched | Missed | Extra | Scored |
| --- | ---: | ---: | ---: | ---: | ---: |
| Squat | 14 | 36 of 46 | 10 | 0 | 36 |
| Push-up, including three negative controls | 17 | 33 of 50 | 17 | 0 | 31 |
| Total | 31 | 69 of 96 | 27 | 0 | 67 |

Fifteen missed reps were the first rep in a clip. These clips informed the setup timing, so the results describe development data. Live iPhone accuracy, voice recognition and recorded-video performance on the remaining three movements still require validation.
