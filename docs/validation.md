# What Forma has been tested on

The original checks ran on 27 December 2026. [Try the camera-free walkthrough](../README.md#try-forma-without-signing-in) or [open the hand test](https://forma.beyondmatter.ai/?test=hand) without setting up a local project.

## Three-rep hands-free practice

With the local server running, open [the chair exercise](http://localhost:5180/?test=hand). The camera measures each squeeze from the last open palm before closing to the first frame of a confirmed reopening. Times are approximate. A missing hand, a switch between hands or a long frame gap cancels the incomplete cycle. The exercise makes no estimate of grip strength.

- `npm run test:browser` includes [practice checks](../tests/handPractice.mjs) with simulated camera detections, audio and API responses. They cover silent counting, voice questions, repeat, pause, stop, microphone denial after two reps, camera-only recovery, track release and unchanged workout storage.
- `node tests/practice-replay.mjs` checks the simulated push-up, evidence and comparison at 320, 390 and 1,280 pixels. It blocks external requests and verifies that the example works after camera denial.
- `node tests/live-hand-practice.mjs` is an optional local integration check that uses Sarvam credits. The browser receives synthetic hand detections and four Bulbul-generated replies. Saaras transcribes the replies through the local app. The test checks that Forma speaks the second squeeze time shown on screen, completes three reps and releases every simulated track. No participant, physical camera or live microphone was involved.

See [movement results](benchmark.md#first-rep-update) for the separate recorded-footage checks and their limitations.

## Talking during a set

Run `node tests/open-coach.mjs` and `node tests/open-coach.mjs --workout` against a local server. The browser runs the actual audio worklet with simulated devices and mocked API responses. The checks cover the default conversation after starting, silence, an interrupted answer, a follow-up, a count and a spoken stop. Add `--live` to use Sarvam credits for synthetic input, transcription, conversation and speech. No real microphone is used. Local tests cannot establish performance in a noisy gym or with speaker echo.

## Voice timing

The fallback coach plays at 1.25×. The browser preserves pitch. Short answers close after 480 ms of quiet. Once speech spans 900 ms, the coach allows 680 ms. A silent window still expires after eight seconds. During [live sets](voice-agent.md), microphone frames stream continuously. With Eager timing, Forma holds early audio until 400 ms of quiet, or 1.2 seconds for recognized unfinished phrases. Resuming speech can discard the buffered answer. Explicit stop, pause and mute commands bypass this delay. Run `node tests/open-coach.mjs --stream --live` for synthetic speech through the live agent. This estimates time from the last audible input sample to scheduled output, without measuring physical speaker sound. Network and model latency vary. Run `node tests/open-coach.mjs --retry` to simulate unclear speech and a service failure. The fallback can begin recognition after 280 ms of quiet. A resumed sentence cancels that attempt. Only the completed turn can change the workout or play a reply. Run `node tests/open-coach.mjs --live` to time simulated speech with real Sarvam calls. The reported interval starts near the last audible sample and ends at the browser playback event. Device output latency is excluded.

The [speech manifest](../hosting/speech/index.json) contains fixed English and Telugu Bulbul prompts and the hand welcome and clarification prompts in all eleven languages. The server requires the exact text and language to reuse a clip. Stock count phrases for one through twelve are prepared in English and Telugu. The tracker selects the count. Unmatched lines use live synthesis. Run `node scripts/prepare-speech.mjs` against the local server to prepare changed prompts using Sarvam credits. The script reuses unchanged audio.

In two local Chrome runs of the same synthetic three-squeeze exercise, elapsed time from starting to the final transcription went from 44.1 s to 22.6 s. This includes playback, synthetic replies, simulated movement and four live transcriptions. The initial prompt took 8.1 s to play before and 2.9 s after shortening it and increasing playback speed. This small comparison does not predict hosted latency or how often a human speaker might be cut off.

## Studio, progress and 3D guides

On 28 December 2026, [workout history tests](../tests/progress.test.mjs) checked manual and camera counts, interrupted sets, repeated exercise swaps, saved drafts, duplicate entries, missing breakdowns and daylight saving transitions. [Activity browser checks](../tests/progress.mjs) covered calendar and timeline navigation, per-exercise bars, previous periods and separation between demo and personal data.

[Geometry tests](../tests/study3d.test.mjs) covered all nine illustrations and their alternate movement paths. [Player checks](../tests/study3d.mjs) covered rotation, muscle selection, playback, maintaining a paused frame across variants, failed downloads, retry and switching to the joint diagram. The model is a teaching aid. These checks cannot establish how well the movement fits a particular person.

A separate WebKit check of the production build at six simulated widths from 320 to 1,440 pixels found no horizontal page overflow in Studio. At 390 pixels, the check covered timeline periods, an exercise trend, the squat model, rotation, the mistake illustration and the joint guide. No saved activity was created. Actual phones, touch accuracy across devices and screen reader use still need field testing.

## Live form coach

See [Movement engine](movement-engine.md) for the expanded set of 50 strength exercises and the scope of the real and synthetic checks. The earlier six-exercise results below refer to the original form coach.

The [comparison and audio checks](../tests/liftCamera.mjs) include a camera-free preview of the original six scored exercises, synchronized replay and scrubbing, a second rep with a longer lowering phase, a hidden hip and a simulated 20% decrease in projected size. The distance change disabled comparison and estimated centimetres while retaining all three counts and scores. The hands-free test observed one microphone request after explicit opt-in, then checked the ordinary, double and lower tones. It used simulated pose data, audio input and API responses. [Research and design tradeoffs](form-research.md).

In a separate two-curl browser run, the synthetic lowering phases measured 0.45 and 1.49 seconds. The feedback text described the longer second lowering phase in Telugu. Chrome played the real four-second Bulbul response with zero microphone requests. The movement was simulated. This checks the integration and playback, leaving translation quality and physical accuracy to be tested with people.

On 28 December, the [movement tests](../tests/formMetrics.test.mjs) ran the six original paths through the calibrated counter, phase timer and score using synthetic joints. They cover fractional angle thresholds, switched limbs, lost tracking, missing hips, delayed returns and suppression of unsupported scores. [Timing checks](../tests/repPhases.test.mjs) include unresolved turns and partial movements.

In [mobile Chrome simulations](../tests/liftCamera.mjs), a lost view discarded an incomplete curl. Three clear curls produced three measured splits and scores. A simulated 168 cm calibration gave roughly 49 cm of vertical wrist travel on this trajectory. A second test verified that a Telugu lowering cue stopped when the next rep improved, a single final focus played and the microphone stayed closed. That test used a mock speech endpoint.

Two separate requests to Bulbul returned WAV audio for English and Telugu form cues. In a further browser check, a simulated fast return triggered a real Bulbul request for the Telugu correction. Chrome started playback of the 2.96-second response with zero microphone requests.

We also ran the real local pose model on the exercise area of the [Day 3 demo](visuals.md#day-3-screen-recording). At 20 frames per second in the 11–21 and 48–56 second windows, the counter detected three of the five push-ups and the phase timer resolved one. The scored rep yielded 28 replay samples. There was no eligible pair to compare and no calibrated travel estimate. The other two detected reps had ambiguous reversals or an interrupted return. The footage includes slower playback, edits, compression and a pose overlay. This is a stress test on an edited recording. It cannot establish live-camera accuracy.

Real-camera tests are still needed for these scores, travel estimates, phase boundaries and the three new lifts. No comparison against instrumented motion capture or expert ratings has been made.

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

**10 of 10 Indian languages passed the [live integration check](../tests/live-languages.mjs)** with one synthetic request each. The table pairs each [Studio menu option](../src/domain.ts) with the Sarvam code and exact test phrase. English (`en-IN`) is available separately.

| Coaching language | Sarvam code | Request spoken by Bulbul |
| --- | --- | --- |
| Telugu · తెలుగు | `te-IN` | నాకు తొంభై సెకన్లు మాత్రమే ఉన్నాయి. జంపింగ్ వద్దు. |
| Hindi · हिन्दी | `hi-IN` | मेरे पास सिर्फ़ नब्बे सेकंड हैं। कूदना नहीं है। |
| Tamil · தமிழ் | `ta-IN` | எனக்குத் தொண்ணூறு வினாடிகள் மட்டுமே உள்ளன. குதிக்க வேண்டாம். |
| Kannada · ಕನ್ನಡ | `kn-IN` | ನನ್ನ ಬಳಿ ತೊಂಬತ್ತು ಸೆಕೆಂಡುಗಳು ಮಾತ್ರ ಇವೆ. ಜಿಗಿಯುವುದು ಬೇಡ. |
| Bengali · বাংলা | `bn-IN` | আমার হাতে মাত্র নব্বই সেকেন্ড আছে। লাফ দেব না। |
| Marathi · मराठी | `mr-IN` | माझ्याकडे फक्त नव्वद सेकंद आहेत. उड्या नको. |
| Gujarati · ગુજરાતી | `gu-IN` | મારી પાસે ફક્ત નેવું સેકન્ડ છે. કૂદકા નહીં. |
| Malayalam · മലയാളം | `ml-IN` | എനിക്ക് തൊണ്ണൂറ് സെക്കൻഡ് മാത്രമേയുള്ളൂ. ചാട്ടം വേണ്ട. |
| Punjabi · ਪੰਜਾਬੀ | `pa-IN` | ਮੇਰੇ ਕੋਲ ਸਿਰਫ਼ ਨੱਬੇ ਸਕਿੰਟ ਹਨ। ਛਾਲਾਂ ਨਹੀਂ ਮਾਰਨੀਆਂ। |
| Odia · ଓଡ଼ିଆ | `od-IN` | ମୋ ପାଖରେ ମାତ୍ର ନବେ ସେକେଣ୍ଡ ଅଛି। ଡେଇଁବି ନାହିଁ। |

1. **Spoken correction.** Saaras transcribed each clip. The [workout adjustment](../adjust.mjs) had to return a 90-second limit, exclude jumping jacks and include the expected script in the reply.
2. **Translated instructions.** A separate [preview check](../preview.mjs) used a fixed 90-second routine. The translation had to contain the expected script and keep the numbers in order for eight squats, seven arm raises and 30 seconds of rest.

The public site also returned a quiet, standing backup within 90 seconds, a translated preview and a spoken overview in Marathi. Script and number checks cannot assess translation quality. Human speech, regional accents and gym noise still need field testing.

To repeat the checks, [start the local server](../README.md#run-locally) with a configured Sarvam key and run `npm run test:live-languages` in another terminal. The test uses API credits.

## Break or finish

Start a workout, choose **Begin set**, log a rep and open **Adjust workout**. Try these replies separately in the text box. Neither requires a microphone.

| Reply | Expected result |
| --- | --- |
| I'd like a breather before the next set. | Stay paused without starting a timer. Use **Back to paused workout** to return. |
| ఈ రోజుకి ఇంతే చాలు. (That's enough for today.) | Offer **Finish here**. The logged rep is retained when you finish. |

Both phrases passed the [live Prism check](../tests/live-prism.mjs) with the existing time limit and movement exclusions preserved. Run `node --env-file=.env tests/live-prism.mjs` to repeat the two paid text requests without a camera or microphone.

[Forma](../adjust.mjs) checks direct stop commands first. For a possible indirect break or finish, it sends just the reply to Sarvam Prism. The matching decision needs a score of at least 0.95 and the other at most 0.05. These thresholds are routing rules. They do not measure real-world accuracy. Uncertain or conflicting answers and service errors go to 105B. The [offline tests](../tests/prism.test.mjs) cover those cases. Prism cannot choose exercises, change counts or authorize a restart.

## Recovery and repeat use

Run `npm test`, then `npm run build && npm start` and `npm run test:browser` in another terminal. Chrome tests use isolated profiles at desktop and mobile widths. They cover microphone disconnects, stopping, corrections, saving before replacing a workout, failed Activity writes, and recovering the final rep count. When all browser storage is blocked, recovery is limited to the current tab. The return flow uses a simulated date change. Voluntary next-day return has yet to be measured.
