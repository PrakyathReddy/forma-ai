# What Forma can measure

[Browse camera exercises locally](http://localhost:5180/?view=camera) · [Try a Romanian deadlift](http://localhost:5180/?view=camera&exercise=barbell-romanian-deadlift) · [View the exercise profiles](../src/movementProfiles.ts)

Choose the exercise before starting. Forma uses that selection to interpret motion. The camera cannot distinguish a barbell from a band, check the grip, measure the load or verify the exact variation. Exercise names identify the plan, demonstration and history. Variations share the tracking logic for their movement family.

The first 50 strength exercises cover eight families with measurable motion from a single view. They include six existing exercises and 44 **beta** variations. Jumping jacks, high knees and reverse lunges retain counting only. The separate hand test stays out of workout history. The remaining 628 library exercises are available to study.

| Family | Profiles | Camera | Angle tracked | Additional observation |
| --- | ---: | --- | --- | --- |
| Squat | 11 | Side | Knee | Hip excursion |
| Push-up | 4 | Slightly forward of side | Elbow | Change in shoulder–hip–ankle angle |
| Standing curl | 10 | Side | Elbow | Upper-arm swing relative to torso |
| Bent-over row | 5 | Side | Elbow | Torso tilt change |
| Seated pulldown | 5 | Side, slightly behind | Elbow | Torso tilt change |
| Lateral raise | 2 | Front | Shoulder | Peak left/right angle gap |
| Hip hinge | 8 | Side | Hip | Knee excursion |
| Overhead press | 5 | Front | Elbow | Peak left/right angle gap |

## Get a usable measurement

1. Keep the phone still. Follow the setup cue and hold the ready position. For a hinge, include the shoulder through the ankle. For a press, leave room above both hands.
2. Move through the exercise and return to the start. The [tracker](../src/tracker.ts) checks transitions and posture. The [camera check](../src/calibration.ts) requires a fresh start after a lost view. A partial rep cannot continue on the opposite limb.
3. If a near thigh disappears behind the knee in a weighted squat, the rep is discarded. At the next start, the tracker can favor the other leg if clearly visible. The standing torso length helps distinguish leaning into a squat from rotating toward the lens.
4. Pause to compare recent reps. The graph, angle overlay, phase times and replay use the same joint definitions. A rep can count without enough evidence for a score. A dash means the observation was unavailable.

Angles and secondary observations are projections in the camera image. Movement toward the lens can shorten a segment even when the pose model reports high confidence. Measured holds are visible pauses. A phone cannot establish muscle tension, force, injury risk, or an ideal posture. Neither score establishes safe technique.

## See what triggered a measurement

[Try two illustrated push-ups](https://forma.beyondmatter.ai/?demo=replay) and select **Push-ups**. **Match phases** puts both reps at the same relative point within each lowering, hold and lifting phase. **Elapsed time** shows the pacing difference. Each label keeps its original sample time. The dashed line represents the other rep. The [alignment code](../src/replayAlignment.ts) selects actual frames within 90 ms of the target, skips unavailable holds, and never invents a joint or angle. It runs after the usual same-view and consecutive-rep checks. Phase matching helps inspect the path when the two reps differ in speed. It cannot establish ideal technique.

On a camera rep, the amber interval marks a sustained observation supported for at least 125 ms across at least three full-rate frames. Choose **Show** to jump to a retained frame near its middle. The amber segments identify the body line or joint used in that calculation. The number on the graph remains the primary joint angle. The amber value describes the sustained observation, which may be smaller than the threshold for a spoken cue. Ambiguous direction, missing segments or a missing interval suppress the highlight.

During a spoken check-in, “Show me that rep” asks for the latest eligible camera rep in the current set. A live agent hands the request back to Forma. The browser plays it once and returns to the measured moment, or the turn when no highlight is available. Reduced motion opens a still frame. The workout stays paused. No camera frame or joint positions go to the voice service. A lost view, manual count, missing measurement or exercise change can make a replay unavailable. Detailed report rows show the observed angles, time source, height-based estimates and score inputs.

### Ask why and check the next rep

When a repeated movement triggers a cue, [Forma links the explanation](../src/cueEvidence.ts) to the rep that confirmed it. Ask “Why did you say that?” to see the measured interval. Ask “Was that better?” after the next rep to compare both frames at the same phase. A 0° result can still have a corresponding frame even though there was no second peak. The values describe the sustained changes across the two reps. A single pictured frame can differ from that value. If a hold or landmark has no match, the panel leaves out the affected frame. Selecting a rep in the review opens its own comparison. Inspecting the next frame keeps the original pair selected.

A timing cue describes the relevant phase. A return cue compares the start and finish. For extra motion and drift, the replay shows the entire path because no single frame establishes the difference. Questions and follow-ups use the selected coaching language. The [local vocabulary](../src/evidenceVoice.ts) covers all eleven languages, including common Telugu-English and Hindi-English questions. Recognition still depends on the transcription.

A conversation pauses the counter and resets partial reps and the three-rep reference. For the five measured lifts, a [separate camera check](../src/checkInView.ts) can preserve the cue for one follow-up. It checks the torso, the planted ankle where needed, and both shoulders and hips for the press. It allows a hand to move for a gesture. A missing anchor, changed view, frame gap of 250 ms or more, or over 60 seconds since the rep breaks the link. Resume requires a fresh neutral position. The next full rep must still pass the same side, exercise, set, framing and range checks. A missed check produces no progress verdict.

The [camera-free preview](https://forma.beyondmatter.ai/?demo=cue) uses [illustrated push-ups](../src/repExample.ts) through the actual counting and measurement pipeline. The [browser tests](../tests/trainer-browser.mjs) include a follow-up with a stable view and one with an interruption during the conversation. They substitute pose landmarks and speech responses. Real recordings and their limits are documented in the [benchmark](benchmark.md#replay-and-evidence-checks).

## Read the two scores

**Path score** measures control along a single observed path. Forma doubles the smaller angular change out or back, divides by the total angular path plus applicable drift and multiplies by 100. It filters small reversals under 3°. Curl swing and torso movement in rows and pulldowns contribute to drift. The other secondary observations are descriptive. See [path measurement](../src/formMetrics.ts) and [observations](../src/observations.ts).

**Rep match** compares a later rep with a personal reference in this set. The three equal parts are the current path score, range similarity and tempo similarity. Similarity is the smaller value divided by the larger, scaled to 100. Tempo averages the lift and return similarities separately. An intentional pause is timed separately. The observed arc can extend beyond the timed portion of the path.

For example, a smooth 60° rep and a smooth 100° rep can both have a path score of 100. With a 100° reference and identical phase times, the 60° rep has a range match of 60, a tempo match of 100 and an overall rep match of 87. Deliberate changes can reduce this score.

The [reference](../src/repMatch.ts) uses the median arc, lift time and return time of three consecutive comparable reps. The first match is available on rep four at the earliest.

- Each reference rep requires a path score of at least 75, at least eight replay frames, at least 80% minimum tracked-joint visibility and valid timings. Visibility is model output, not a probability of accuracy.
- The spread across the three arcs must stay within 15% of the median or 6°, whichever is greater. Each direction's time spread must stay within 35% of the median or 120 ms, whichever is greater.
- The reference stays fixed during a comparable sequence. A new set, pause, manual count, loss of tracking, unscored rep or incompatible camera view breaks the sequence. The [comparison checks](../src/repReplay.ts) include side, position, scale and orientation.

These cutoffs are engineering choices. Independent testing is still needed to assess them. Sets containing camera counts for a beta variation cannot trigger an automatic recommendation to increase the load or rep target.

The app processes the video locally. Up to eight joint replays, the personal reference, rep matches and secondary observations stay in memory. Existing per-set summaries remain available with Movement history enabled. A spoken cue sends text for speech synthesis. See [privacy and sync](../README.md#privacy-and-deployment).

## Five live coaching checks

Keep the phone still. In setup, the [framing guide](../src/framing.ts) checks the visible joints, the room to move and a steady start. It gives a specific direction only when the visible evidence supports one. A missing joint needed only for coaching can leave the main rep counter available. [Frame timing](../src/frameClock.ts) uses video timestamps where available and discards duplicate frames. A stalled stream clears the overlay and invalidates an unfinished movement. Inactivity, microphone and playback limits still use elapsed time.

The [movement checks](../src/biomechanics.ts) measure changes in a two-dimensional view. They leave the path score unchanged. These thresholds filter noise in the prototype. They have no clinical interpretation.

| Exercise | What the camera compares | Threshold for a repeated difference |
| --- | --- | --- |
| Bodyweight squat | Additional torso tilt after hip rise and knee extension begin, relative to the bottom | 12° |
| Push-up | Change in the signed shoulder–hip–ankle angle from the beginning of the rep | 12° |
| Standing biceps curl | Change in upper-arm orientation relative to the torso | 12° |
| Barbell Romanian deadlift | Change in the hip–knee–ankle angle | 22° |
| Barbell overhead press | Difference between simultaneous left and right elbow angles | 15° |

One brief spike cannot trigger a correction. A difference must last at least 125 ms across at least three samples. A valid cycle needs at least eight samples, at least 80% model visibility for every required landmark and no frame gap over 150 ms. The check rejects unstable framing and large changes in projected scale. For example, a push-up uses the shoulder, hip and ankle for body-line stability. A rotating arm can change apparent length even with a fixed camera.

A new movement cue requires the same direction on two consecutive reps with comparable view, side and range in the same uninterrupted set. A smaller excursion alone earns no credit. The improvement test requires a reduction of at least 6° and at least 20% from the smaller of the two previous readings. After improvement, a stable result suppresses the same cue. A spoken acknowledgment requires the previous cue to have finished playing. The next rep, a lost view or a check-in cancels stale audio. A per-rep cue that has not started within 2.4 seconds expires.

A [voice check-in](../src/checkIn.ts) pauses counting and supports up to four reply windows. Users can ask the displayed form and count questions in each supported language. The local [trainer](../src/trainer.ts) chooses a response from measurements and the current set after speech transcription. A question cannot approve a proposed change, and a missing or uncertain result gets a direct acknowledgment. Local stop and mute checks run first. A reply window sends detected speech to Saaras. Bulbul receives the chosen text, which can include the remaining count or a qualitative observation. Camera frames, joint coordinates and measured angles stay local. The live checks work without enabling movement history.

## Evidence and limits

| Local check | Result | What it checks |
| --- | --- | --- |
| [Synthetic landmark cycles](../tests/profile-tracking.test.mjs) | 50 profiles, both sides | Counts, known angles, timing, camera loss, false starts and unrelated movements |
| [Projected 3D demos](../tests/profile-projections.test.mjs) | 100/100 counted and scored, 0 counts in 350 other-family tests | Original and mirrored projections of the local animations in recommended views |
| Same demos turned by ±8° | 198/200 counted, 189/200 scored | View sensitivity, particularly neutral-grip pulldowns and standing neutral-grip dumbbell presses |
| [Original calibrated benchmark](benchmark.md#camera-calibration) | 117/150 labeled reps matched, 33 missed, 0 extra | 43 recordings covering six counting exercises, including four zero-rep controls |
| [Beta replay](../tests/fixtures/variants.json) | 15/17 labeled reps matched, 2 missed, 0 extra, 15 scores produced | Eight clips reused from the 43, including four zero-rep controls |

The four weighted squat clips yielded 5/6 kettlebell goblet squats, 3/4 dumbbell front squats, 3/3 front squats and 4/4 barbell squats. The plank, hand-lift plank, suspended plank and single-arm raise controls had zero counts across the assigned push-up and bilateral raise profiles. The two replay rows overlap. The same recordings informed tracker tuning. Matching uses a ±0.6 s window at 15 samples per second.

The projections bypass MediaPipe. The video labels identify rep events only. A score produced on a recording says nothing about its agreement with an expert. Neither check establishes real-world accuracy across 50 exercises. Before promoting any beta family, use unseen recordings from different people, phones and views. Include interrupted reps, equipment occlusion and negative controls. Label rep boundaries and key phases independently, compare angles to a reference measurement and report missed, extra and unscored reps by exercise.

## Reproduce locally

Run `npm test` for the deterministic tests. With the local app on port 5180, run `node tests/profile-browser.mjs --all` for five simulated reps per profile in Chrome. The browser test substitutes camera input and landmarks. It checks the live score, replay, stored summaries, layout and phase order. Omit `--all` to sample one profile per family.

For real recordings, run the development server with `npm run dev`. In another terminal, run the following with a local video or the original benchmark folder. The video runner requires a loopback URL and blocks external requests. Paths below are examples.

```sh
npm run test:video -- front-squat /path/to/local.mp4
node tests/recorded-movement.mjs --variants /path/to/clips
node tests/recorded-movement.mjs --coaching /path/to/clips
npm run test:calibration -- /path/to/clips
```

Use any exact profile slug from the [registry](../src/movementProfiles.ts). The first command reports count times, frames blocked by setup issue and the measured arc, phases, visibility and path score of each scored rep. The optional last three arguments are start second, end second and expected count. The historic aliases such as `squat` still run the original counter.

## Extending coverage

Keep existing numerical IDs in place. Append profiles with a unique library slug, family, display name and equipment. Plan length stays capped at nine items. For a new family, define the camera view, landmark chain, start and turnaround conditions, direction, travel marker and tests for similar movements before exposing a score. Rebuild the thumbnail sheet with `node scripts/render-camera-gallery.mjs` from the included [MIT-licensed assets](../public/library/LICENSE.txt).

## Projected joint speed and arm visibility

The [reference demonstration](https://x.com/ronixtec/status/2137278739352535353) shows arm angles and hand speed. Forma estimates the speed of the plotted joint angle in the camera image, in degrees per second. A body landmark does not identify a cable or establish its distance from the camera. The speed is for the live display only. It has no effect on cues, scores or saved activity.

A [BlazePose elbow study](https://pubmed.ncbi.nlm.nih.gov/40644081/) found that viewing orientation affected accuracy, with the best results for motion in the image plane. [A separate single-camera study](https://pubmed.ncbi.nlm.nih.gov/37943887/) found greater disagreement for occluded hip and knee angles. These studies motivate checking what the camera can see. Neither validates Forma's thresholds.

- The [estimator](../src/jointSpeed.ts) uses the magnitude of the [median pairwise slope](https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.mstats.theilslopes.html) over up to 240 ms of timestamped projected angles. It needs four samples spanning at least 120 ms, with no gap over 125 ms. The display can lag a change of direction. Low indicates less than 3° of fitted motion in the window. A dash means the estimate is unavailable.
- On curls, rows and pulldowns, the [meter](../src/formMetrics.ts) compares the projected lengths of the upper arm and forearm with their lengths at the ready position. When either shorter-to-longer ratio falls below 0.55, it discards the partial measurement and asks for a fresh start. The counter runs separately. This heuristic can reject genuine movement. It cannot detect every off-axis view or a consistently poor starting position.
- Across 200 shifted synthetic views, this change reduced scoring coverage from 194 to 189, with counts unchanged at 198. All 100 recommended views still produced scores. The [projection loss tests](../tests/jointSpeed.test.mjs) also inject a single high-visibility frame with a 65% shorter forearm and check that a clean subsequent rep can score.

### Speed validation, 29 December 2026

Run `node tests/speed-benchmark.mjs`. This compares the fitted speed with a two-frame difference on the same synthetic constant-speed ramps, including ±1.5° angle noise and ±3 ms timing jitter. Both errors are mean absolute error in °/s against the known speed. The two-frame calculation is a benchmark baseline. Earlier Forma builds did not display this speed.

| Frames/s | Reported / eligible | Two-frame error | Median slope error |
| ---: | ---: | ---: | ---: |
| 15 | 700/700 | 15.98 | 4.89 |
| 24 | 1100/1100 | 23.42 | 4.16 |
| 30 | 1400/1400 | 30.24 | 3.28 |
| 60 | 2800/2800 | 52.71 | 2.75 |

These overlapping windows are correlated. Constant-speed ramps do not evaluate actual landmark errors, abrupt turns or anatomical angles.

Running `node tests/recorded-movement.mjs --coaching /path/to/clips tests/fixtures/holdout.json` on the [nine development recordings](holdout.md) at 15 fps produced 1,240 frames with an angle and 1,128 with a speed estimate or low-motion indicator, out of 1,322 sampled frames. The counter matched 14/17 returns with no extras and 13 path scores. The three missed hand-release push-ups remain unresolved. This measures coverage. For physical accuracy, collect synchronized side and oblique videos of curls, rows and pulldowns with independent angle references, then report angular error, timing lag and the fraction withheld by view and exercise on unseen people.
