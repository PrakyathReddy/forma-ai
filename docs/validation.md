# What Forma has been tested on

These checks were run on 27 December 2026. [Try the hand test](https://forma.beyondmatter.ai/?test=hand) without setting up a local project. Choose **Start camera** for a silent test. Open your hand, close it into a loose fist and open it again three times. The test leaves your workout history untouched.

## Camera setup and movement guides

The [setup checks](../tests/calibration.mjs) use synthetic landmarks, microphone access events and audio responses in Chrome. They exercise an empty frame, a bent starting pose, brief occlusion, a stable start, one microphone opening after the question ends, manual fallback and an unattended camera timeout. The [43-clip comparison](benchmark.md#camera-calibration) tests active counting separately.

The [Studio checks](../tests/studio.mjs) passed in Chrome and WebKit across six viewport widths from 320 to 1,440 pixels. They cover exercise filtering, keyboard seeking, play and pause, reduced motion and all six illustrative guides. Automated axe-core checks found no violations of the tested WCAG rules across 11 screens and dialogs in a mobile-sized Chrome window. Physical phones, screen reader use and real participants still need testing.

## A change of plan with three reps already counted

In the [71-second recording](https://cdn.jsdelivr.net/gh/PrakyathReddy/forma-ai@6b896a9/docs/forma-day-3.mp4), a pause triggers a spoken check-in. The user says they feel a little tired and only have a minute left. Saaras transcribes the mixed Telugu-English request. Sarvam 105B interprets the time limit. Forma keeps the three completed reps, budgets a ten-second rest and proposes two more. Bulbul speaks the offer. Counting resumes after spoken approval. Activity shows a single adjusted workout with five camera reps and zero manual reps. The shorter finish is saved as a backup and survives a reload.

The camera input is [prerecorded footage](visuals.md#day-3-screen-recording) played at 0.75× with a pause during the conversation. Speech input was synthesized. Sarvam calls and in-browser movement detection ran during the recording. Idle time and rest were shortened in the edit. One full-speed take registered two of the first three reps. Another resumed mid-rep with a bent elbow. The published take resumes from a stable starting position.

## Movement replays

The [43-clip benchmark](benchmark.md) expands the five-source pilot below and includes the updated push-up detector. It scores individual rep times and includes four clips where the expected count is zero.

## Five-source pilot

Separately, [the replay test](../tests/recorded-movement.mjs) samples each local video 15 times per source second and feeds those timestamps to the browser’s pose model and [rep counter](../src/motion.ts). This makes it possible to distinguish a tracking failure from a browser struggling to keep up during playback. Unavailable frames are samples where the tracker lacked a usable view.

| Video and movement | Interval | Reps counted | Unavailable frames | Observation |
| --- | --- | ---: | ---: | --- |
| [Mixkit balcony push-ups](https://mixkit.co/free-stock-video/a-young-man-doing-a-pushup-routine-on-the-balcony-50762/) | 3–12 s | 5 | 0 / 134 | Five visible cycles |
| [DVIDS bodyweight squats](https://www.dvidshub.net/video/548443/body-weight-squat) | 15–32 s | 5 | 0 / 254 | Five visible cycles |
| [CDC knee push-ups](https://commons.wikimedia.org/wiki/File:Muscle_Strengthening_at_Home_-_Push-ups.webm) | 48–70 s | 3 | 0 / 329 | Three complete cycles before the cut |
| [Mixkit squats with a ball](https://mixkit.co/free-stock-video/woman-doing-squats-752/) | 0–15 s | 1 | 1 / 217 | Opens mid-motion. Missed one of the next two full cycles |
| [Mixkit close-up push-ups](https://mixkit.co/free-stock-video/a-black-man-doing-pushups-on-a-yoga-mat-50763/) | 0–10 s | 0 | 121 / 149 | Too little of the body was visible to count reliably |

For a local replay, run `npm run dev` and use a second terminal. The final argument is the expected count and can be omitted to inspect an unfamiliar video.

```sh
npm run test:video -- pushup /path/to/balcony.mp4 3 12 5
npm run test:video -- squat /path/to/squats.mp4 15 32 5
```

The source clips were converted to silent H.264 MP4 at 960 pixels wide and 25 fps. Supply your own local files. The test blocks outside network requests. Different encodings, angles, devices and lighting can change the counts. These five selected clips do not establish a general accuracy rate. In a workout, use a clear side view and start from the indicated position.

## Speech and constraints

One synthetic request in each of ten Indian languages passed the [live integration check](../tests/live-languages.mjs). Each asked for 90 seconds without jumping. The test sends Bulbul audio through Saaras, checks that the adjustment preserves both constraints, then separately checks a translated plan for the expected script and the numbers 8, 7 and 30 in order. This covers Telugu, Hindi, Tamil, Kannada, Bengali, Marathi, Gujarati, Malayalam, Punjabi and Odia. Run `npm run test:live-languages` with the local server running and a configured Sarvam key. It uses API credits.

The public site also returned a quiet, standing 90-second backup, translated preview and spoken overview in Marathi. A script check cannot assess how natural a translation sounds. Human speech, regional accents and gym noise still need field testing.

## Recovery and repeat use

Run `npm test`, then `npm run build && npm start` and `npm run test:browser` in another terminal. Chrome tests use isolated profiles at desktop and mobile widths. They cover microphone disconnects, stopping, corrections, saving before replacing a workout, failed Activity writes, and recovering the final rep count. When all browser storage is blocked, recovery is limited to the current tab. The return flow uses a simulated date change. Voluntary next-day return has yet to be measured.
