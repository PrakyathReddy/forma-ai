# Movement benchmark

## First-rep update

On 28 December 2026 we replayed all 43 development recordings in Chrome at 15 fps. Clip hashes, labels, sampling rate and the ±0.60 second matching tolerance stayed fixed.

| Measure | Previous calibrated run | Updated |
| --- | ---: | ---: |
| Matched returns | 117/150 | 126/150 |
| First returns | 24/39 | 31/39 |
| Later returns | 93/111 | 95/111 |
| Squats | 37/46 | 44/46 |
| Push-ups | 36/50 | 38/50 |
| Extra detections | 0 | 0 |
| Zero-count controls | 4/4 | 4/4 |
| Median absolute timing error on matches | 70 ms | 70 ms |
| 90th percentile absolute error on matches | 200 ms | 170 ms |

On angled squats, the leg with the highest visibility score can lose its projected thigh length as the knee covers the hip. The [counter](../src/motion.ts) follows a second leg independently from a shared neutral pose. It can use that complete cycle when both hips descend and the original leg loses projection. Switching legs invalidates the form comparison. A fast push-up return needs a visible straightening, a sustained near-top angle and a wrist below the shoulder. Counts and form scores have separate evidence requirements.

The [browser camera](../src/startPosition.ts) can reuse a confirmed, recent neutral pose when counting starts. A changed view, missing joint, ongoing movement or stale preview discards it. This handoff and gesture handling are tested separately from fixed-rate counting.

