# Movement benchmark · 27 December 2026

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

Run `npm run test:calibration` to rescore the [saved calibrated detections](../tests/fixtures/calibrated.json) offline. Compare them to the original run with `npm run test:benchmark`. Both use the same excerpt hashes, sample rate and labels. The 795 unavailable samples in calibrated mode include frames waiting for a valid starting position as well as lost tracking. The original detector's 212 unavailable samples only measure tracking loss.

To run the calibrated counter on the source clips again, start the development server and run `npm run --silent test:calibration -- /path/to/clips > calibrated.json`.

This is an in-sample regression check. The footage cannot respond to spoken instructions. To measure the benefit of calibration, test whether new participants can correct the camera position, start without touching the screen and retain their first full rep.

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
