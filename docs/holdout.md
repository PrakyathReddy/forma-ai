# Additional movement recordings · 28 December 2026

We kept nine recordings separate from the original 43 and froze the [visual labels and excerpt hashes](../tests/fixtures/holdout.json) before scoring either detector. We excluded one additional upload because it showed the same footage as an earlier clip. Some recordings share a gym or instructional series with the development set. This comparison tests new recordings. It cannot establish accuracy on new people, calibrated joint angles or live cameras.

One AI reviewer inspected video frames every 0.2 seconds and estimated when each complete cycle returned to the top. The six positive clips contain 17 labeled returns. Two planks with limb movement and one descent that ends in a held squat provide three zero-rep controls. A front-facing hand-release clip and a low oblique clip begin near the top. Two crops isolate a single athlete or view. The timestamps have no independent human validation.

| Measurement | Baseline (`72b36f0`) | First frozen update |
| --- | ---: | ---: |
| Matched returns | 11/17 | 14/17 |
| First returns | 3/6 | 4/6 |
| Missed returns | 6 | 3 |
| Extra detections | 1 | 1 |
| Controls with zero detections | 3/3 | 3/3 |

The update recovered three returns in a single sandbag overhead squat clip. Both versions missed all three returns across two hand-release push-up clips. In the front view, both counted arm extension near the floor at 1.47 seconds, before the visually labeled return at 3.2 seconds. The limited sample supports a specific squat improvement. It cannot establish a general improvement across movements.

The first frozen update differed from the baseline in `src/motion.ts` only (SHA-256 `719ab50b7b9e83997e48107b7194a5a32fcaa130eed218c0431fab8883479408`). We then used these clips for development.

## Follow-up regression check

After inspecting the early count, we required the wrist to be visibly below the shoulder at a push-up return. The [retest](../tests/fixtures/holdout-retest.json) kept 14 of 17 matches, 4 of 6 first returns and three clean controls. Extra detections fell from one to zero. The detector still missed three genuine hand-release returns. We reran all 17 push-up recordings from the original development set and their detection times were unchanged. This follow-up was tuned on the additional footage and is reported separately.

## Reproduce the comparison

The [original](../tests/fixtures/holdout-before.json) and [updated](../tests/fixtures/holdout-after.json) observations use Chrome 159.0.8154.113, the same local MediaPipe model and the calibrated counter at 15 fps. [The scorer](../tests/score-movement.mjs) matches each visual return at most once within ±0.60 seconds. From the project root, run the following to compare saved results without the video files.

```sh
node --input-type=module <<'JS'
import { readFileSync } from 'node:fs'
import { scoreReplay } from './tests/score-movement.mjs'
const read = (suffix = '') => JSON.parse(readFileSync('tests/fixtures/holdout' + suffix + '.json', 'utf8'))
for (const version of ['-before', '-after', '-retest']) {
  const r = scoreReplay(read(), read(version))
  console.log(version, r.total, r.timing.all, r.controls)
}
JS
```

The clips stay local. To recreate one, use the public source page and the excerpt's start time, duration (end minus start), crop and filename in the manifest. We used the MP4 version offered by each source at review time, with FFmpeg 8.1. Re-encoding or upstream changes may affect byte hashes.

```sh
ffmpeg -threads 2 -ss "$START" -i "$SOURCE" -t "$DURATION" -map 0:v:0 -an \
  -vf "$CROP,fps=25,scale=min(720\,iw):-2,setsar=1" -c:v libx264 -crf 18 \
  -preset veryfast -pix_fmt yuv420p -threads 2 -movflags +faststart -map_metadata -1 "$FILE"
```

With the development server running, use `node tests/recorded-movement.mjs --calibration /path/to/clips tests/fixtures/holdout.json`. The runner checks file hashes and blocks external browser requests.

## Sources

DVIDS identifies the nine sources in the manifest as public domain. See its [usage policy](https://www.dvidshub.net/about/copyright).

- [Barbell back squat](https://www.dvidshub.net/video/548426/barbell-back-squat) by CPT Matthew Holfinger
- [TRX Squat](https://www.dvidshub.net/video/548831/trx-squat) by CPT Matthew Holfinger
- [Sandbag Overhead Squat](https://www.dvidshub.net/video/548813/sandbag-overhead-squat) by CPT Matthew Holfinger
- [Pushups](https://www.dvidshub.net/video/638236/pushups) by CPT Matthew Holfinger
- [2 Minute Hand Release Pushup](https://www.dvidshub.net/video/825278/2-minute-hand-release-pushup) by SSgt Randall Moose
- [Get Fit - Hand Release Push-Ups (No Graphics)](https://www.dvidshub.net/video/1031653/get-fit-hand-release-push-ups-no-graphics) by SrA Ryan Bratton
- [Plank Leg Extension](https://www.dvidshub.net/video/551422/plank-leg-extension) by CPT Matthew Holfinger
- [7 Foundational Movements - Plank](https://www.dvidshub.net/video/753559/7-foundational-movements-plank) by Cpl Quinn Hurt
- [BOST Proper Squat Technique](https://www.dvidshub.net/video/864563/bost-proper-squat-technique) by Andrew Young

The appearance of U.S. Department of War (DoW) visual information does not imply or constitute DoW endorsement.
