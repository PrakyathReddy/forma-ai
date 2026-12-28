# Forma AI

## Precision personal training. Completely hands-free.

Forma sees how you move, listens to how you feel, and adapts to your goals. Powered by biomechanics and conversational AI, your coaching evolves with you, rep by rep, session by session.

Built from scratch for the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon), **Hit the Gym** track.

**[Try three reps from your chair](https://forma.beyondmatter.ai/?test=hand)** · Choose **Start hands-free**. When you see **Listening**, say “start”. Show an open palm, make a fist and reopen it. After two squeezes, ask “How did I do?” for the measured time. Say “yes” to finish the third rep, then “done”. Practice stays out of your workout history.

Without camera or mic access, choose **Explore a sample rep** on the same page. Open **Why this cue?** and compare the next simulated push-up. The example uses simulated body movement. The live hand exercise measures timing only.

[Open Forma AI](https://forma.beyondmatter.ai/) · [Watch the iPhone demo (57s)](https://forma.beyondmatter.ai/forma-guided-workout.mp4) · [Inspect a simulated cue](https://forma.beyondmatter.ai/?demo=cue) · [Sarvam integrations](#how-the-coach-works) · [iPhone source and setup](ios/README.md) · [Test results](docs/validation.md)

**“I only have 20 seconds left.”** In the [guided iPhone workout](public/forma-guided-workout.mp4), the athlete asks in Telugu why Forma gave a cue, then switches between Telugu and English to ask for a shorter finish. Forma keeps two completed reps, waits for agreement and compares the third push-up with the second at half speed. The simulator measures synthetic movement on-device. The recording pairs the screen capture with the same prerecorded Sarvam voices used by the app. [How the demo works](ios/README.md#try-it-in-the-simulator)

**“How was that rep?”** In the [Day 4 demo](docs/forma-day-4.mp4), Forma measures the same 24° body-line shift on two push-ups and gives one cue. The third rep shows 0° of shift. Forma acknowledges the change, answers two questions and resumes with all three reps saved. This edited app recording uses simulated movement, gestures and microphone transcripts. Sarvam Bulbul voices the coach. [How we made the demo](docs/visuals.md#day-4-coaching-demo).

**“I only have a minute left.”** In the [71-second Day 3 demo](https://cdn.jsdelivr.net/gh/PrakyathReddy/forma-ai@6b896a9/docs/forma-day-3.mp4), Forma hears a Telugu-English request, offers ten seconds of rest and two more reps, and saves the shorter finish. MediaPipe counts all five reps locally from prerecorded video at 0.75× speed. The microphone input is synthetic and the Sarvam responses are live. [Recording details and credits](docs/visuals.md#day-3-screen-recording).

## Try the conversational coach

Choose **Settings → Live conversation** and **Log sets by voice** for this visit. Leave voice guidance on. Use **Start hands-free workout** once. You can use either option independently.

1. During a set, hold up a V and release it. Counting pauses. When the live mic indicator appears, you can interrupt the coach. Ask “How was that rep?” When Forma has observed a pattern, ask “Why does that matter?” or “How do I change it?” Ask “Show me that rep” or “ఆ రెప్ చూపించు” for an on-device replay. Say “resume” to continue. Questions that need movement evidence return to short check-ins, so wait for **Listening** after the reply.
2. After completing the workout, try “Twelve and a half kilos, effort eight.” Confirm the readback with “yes” or correct both values. Say “bodyweight, effort six” for an unweighted set. Silence or a stop leaves unconfirmed entries untouched.
3. To prepare a workout without a camera, try **Workout plan → Import plan** with a single-page workout sheet. Use **Prepare setup** to compare view or equipment changes. Both actions show the proposed routine for your approval.
4. Open the exercise guide for a bodyweight squat, push-up, standing curl, barbell Romanian deadlift or barbell overhead press. **Listen to guide** plays the narration in English, Telugu or Hindi alongside the movement animation.

See [integration setup, checks and limits](docs/coaching-products.md). Availability depends on the selected browser and server configuration.

## Try Forma without signing in

**No camera or microphone needed.** [Open Studio](https://forma.beyondmatter.ai/), choose **తెలుగు** (Telugu) in the top bar and select **Plan a backup**. Set **Time available** to **1 min 30 sec** and turn on **Quiet** and **Standing only**. With the default workout, expect seven squats, a 30-second rest and seven reverse lunges. That totals 86 seconds at four seconds per rep. Choose **Preview in తెలుగు** to check the instructions and tap the speaker to hear them.

**Try the camera from your chair.** Open the [hand test](https://forma.beyondmatter.ai/?test=hand) and choose **Start hands-free**. For silent counting, switch off **Voice coach** and select **Start camera**. Show an open palm, make a loose fist and reopen your hand. Repeat for three reps. The silent option keeps the microphone off. Neither option changes your activity history.

**Coaching in [10 Indian languages](docs/validation.md#speech-and-constraints) plus English.** Choose Telugu, Hindi, Tamil, Kannada, Bengali, Marathi, Gujarati, Malayalam, Punjabi or Odia for replies, spoken cues and translated instructions. The interface is in English.

**[43-clip movement benchmark](docs/benchmark.md#first-rep-update)** · On the original six exercises, the calibrated counter matched 126 of 150 visually labeled returns within 0.6 seconds, missed 24 and recorded zero extra detections. It captured 31 of 39 first returns. The clips were used for tuning. [Nine additional recordings](docs/holdout.md) exposed a false return during a hand-release push-up. The result covers counting only. See the [movement engine checks](docs/movement-engine.md) for the new profiles, their synthetic tests and a separate replay of selected clips. Most profiles still need real-camera evaluation.

![Forma Studio with a hands-free start, exercise plan, voice coach and weekly progress](docs/studio.jpg)

## Preview a movement

Select an exercise in **Workout plan** or filter **Exercises** by muscle group. The original nine movements have [interactive angle guides](docs/design.md). The 44 new movements use their own 3D demonstrations and show the camera view to use. Pause, drag the timeline or use the arrow keys. The angle in a guide comes from the drawing. It is illustrative, never a target or a measurement of your body. Reduced motion starts guides paused.

**Study in 3D.** Choose the **3D** button on an exercise or switch from **Joint angles** to **3D form**. Drag to rotate, choose a muscle, select half speed or pause and switch to **Common mistake**. The viewer loads two local files on demand. [Preview a squat in 3D](https://forma.beyondmatter.ai/?demo=3d) · [Screenshot](docs/exercise-3d.jpg) · [Source and license](public/study3d/LICENSE.txt)

**Exercises → 3D library** includes 680 illustrated exercises from [TalktoFit](https://github.com/cihataykas/talktofit-3d-exercises/tree/bb23e63eb1ffb52d192842584e12abadb783ffe4) plus Forma’s grounded high knees. Search by movement, muscle or equipment. **Camera ready** shows 53 exercises eligible for plans. Of those, 50 support live scoring across eight movement families, including 44 new beta profiles. Jumping jacks, high knees and reverse lunges count reps only. The other 628 illustrations are for study. [Browse camera exercises locally](http://localhost:5180/?view=camera) or [try a Romanian deadlift](http://localhost:5180/?view=camera&exercise=barbell-romanian-deadlift). Choose **Listen** for a spoken cue or a comparison guide in your selected language. Translations can be imperfect. The app checks the script and numbers, and shows an English fallback when it cannot verify a translation.

The [MIT notices](public/library/LICENSE.txt) cover the motion paths, model data and gym3d equipment. The local catalogue loads a small index and fetches movement and equipment packs as needed. Rebuild the packs with `node scripts/prepare-library.mjs /path/to/talktofit-3d-exercises` using the linked revision. This is optional. Assets are included in the project. No openGym code or Gym Visual media is included.

## Track your progress

Select **View progress** or **Activity** to explore four weeks, 90 days or a year of training. Switch between reps, elapsed workout time and completed sets. Select a glowing point or calendar day to see its totals. Expand a session for the details. Choose an exercise to see its target areas and reps over time. The shading illustrates where exercises typically work. A phone camera cannot measure muscle activation.

Older sessions retain their totals. Only workouts with saved exercise counts contribute to the exercise breakdown. With an empty history you can explore a labelled example year. **Exit example** returns to your own data.

[Explore a sample year](https://forma.beyondmatter.ai/?demo=progress) · [Example screenshot](docs/activity-example.jpg) · [How to read the charts](docs/design.md#explore-a-training-year)

### From a set to a training decision

- After a workout, choose **Log weight & effort**. The log records each set’s actual reps, target, camera count and manual count. An interruption can leave a partial row followed by a shorter replacement set. Add total external load in kg and effort from 1 to 10. Enter zero for bodyweight. A blank means unknown. You can also edit these fields in **Activity → Insights → Set by set**. A planned weight is never assumed to be the weight actually used.
- **Activity → 3D muscles** shows exercise targets. Drag the model or use the arrow keys and select a region. Volume counts targeted reps and recorded kg × reps. Balance compares training days. Recovery shows elapsed days relative to your chosen spacing interval. It cannot determine physical readiness. Quality uses comparable scored movements. One rep can target several regions.
- **Settings → Movement history** enables optional per-set summaries on this browser. See **Activity → Form history** for angle range, spread, path control, phase timing and visibility. A chart groups observations by exercise, camera side and recorded load. Unknown loads can differ. At least three reps and 80% of all reps in a set must be scored. Follow-up counts changes on comparable consecutive reps after a completed spoken cue. Visibility comes from the pose model and cannot establish measurement accuracy.
- **Activity → Insights** proposes new targets from matching completed sets on the two most recent training days for each movement within 28 days. Repeated sessions on the same day, changes in weight, missing effort, effort over 7/10, partial sessions and uncertain camera evidence can hold progression. Sets with camera counts from a beta profile hold the target steady. The [local rules](src/progression.ts) usually add one rep when progression is supported. From 12 reps a weighted movement may instead use a step of up to 2.5% with two fewer reps. These are adjustable planning heuristics. Apply only suitable changes and check the equipment increment. Paused workouts retain their original plan.
- **Review with Sarvam** sends aggregate evidence only when requested. The model selects observations and a next action from verified alternatives. The browser calculates the exact numbers. Listen on demand. If the service is unavailable, the on-device fallback remains clearly labeled. Example data is isolated and cannot change a plan or trigger a review request.

To try this locally without recording a workout, use the [exercise library](http://localhost:5180/?view=library), [sample muscle map](http://localhost:5180/?demo=progress&panel=muscles), [sample form history](http://localhost:5180/?demo=progress&panel=form) or [sample weekly review](http://localhost:5180/?demo=progress&panel=insights).

## Live form coach

**See why Forma gave a cue.** Open the [coaching preview](https://forma.beyondmatter.ai/?demo=cue) or choose **Live form coach → Push-ups → Compare two example reps → Explore a coaching cue**. The preview runs three illustrated reps through the tracker without using the camera, microphone or history. Choose **Cue · Rep 2** to inspect the amber highlight. **Next · Rep 3** shows the same phase on the next rep. Open **Why this cue?** for the instruction and the movement behind it.

**Try it hands-free.** After a correction, hold up a V, release it and ask “Why did you say that?” when **Listening** appears. Say “resume”, complete one more rep, then ask “Was that better?” or “ఈసారి better గా ఉందా?” Forma checks the same measurement again. If the view changes, it can still count a rep while withholding the comparison. The [movement guide](docs/movement-engine.md#see-what-triggered-a-measurement) covers the evidence and limits.

**Ask about the last rep.** In a hands-free set of bodyweight squats, push-ups, standing biceps curls, barbell Romanian deadlifts or barbell overhead presses, hold up a V, release it and wait for **Listening**. Ask “How was that rep?” or “How many left?” You can ask a follow-up in the next reply window. Say “yes” to the spoken choice, “pause” to stay paused or “stop” to finish. If a change or rest was pending, listen for that choice again before agreeing.

The [five movement checks](docs/movement-engine.md#five-live-coaching-checks) look for a repeated pattern in comparable camera reps. Forma can give one cue, acknowledge an observed improvement on the next rep and go quiet. A rep can count without a reliable measurement. Keep the shoulder visible for squats, include the near hip and ankle for push-ups, and keep both elbows and hands in the frame for presses.

**Try it without a camera.** Choose **Live form coach → Compare two example reps**. The [illustration](https://forma.beyondmatter.ai/?demo=replay) uses two tempos from the exercise guide and runs them through the same counter and scoring functions. Scrub the graph, select **Turn** or toggle the previous rep. [Design references, scientific evidence and prompts](docs/form-research.md).

1. Choose **Live form coach** in Studio. Pick an exercise and rep target, then **Open camera preview**. For a quick trial, pick three standing biceps curls without weights. Turn sideways with the near shoulder, elbow, wrist and hip visible. The single set leaves your regular plan intact.
2. Optional **Calibrate height** enables estimated vertical joint travel. Enter height in centimetres. Stand at the exercise position and align the crown of your head and the floor with the two lines for two seconds. Keep the camera, zoom and distance fixed. Skip calibration if you cannot maintain that setup. The camera cannot locate the crown precisely or verify distance.
3. Turn voice cues on. Choose **Begin set** for spoken guidance with the mic off or **Start hands-free** to answer prompts by voice. The plot covers the last six seconds. Lift, hold and lower timings appear after each clear rep. The hold is a visible pause at the turn. A camera cannot measure muscle tension.
4. In hands-free mode listen for one tick on a count, two ticks when a comparable rep addresses a cue that finished playing, or a lower tick when the count lacks a reliable score. A lost view discards a partial rep. If the camera distance changes, the app withholds estimated travel.
5. Pause, rest or finish to replay up to eight recent scored reps. The earlier rep is dashed blue and the selected rep is solid lime. Choose **Match phases** to align each direction and hold, or **Elapsed time** to compare actual pacing. Select **Show** on a highlighted measurement to see the recorded moment and the joints involved. Only consecutive reps from compatible views can be compared. At completion, open individual rows for the phase times, angles, travel and path score.

| Exercise | Angle | Projected travel | Extra movement in score |
| --- | --- | --- | --- |
| Standing curls | Elbow | Wrist | Upper-arm swing relative to torso |
| Bent-over rows | Elbow | Wrist | Change in torso tilt |
| Seated lat pulldowns | Elbow | Wrist | Change in torso tilt |
| Lateral arm raises | Shoulder | Wrist | — |
| Squats | Knee | Hip | — |
| Push-ups | Elbow | Shoulder | — |
| Hip hinges | Hip | Shoulder | — |
| Overhead presses | Elbow | Wrist | — |

**Rep match** starts on the next comparable rep after three steady, clearly tracked reps in the same set. It averages path control, range match and tempo match. A deliberate change in motion can lower the result. The [measurement guide](docs/movement-engine.md) explains the reference, secondary observations and when scores are withheld.

The browser processes the 33 MediaPipe pose landmarks on each available camera frame. Only visible joints with sufficient confidence contribute to a measurement. Slow devices can miss frames. For [phase timing](src/repPhases.ts), the clock runs from leaving the ready position to first returning. The [path score](src/formMetrics.ts) is 100 times twice the smaller angular excursion divided by the total angular path plus any extra movement listed above. Small reversals under 3° are filtered. Pace guidance is separate. The score describes the measured two-dimensional path. It cannot establish technique safety, force, load or an ideal range of motion.

Height, visible joint coordinates for replay and detailed rep measurements stay in memory until the workout closes. With Movement history enabled, a separate browser key stores set aggregates, including a checkpoint for the active set. Turning off Movement history removes these aggregates. Clearing activity removes summaries for the cleared sessions. For a spoken form cue, Bulbul receives the chosen phrase and language. The camera feed stays on your device.

## Set up the camera

**Start hands-free workout** checks your camera view and waits for a steady starting position. With standard voice guidance, Forma then asks whether to begin. With voice guidance off, Forma begins counting automatically with the mic off. If a joint is cropped, follow the framing cue and hold the starting position briefly. Forma can speak setup directions in your selected language. The microphone stays off through setup. Choose **Use manual counting** to leave setup without granting microphone access.

During a set, a lost view discards an unfinished rep. The tally stays visible. Return to the starting position to resume counting automatically. A time-limited finish keeps its original deadline. If a clear start is unavailable for 45 seconds during hands-free setup, Forma pauses and turns off the camera.

For silent camera counting, turn off **Voice guidance** before starting. There are no spoken prompts or reply windows. Hold a V sign to pause, a thumbs up to resume, or a thumbs down to finish. The camera turns off after 45 seconds of inactivity. Turning the speaker on mid-set does not opt you into microphone use.

## Test with one hand

Open **Exercises → Hand test** or the [local hand test](http://127.0.0.1:5180/?test=hand). Choose **Start hands-free** once and allow camera and microphone access if prompted. You can now put the phone down.

1. After the opening question, say **“start.”** Show one open palm, make a loose fist, then reopen your hand. Hold each position briefly. Each full cycle counts once and plays a short tick.
2. After two reps Forma pauses. Ask **“How did I do?”** to hear the last squeeze time or **“How many left?”** to check the count. Wait for **Listening** and say **“yes”** for the last rep, ask for a change or say **“pause.”**
3. After the last rep say **“again”** to start another round or **“done”** to release the camera and mic. No response to this final question also ends practice.

Only your hand needs to be in frame. [MediaPipe Gesture Recognizer](https://ai.google.dev/edge/mediapipe/solutions/vision/gesture_recognizer/web_js) runs locally. Practice never changes Activity, your workout or your backup. Switch off **Voice coach** for silent tracking with no microphone access or Sarvam calls. If voice access fails after a rep, choose **Continue with camera** to keep the count and finish silently. Squeeze times run from the last observed open palm before closing to the first frame of a confirmed reopening. They do not measure strength or technique.

## Talk while moving

On the website, enable **Settings → Talk during sets**, then start a hands-free workout with voice guidance on. The first set starts after camera setup. In the [chair exercise](https://forma.beyondmatter.ai/?test=hand), use the **Talk during sets** switch on the practice screen. Ask a question between reps or interrupt an answer. Try “Why do people slow down the lowering phase?” followed by “Can you explain that more simply?” Then ask “How many left?” or say “stop”.

This optional mode keeps the mic open during active counting. Forma detects sustained sound locally and sends clips up to eight seconds to Saaras. Background conversations can trigger it. Sarvam 105B can answer general questions with the exercise name and up to three recent exchanges. These turns stay in memory for the current conversation. Generated answers can be wrong. Exact count and movement questions use local workout data. A proposed plan change still needs confirmation.

The mic closes when you leave the active set, switch tabs or turn off hands-free. No rep for 45 seconds ends open listening. Approval prompts and the end of the hand test use short reply windows. This feature is separate from the optional V-sign Voice Agents call. The iPhone simulator's guided conversation remains scripted.

## Try hands-free coaching

These steps describe the standard mode with **Talk during sets** off.

1. Select your coaching language, leave **Voice guidance** on, then choose **Start hands-free workout** in Studio. Allow camera and microphone access when your browser asks. This opts in for this session only. To use the controls without granting device permissions, choose **Settings → Start manually → Begin set**.
2. Wait for the **Listening** countdown after Forma finishes speaking. Say “yes” to start, or ask for a change. For squats or push-ups, use the side view. When Forma asks about a change in movement, it keeps counting with the mic off. If your next measured rep clears the warning, Forma cancels the question, even during playback. Otherwise it pauses counting to listen once the question ends. It also checks in before the next set after a scheduled rest.
3. To ask for a change, hold a V sign or wait 15 seconds without a counted rep. Try “కొంచెం tired గా ఉంది. ఇంకో minute మాత్రమే ఉంది.” Forma can propose a short rest and one final set, keeping all earlier reps. Say “okay” or “సరే” to accept, or correct it with “skip this one”. Each revision needs fresh approval.
4. During **Listening**, “continue” resumes the current set, “pause” pauses counting and prompts a single follow-up after 15 seconds, and “stop” ends the workout and saves completed reps. A completed hands-free workout saves automatically and speaks the total. An approved timed finish ends at its deadline with the actual reps counted.

**Voice and gesture controls** are available when starting hands-free with voice guidance on. Hold one clear gesture for about a second. A V sign starts a check-in, thumbs up resumes a paused set or skips rest, and a clear thumbs down with the thumb extending below your curled fingers stops locally, even during playback or recording. Release between commands. Gestures never approve proposed workout changes. Detection depends on framing and lighting. You can stop moving at any time.

**Standard check-ins.** Listening lasts up to eight seconds after each spoken question and closes early after a pause in speech. The mic is off while counting and during playback. Voice commands only work during a reply window and require transcription. Detected sound, including background noise, goes to Saaras. Silence sends nothing and leaves counting paused. For 45 seconds you can resume using camera shortcuts, then the camera turns off. Forma requests a screen wake lock when supported. **Turn off hands-free**, muting, switching apps, opening Settings or reloading cancels the active conversation. Camera or microphone permissions granted later cannot restart it.

The [voice planner](src/voicePlan.ts) considers the first eligible unfinished exercise in the current round. It uses the median of the last three uninterrupted camera rep intervals for that exercise, rounded up with a four-second minimum. Other movements use four seconds. It budgets up to 60 seconds of active work and includes requested rest. A spoken time limit starts when recording starts. Forma reserves 15 seconds for review and checks the real clock again on approval. An expired offer requires a new decision. **Adjust workout** still supports a longer, multi-exercise finish.

## Change a workout mid-set

1. Start a workout, begin the set and log four reps. Try reloading. The same session reopens paused with the camera, microphone and voice guidance off. Choose **Resume** or end the workout to save a partial session. If you go home and start another workout, Forma offers to resume or save the earlier reps first.
2. Select **Adjust workout**. Choose **Speak to Forma** and tap again to send, or type “ఇంకా 90 seconds మాత్రమే, jumping వద్దు.” Try “Standing only” next. With no network, use **90 sec**, **Quiet** or **Rest 30 sec**.
3. Review the proposed finish. It uses only unfinished exercises from this round. A new time limit starts at recording or text submission. Speech processing, review and scheduled rests all use that budget. If the proposal expires, recalculate it or end here. A correction without a new time keeps the original deadline.
4. Choose **Use this finish**. The set counter now shows the remaining work. The total still includes the earlier reps. Forma pauses when the limit runs out. You can end, adjust or rest without completing the original plan.
5. **Activity** distinguishes camera counts, manual entries, adjusted sessions and partial stops. After completing an adjustment, **Remember this finish** lets you save just the final routine as a backup. The original workout stays intact.

## See your movement

Choose **Use camera to count**. Use a side view for squats, hip hinges, push-ups, curls, rows and pulldowns. Face the camera for arm raises and overhead presses. The [motion tracker](src/motion.ts) estimates the angle of the selected joint in the image plane. The panel displays the last measured range and movement time alongside the median of the first three well-tracked reps of this set.

Two consecutive measured reps with substantially less motion or longer movement time can trigger a spoken check-in. After recovery, two new deviations are needed for the same warning. Losing the view, pausing, changing sets or logging a manual rep resets the comparison. Raw video, joint positions and movement samples stay out of storage.

For push-ups, a clearly visible straight supporting arm helps Forma distinguish a plank with a hand lift from a two-arm press. Very shallow movement may go uncounted. These comparisons describe what the camera saw. They do not establish fatigue, diagnose a condition or evaluate safe technique.

## Try the backup and comeback flow

1. **Tell Forma what changed.** Choose a coaching language. Tap the microphone to start and again to send, or type “I got home late. Everyone is asleep. I have five minutes and need a standing workout.” Try “Actually, just 90 seconds” as a follow-up. Check the limits and movements before starting.
2. **Review the proposed backup.** Choose **Review backup**. Edit the occasion, time available, quiet setting, standing preference and excluded exercises. Preview the instructions in your selected language and optionally play them. Quiet mode starts with spoken cues off and removes jumping jacks and high knees.
3. **Choose what to remember.** **Use once** leaves the saved backup alone. **Save backup** keeps one routine and its note in this browser. **Plan a backup** also works without a key. You can save an eligible completed session with **Remember what worked**. No note is required.
4. **Come back on your terms.** Use **Start backup** or start your normal workout. Activity distinguishes partial, regular and backup sessions. Only completed sessions linked to the saved routine and occasion count as successes. From the next calendar day **Coach me back** offers a return option. After a gap of at least two calendar days, the studio also shows a welcome with your last effort. No API calls happen just because you returned. **Rest today** pauses studio prompts until the next local day. You can undo it.
5. **Review your data.** Use the pencil beside the backup or **Settings** to edit or forget it. Forgetting removes its note and completion links while keeping workout totals. **Clear activity** removes the history separately.

## Earlier demos

[Checkpoint 2 · 15-second excerpt](docs/forma-checkpoint-2.mp4) · [Day 1 demo · 50 seconds](https://cdn.jsdelivr.net/gh/PrakyathReddy/forma-ai@9ea564c/docs/forma-day-1.mp4) · [Download MP4](docs/forma-day-1.mp4). This earlier demo uses synthetic English microphone input, a live Telugu response, two manually logged practice reps and a recap. Both clips predate the backup, comeback and in-session adjustment features.

## Run locally

Use Node.js 24 and npm. Installation downloads Google's Pose Landmarker Lite and Gesture Recognizer models, verifies their checksums and prepares the local WebAssembly files. Run `node assets.mjs` to update an existing install. Internet access is required for installation and Sarvam calls.

```sh
git clone https://github.com/PrakyathReddy/forma-ai.git
cd forma-ai
npm ci
cp .env.example .env
```

Set `SARVAM_API_KEY` in `.env` using your own [Indus key](https://indus.sarvam.ai/key-management). Keep it on the server. Never commit it or prefix it with `VITE_`. Start the studio with `npm run dev` and open [localhost](http://localhost:5180). Without a key the plan editor, timer, camera and activity history still work. Voice and AI requests use your Sarvam credits.

### Optional Google sign-in

You can use Forma as a guest. To enable sign-in locally, register [a Google Web client](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) in a development project with the origins `http://localhost` and `http://localhost:5180`. Set `GOOGLE_CLIENT_ID` to its public client ID and `VITE_GOOGLE_SIGN_IN=1` in your ignored `.env`, then restart the server. Use [localhost](http://localhost:5180/) for sign-in. The IP address `127.0.0.1` has separate browser storage. No client secret is needed.

Choose **Sign in** to load Google Identity Services. The server verifies the Google ID token and a single-use challenge, then issues an HttpOnly, same-site session cookie. Sessions last up to eight hours and end on sign-out. Restarting the local server also ends all local sessions. Select your initials to sign out.

Guest and signed-in profiles have separate plans, workout history and paused sessions in this browser. Signing in does not import guest workouts. Anyone with direct access to this browser’s local storage can read saved workouts. Use separate browser profiles on a shared device.

### Continue on another device

Sign in with the same Google account in both browsers. Select your initials and choose **Turn on sync** on each. This combines history including per-set weights and effort, the current plan and load targets, the backup plan and note, rest day and unfinished reps. Activity charts are calculated from the combined history. Language, voice settings, camera and microphone permissions, imagery, audio and joint measurements stay separate.

Changes save locally first. Sync checks after edits, during workouts, when returning to the app, after reconnecting and every 30 seconds while visible. For a handoff, pause the workout and return to Studio. Choose **Sync now** on the first device, then on the second, and choose **Resume workout**. Receiving a workout never starts the camera, microphone or timer. An already open session can queue changes offline until sign-in expires. A fresh sign-in requires a connection.

Each browser compares its last synced copy with both current versions. Different sessions combine by ID. For the same session, the furthest checkpoint wins and a logged workout closes the draft. Independent weight and effort edits merge. When both devices edit the same set field, change the same plan or start different workouts, the account menu lets you choose which version to keep. **Clear activity** removes synced history. **Turn off here** stops this browser. **Delete synced copy** removes the server data and stops already synced devices when they reconnect. Local copies remain.

For local development, two independent browser profiles on [localhost](http://localhost:5180/) share a private SQLite database at `~/.forma-ai/workouts.sqlite`. The server listens on loopback. The live site and local development have separate Google clients and storage. The hosted version uses a separate DynamoDB table with seven days of recovery backups. Snapshots have a 1 MiB JSON limit and a 399 KiB compressed limit. Oversize snapshots are rejected without trimming local history.

## Try a session

1. Choose a coaching language in the top bar. This sets the language for replies and spoken workout cues.
2. Tap the microphone and say “Give me a five-minute standing workout without jumping.” Tap again to send. You can also type. Review the suggestion, then choose **Use this workout** or **Edit plan**.
3. Choose **Start hands-free workout**. Frame your body from the indicated angle, wait for the spoken question and say “yes” when listening starts. Start in the neutral position, move through a comfortable range and return. A brief pause at each end helps the tracker. Use manual controls if a rep is missed.
4. Rest between sets. **Log all** credits the full set, including reps already detected. At the end, choose **Get Sarvam recap** for a spoken summary or review local history under **Activity**.

## How the coach works

| Capability | Implementation |
| --- | --- |
| Cue follow-ups | Forma recognizes [direct questions](src/evidenceVoice.ts) locally. For a follow-up like “Why does that matter?”, [Token Factory with Gemma 4](explain.mjs) classifies the question. [Forma selects the explanation](src/cueEvidence.ts) from the measured rep on the device. |
| Post-workout set logging | [Dictate](dictate.mjs) extracts explicit total kg and effort into structured fields. An independent spoken confirmation commits the values. |
| Interruptible pauses | [Voice Agents](src/VoiceAgentStream.ts) uses a [server-signed session](voice-agent.mjs) for an opt-in conversation. Gesture stops remain local. |
| Import | [Document AI](document.mjs) extracts an exercise table from a JPEG, PNG or simple PDF into an editable preview. |
| Narrated guides | [Content Studio dubbing](scripts/dub-guides.mjs) produces Telugu and Hindi speech and captions from English guides using a preset voice. [Guide playback](src/GuideAudio.tsx) uses the [prepared clips](public/coaching). |
| Session preparation | [Cowork managed agent](cowork.mjs) suggests a setup order. Forma checks every exercise ID and keeps the original weights, rounds and reps. |
| Mixed-language speech | [Saaras v4](https://docs.sarvam.ai/api/getting-started/building-for-india) in `codemix` mode transcribes short voice clips with automatic language detection. |
| Break or finish | [Sarvam Prism](https://docs.sarvam.ai/api/token-factory/models/sarvam-prism) helps distinguish “I’d like a breather before the next set” from “ఈ రోజుకి ఇంతే చాలు” (enough for today). Direct stop commands take priority locally. [Try both replies](docs/validation.md#break-or-finish). |
| Dialogue and planning | [Sarvam 105B Conversations](https://docs.sarvam.ai/api/getting-started/welcome) interprets obstacles and changes, extracts time and movement constraints, and handles workout planning, questions and optional recaps. |
| Backup and return | [The local planner](src/backup.ts) filters the routine and fits the remaining movements within a 15–900 second budget. If none fit, it can offer arm raises when permitted. Spoken plan confirmations use checked times and recorded completion counts. |
| Translated instructions | [Mayura v1](https://docs.sarvam.ai/api/getting-started/building-for-india) translates the checked sequence on request. If the ordered digits differ, Forma tries Sarvam Translate v1 and withholds output if the check still fails. This checks numbers only. |
| Speech | [Bulbul v4 Flash](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/overview) speaks coach replies, instructions, exercise cues, pace reminders and recaps. |
| Movement | [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/web_js) tracks 53 exercises in the browser. Fifty support live form analysis. Manual controls work without a camera. |

Regular plans assume four seconds per rep and 30 seconds of rest between sets. Hands-free finishes can budget more time per rep using recent camera measurements. Actual pace, setup and pauses can change the duration. The camera cannot assess exercise safety. Counts depend on framing, visibility and pace. Stop if a movement hurts.

## Privacy and deployment

The two voice options are off by default, scoped to this visit and excluded from sync. An explicit live check-in can stream audio to Sarvam Voice Agents while the coach speaks, for up to 60 seconds. The exercise name is provided to the agent. The platform may retain call logs. If a transcript is missing, Saaras can recheck up to three short clips per conversation for stop, mute or pause commands. Automatic prompts and inactivity checks use the standard short reply windows. Dictate receives set details only in the voice logging flow. Selecting a file does not upload it until you agree to send it for review. Only submit workout pages you have permission to share.

Cowork receives exercise identifiers, names, camera views, equipment categories and your setup priority in a fresh conversation. It receives no weight amounts, rep targets, account data or history. Sarvam may retain the conversation. The exercise guide uses prerecorded speech from fixed scripts.

Video stays on the device. Plans, the optional backup and note, preferences, rest day and activity history live in this browser. Anyone using the same browser profile can see them. Avoid sensitive details in the note.

During a workout, Forma saves an unfinished plan, time limit, progress and counts in this browser. A successful save clears that snapshot. If Activity cannot save, choose **Retry save** after freeing space. If recovery storage is also unavailable, keep the tab open. A disconnected microphone cancels the current recording. The in-session interpreter receives your question and the current exercise ID for intent classification. The server validates restrictions and the browser checks the remaining work. Spoken prompts send their text to Bulbul.

Weekly reviews use two weeks of aggregate counts and current exercise highlights. They exclude load, effort, measurements and personal notes. Library translations use a known catalogue name and common mistake. Studio coach requests send the request, selected language, current routine and any relevant saved or proposed backup, note, restrictions and completion count via the Forma API to Sarvam. **Coach me back** adds the calendar gap and last session type, completion status and rep total. Recaps use the selected session summary and routine. Translated previews use generated exercise instructions. Voice input sends the clip and speech playback sends text. Forma does not save recordings or transcripts to disk.

The development server listens only on the local computer. On the hosted site, CloudFront serves the web app and signs same-origin API requests to a private Lambda function URL. The Sarvam key lives in an encrypted Parameter Store entry. A spending check and expiring per-address and site-wide request counters limit public API use. The counters use a daily hash of the viewer address. Browser storage is separate for localhost and the public site.

## Update the hosted site

For a hosted build with sign-in, use a separate Google Web client for `https://forma.beyondmatter.ai`. Set `VITE_GOOGLE_SIGN_IN=1` when building and supply `GOOGLE_WEB_CLIENT_ID` in the release environment. This enables the hosted auth routes, secure host-only cookies and a DynamoDB session table with automatic cleanup. The table stores expiring challenges, sign-in counters and session records with a profile identifier, display name and email. Credentials and raw session tokens are never stored in the table. For a guest-only deployment, build with `VITE_GOOGLE_SIGN_IN=0` and leave the website client ID unset.

With the deployment account configured and Python 3 with boto3 available, run the local checks and build a fresh production bundle. Run `python3 -B hosting/release.py` to update the existing Forma stack and refresh changed files. This publishes the local build. The release excludes project secrets and serves only the browser files under the private bucket’s `site/` prefix. Verify the homepage, camera model loading and an API response over HTTPS after each update.

## Verification

- `node tests/training-browser.mjs` exercises per-set logging, a weekly review outage and retry, explicit plan updates, camera summaries across a mid-set reload, and deletion. Use a running local server. The full browser suite also runs these tests, the 3D map and the exercise library. Camera motion and service responses are simulated in these repeatable tests.

- `npm test` checks planning, time limits, memory, calendar gaps, translation verification, coach responses and pose tracking.
- With the local app running, `node tests/profile-browser.mjs --all` simulates five reps per strength exercise, including replay and local history. Run without `--all` for one profile per family.
- `npm run test:benchmark` rescores the [43 saved replays](docs/benchmark.md) offline. The report includes missed reps, extra detections and zero-rep controls. Running the detector again requires local clips.
- `node tests/live-camera-replay.mjs /path/to/clips` runs the [live-speed camera check](docs/benchmark.md#live-speed-replay) with the real browser models and four local recordings. It uses an isolated, silent guest session.
- `npm run test:calibration` scores the [calibrated counter’s saved detections](docs/benchmark.md#camera-calibration) offline. With the development server running, add `-- /path/to/clips` to rerun the detector.
- With `npm run dev` running, `npm run test:video -- pushup /path/to/clip.mp4 3 12 5` checks for five reps between 3 and 12 seconds in a local video. See [replay results and limitations](docs/validation.md#movement-replays).
- **Optional paid test** — `npm run test:live-languages` checks synthetic speech, time and movement constraints and translated instructions in all ten Indian languages through the local server.
- `npm run build && npm start` runs the production bundle locally.
- `VITE_GOOGLE_SIGN_IN=1 npm run build && node tests/auth-browser.mjs` checks sign-in and two-device sync with independent browser contexts, temporary test identities, a local session server and SQLite. It does not use a Google account.
- With the server running and Google Chrome installed, run `npm run test:browser` in a second terminal. It checks desktop and mobile flows, simulated camera startup, synthetic squat and push-up landmarks, reload recovery, consent, corrections, time limits, microphone cancellation, quiet sessions and a simulated return using isolated browser profiles and local fixtures. The hands-free tests exercise real browser playback and recording with synthetic input, including silence, refusal of microphone access, stale replies and immediate stop handling.
- **Optional paid test** — `npm run test:live-hands-free` runs a Telugu conversation with live Bulbul, Saaras and Sarvam 105B. Synthetic microphone audio and eight simulated camera reps trigger the check-in. The test checks the time budget, spoken approval, remaining reps and a single saved session. It does not measure physical camera accuracy or recognition in a noisy gym.
- **Optional paid test** — `npm run test:sarvam` uses your configured Sarvam key through the running server. It synthesizes a Telugu request, injects it into a test microphone, checks a spoken request and a typed correction, requests a translated preview, logs manual reps and advances the test date. Model outputs can vary. This does not test physical camera accuracy or long-term user retention.
- **Optional paid test** — `npm run test:live-adjust` logs four manual reps, reloads, sends synthetic Telugu speech through the test microphone, checks a standing-only correction and requests a spoken Telugu overview of the shorter finish. Use a real camera separately to evaluate recognition in your own environment.

Built with React, TypeScript, Vite, Express and the Sarvam JavaScript SDK. [Visual asset notes](docs/visuals.md).