Run `npm run test:calibration` to score the [updated observations](../tests/fixtures/first-rep.json) offline. See [nine additional recordings](holdout.md) for the separate comparison, the hand-release failure and its follow-up check. The [iPhone simulator](../ios/README.md#recorded-movement-check) uses an overlapping subset. None of these results estimates live accuracy for a new user.

## Original run · 27 December 2026

Forma matched **117 of 150 labeled reps** in 39 exercise clips. It missed 33 returns and made one detection outside the timing window. Four additional clips tested movements that should count as zero. All four stayed at zero after a push-up fix.

| Exercise | Clips | Labeled | Detected | Matched | Missed | Extra | All events matched |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Squats | 14 | 46 | 37 | 37 | 9 | 0 | 6/14 |
| Push-ups | 14 | 50 | 37 | 36 | 14 | 1 | 7/14 |
| Jumping jacks | 3 | 17 | 16 | 16 | 1 | 0 | 2/3 |
| High knees | 1 | 9 | 0 | 0 | 9 | 0 | 0/1 |
| Reverse lunges | 6 | 23 | 23 | 23 | 0 | 0 | 6/6 |
| Arm raises | 1 | 5 | 5 | 5 | 0 | 0 | 1/1 |
| **Exercise clips** | **39** | **150** | **118** | **117** | **33** | **1** | **22/39** |
| Planks and one-arm raises | 4 | 0 | 0 | 0 | 0 | 0 | 4/4 |

The [scorer](../tests/score-movement.mjs) pairs a detection with at most one labeled return within ±0.60 seconds in the same clip, in time order. On this set, recall was 117/150 (78%) and precision was 117/118 (99.2%). Counts agreed in 23 of 39 exercise clips. Timing agreed for every rep in 22. For example, the hand-release push-up in `pu11` registered at 1.47 s. The visual label was 2.54 s. The count was one in both cases, but the early detection and missed return both matter.

## Camera calibration

The table above preserves the original detector run. We subsequently used the same recordings to tune the camera check. Requiring a long, stationary hold during a workout lost fast jumping jacks. The hands-free start now waits for 450 ms of stable positioning. After an explicit start, the counter can recognize a shorter neutral interval across fresh frames. The [calibration tests](../tests/calibration.test.mjs) cover motion during setup, camera rotation, dropped frames, stance changes and fast take-offs.

Replaying the 43 recordings with the [active counter](../src/calibration.ts) produced **117 matched returns, 33 misses and zero extra detections**. All 117 matched timestamps stayed the same. Only the early hand-release detection in `pu11` disappeared. It still missed the actual return. All four controls stayed at zero. The tight push-up crop and the side-on high knees never reached a usable starting position.

The [previous calibrated detections](../tests/fixtures/calibrated.json) remain available for comparison. Compare them to the original run with `npm run test:benchmark`. Both use the same excerpt hashes, sample rate and labels. The 788 unavailable samples in calibrated mode include frames waiting for a valid starting position as well as lost tracking. The original detector's 212 unavailable samples only measure tracking loss.

The current run recovered seven frames in `sq05` with a standing torso reference. The five arm raises in `w184` also have movement samples. Comparing the two runs showed no changes in rep count or detection timestamps on any clip.

To run the calibrated counter on the source clips again, start the development server and run `npm run --silent test:calibration -- /path/to/clips > calibrated.json`.

This is an in-sample regression check. The footage cannot respond to spoken instructions. To measure the benefit of calibration, test whether new participants can correct the camera position, start without touching the screen and retain their first full rep.

## First reps and return timing

The calibrated replay captured the first labeled return in **24 of 39** positive clips and 93 of 111 later returns. The largest first-rep gaps were squats (6/14 captured) and push-ups (8/14). Two entire clips stayed unavailable, accounting for 14 missed reps. Some clips start mid-motion or at an edit. A recorded clip cannot follow a framing instruction, so these results cannot tell us how often someone will miss the first rep after live setup.

For the 117 matched returns, median absolute timing error was 70 ms. The 90th percentile was 200 ms. These are differences from the labeled return times within the matching window, at 15 samples per second. They do not measure speech delay, angle accuracy or errors at individual phase boundaries.

The updated command now reports the latest run. The first-rep denominator excludes zero-rep controls. Timing excludes misses and extras. A movement with no matches has no timing estimate. Report match counts alongside timing to avoid rewarding a counter that only detects easy reps.

## Coaching coverage

On 28 December we replayed the squat and push-up subset with the [five new checks](movement-engine.md#five-live-coaching-checks). This reuses 28 positive recordings and three push-up controls from the original 43. The labels include several squat variations run through the bodyweight counter. The clips have no reference joint angles or judgments of technique.

| Recording family | Labeled returns | Matched counts | Path scores | Additional measurements |
| --- | ---: | ---: | ---: | ---: |
| Squat | 46 | 37 | 37 | 18 torso tilt |
| Push-up | 50 | 36 | 33 | 20 body line |
| Total | 96 | 73 | 70 | 38 |

There were no extra counts. The three controls stayed at zero. Two successive comparisons on one push-up clip met the repeated-difference rule. No comparison met the improvement rule. Those are offline trigger counts. They say nothing about whether a cue was appropriate, audible or helpful.

An initial filter rejected every push-up measurement because it required stable projected arm lengths during elbow movement. The revised check uses the shoulder–hip–ankle chain and a foot position reference for body-line stability. It still rejects low visibility, zoom, camera shifts and severe foreshortening. We used the same recordings to diagnose and check the change. Measurement availability on this sample cannot establish accuracy on unseen people.

Run `node tests/recorded-movement.mjs --coaching /path/to/clips` against the local development server. The coverage rows separate counts, scores, additional measurements and repeated or improved readings. The [synthetic tests](../tests/biomechanics.test.mjs) exercise all five profiles, including both sides, interrupted movements, camera motion and improvement. We lack labeled recordings for curls, Romanian deadlifts and overhead presses.

### Replay and evidence checks

A second pass over these same 31 recordings with the replay changes matched the same 73 of 96 returns with zero extras. Of 70 scored reps, 38 had an additional measurement and 26 had an unambiguous sustained interval with visible landmarks available for a replay highlight (6 squat, 20 push-up). A comparable previous rep with a recorded sample near the matched turn was available in 34 cases (21 squat, 13 push-up). The three control clips remained at zero. These results describe which measurements could be displayed. The videos contain no ground-truth joint angles. They provide no evidence of improved angle accuracy. Reproduce with the coaching command above and inspect `evidenceWindows` and `phasePairs` in the output.

The cue review also checks that each selected frame belongs to the correct replay. Both repeated body-line changes in `pu01` had supporting frames. One had an eligible frame on the following rep. None of these recordings satisfied the improvement rule. The [synthetic tests](../tests/cue-evidence.test.mjs) cover the improvement case and the [browser tests](../tests/trainer-browser.mjs) cover a voice interruption. The coaching command reports `cueFrames` and `nextFrames` alongside the existing totals.

## Live-speed replay

### First-rep and gesture checks

On the kettlebell squat clip (`sq02`), a grip near the shoulder resembled a thumbs down. An early run matched 3/6. Forma now checks the apparent hand position against both wrists when the body model can locate them confidently. It briefly holds a completed rep during a tentative gesture and releases it after two clear hand checks. A sustained stop cancels the pending count. [Browser tests](../tests/calibration.mjs) cover both cases with simulated camera input.

In the local production build, three consecutive replays of `sq02` each matched 6/6. The first squat counted without a form score on each pass. Other results were `sq03` 4/4, `sq07` 4/4, `pu01` 5/5 and `pu09` 0/3. The one-hand plank control `c2` stayed at zero. There were no extra counts. The fast `pu09` clip starts moving before the setup check can confirm a steady start. All three returns matched at fixed rate with the active counter. Wait for readiness before the first rep in a live session.

To repeat the same sequence against a local production server, run `node tests/live-camera-replay.mjs /path/to/clips sq02 sq02 sq02 sq03 sq07 pu01 pu09 c2`. Do not add repeat runs to the fixed-rate benchmark.

### Method and earlier observations

Run `node tests/live-camera-replay.mjs /path/to/clips` with the local production build running. Append clip IDs to specify a sequence, for example `sq01 sq01 sq01 pu01 pu03 c2`. Only labeled recordings that match the manifest hashes are accepted. The [test](../tests/live-camera-replay.mjs) uses Chrome and a fresh guest session for each clip. It feeds the real pose and hand models a canvas stream at playback speed, waits for the on-device models to load before playing the clip, and blocks API and external network requests. Voice guidance is off.

The output records the source playhead at the first ready view, times when counts appear on screen, unscored reps and interruptions. Source frame gaps describe delivery into the simulated camera. They do not measure pose inference speed. The default clips exercise an oblique squat, push-ups, a tight crop and a one-hand plank. An incomplete or unavailable view can remain unscored. Repeat runs to expose variability in the live path. Do not pool these repeats with the 43 recordings.

The first runs exposed fleeting hand detections during squats. A candidate gesture previously cleared the in-progress motion even before a command was confirmed. The body tracker now continues through a tentative gesture. Thumbs up has no effect during an active set.

In a local Chrome check after the gesture change, three consecutive live-speed runs of the same `sq01` recording matched 5/5, 4/5 and 4/5. Both misses coincided with the camera requesting a side view. The offline replay matched 5/5. At live speed, `pu01` matched 5/5, `pu03` never reached ready and missed all five, and `c2` stayed at zero. There were no extra counts in these runs. These examples reuse existing footage on one computer. They cannot measure real phone performance or validate the accuracy of a joint angle.

In the 28 December rerun, a tucked thumb on an extended arm could resemble a stop. The [gesture check](../src/gestureControl.ts) now confirms that the thumb points down past the curled fingers. The three final `sq01` replays each matched 4/5, with no false stop. The leg became hard to track near 15.1 seconds on each pass and the counter discarded the final cycle. `pu01` matched 5/5, `pu03` remained unavailable at 0/5 and `c2` stayed at zero. There were no extra counts. This remains a limitation in an angled or tightly cropped view.

The replay blocks external requests. A run exposed an attempted MediaPipe diagnostics request to an external logging service. The local page now restricts outbound connections in line with the hosted configuration. All six final runs completed without any requests reaching the external network.

## Where Forma struggled

- A tight push-up crop (`pu03`) hid much of the body and all five reps went uncounted. A fast, traveling side view of high knees (`k1`) cropped the feet and missed all nine. This was the only high-knee clip. A front-facing march still needs separate testing.
- A plank with a hand lift (`c2`) initially registered one push-up. The [tracker](../src/motion.ts) now checks for a clearly visible straight supporting arm before accepting the bend. All 14 positive push-up clips retained their original detection times. This clip informed the fix and is now a regression test.
- The [five-source pilot](validation.md#five-source-pilot) overlaps with five recordings marked `pilot`. The collection includes different views, loads, speeds, crops, people and lighting, with some repeat performers. Its emphasis on squats and push-ups and its small samples for other movements limit generalization.

## How the test works

1. The [manifest](../tests/fixtures/movement.json) records the source page, credits, exercise, excerpt boundaries, preparation method, file hash and labels. AI agents inspected sampled video frames. A second review of the 39 exercise clips used frames without seeing the earlier labels or detection times. Review excluded partial cycles and unrelated movements such as the lunge after two squats in `sq09`. Labels are visual estimates without independent human validation.
2. Times are seconds from the start of each excerpt. A label marks the return after a completed movement, such as standing after a squat or reaching the top of a press. Each high-knee step counts individually. The four controls cover three planks and a single-arm raise in a two-arm exercise.
3. The [replay](../tests/recorded-movement.mjs) seeks through silent videos at 15 samples per source second in Chrome 159.0.8154.113. It runs MediaPipe Tasks Vision 1.5.0 with Pose Landmarker Lite and the app's counter, starting fresh for each clip. Tracking was unavailable on 212 of 6,610 frames. A second run reproduced all detection times. The [recorded observations](../tests/fixtures/observations.json) contain timings and counts without video or joint coordinates.
4. This measures rep detection under controlled sampling. Live phone performance, joint-angle accuracy, exercise safety and the effect of coaching on people require separate evaluation. The [hands-free browser tests](../tests/handsFree.mjs) use simulated landmarks and audio to check that a recovering rep cancels a delayed or playing question and keeps the microphone closed.

## Reproduce the scores

After [installation](../README.md#run-locally), run `npm run test:benchmark` to rescore the saved detections offline. This mode requires neither video nor a Sarvam key.

To rerun the detector, use Chrome and start `npm run dev`. In a second terminal, point the runner at a directory of local excerpts. It checks the file hashes and prints the report as JSON. It only connects to the local development server and blocks API requests.

```sh
npm run --silent test:benchmark -- /path/to/clips > replay.json
npm run --silent test:benchmark -- /path/to/clips /path/to/manifest.json > custom.json
```

Videos stay local. Consult each source's terms before preparing excerpts. Use the manifest's `file` name and time interval from `start` up to `end` in seconds. The FFmpeg commands below use `DURATION=end-start`. Source renditions, codecs and platforms can change results. For a different encoding, use a separate manifest with the new hash and report it as a separate run.

```sh
# squat25
ffmpeg -i "$SOURCE" -ss "$START" -t "$DURATION" -map 0:v:0 -an -vf "fps=25,scale='min(720,iw)':-2" -c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p -threads 2 -movflags +faststart -map_metadata -1 "$FILE"

# push25
ffmpeg -ss "$START" -i "$SOURCE" -t "$DURATION" -map 0:v:0 -an -vf "scale=min(720\,iw):-2,fps=25,setsar=1" -c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p -movflags +faststart "$FILE"

# double30
ffmpeg -i "$SOURCE" -an -t 60 -vf "scale=720:-2,fps=30" -c:v libx264 -preset veryfast -threads 2 -crf 17 intermediate.mp4
ffmpeg -ss "$START" -i intermediate.mp4 -t "$DURATION" -an -c:v libx264 -threads 2 -preset veryfast -crf 17 "$FILE"
```

The [source credits](../tests/fixtures/movement.json) include DVIDS, CDC, Mixkit, Wikimedia Commons and wger. See the [DVIDS usage policy](https://www.dvidshub.net/about/copyright).

The appearance of U.S. Department of War (DoW) visual information does not imply or constitute DoW endorsement.
