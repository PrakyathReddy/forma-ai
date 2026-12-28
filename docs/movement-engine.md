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

## Evidence and limits

| Local check | Result | What it checks |
| --- | --- | --- |
| [Synthetic landmark cycles](../tests/profile-tracking.test.mjs) | 50 profiles, both sides | Counts, known angles, timing, camera loss, false starts and unrelated movements |
| [Projected 3D demos](../tests/profile-projections.test.mjs) | 100/100 counted and scored, 0 counts in 350 other-family tests | Original and mirrored projections of the local animations in recommended views |
| Same demos turned by ±8° | 198/200 counted, 194/200 scored | View sensitivity, particularly neutral-grip pulldowns and standing neutral-grip dumbbell presses |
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
npm run test:calibration -- /path/to/clips
```

Use any exact profile slug from the [registry](../src/movementProfiles.ts). The first command reports count times, frames blocked by setup issue and the measured arc, phases, visibility and path score of each scored rep. The optional last three arguments are start second, end second and expected count. The historic aliases such as `squat` still run the original counter.

## Extending coverage

Keep existing numerical IDs in place. Append profiles with a unique library slug, family, display name and equipment. Plan length stays capped at nine items. For a new family, define the camera view, landmark chain, start and turnaround conditions, direction, travel marker and tests for similar movements before exposing a score. Rebuild the thumbnail sheet with `node scripts/render-camera-gallery.mjs` from the included [MIT-licensed assets](../public/library/LICENSE.txt).
