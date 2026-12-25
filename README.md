# Forma AI

A voice coach that remembers the workout that fit a difficult day. Tell Forma what changed, review a shorter option and choose what to keep for next time. Your regular workout stays in place.

Built from scratch for the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon), **Hit the Gym** track.

![Forma workout studio with a saved backup for late workdays](docs/studio.jpg)

## Try the backup and comeback flow

1. **Tell Forma what changed.** Choose a coaching language. Tap the microphone to start and again to send, or type “I got home late. Everyone is asleep. I have five minutes and need a standing workout.” Try “Actually, just 90 seconds” as a follow-up. Check the limits and movements before starting.
2. **Review the proposed backup.** Choose **Review backup**. Edit the occasion, time available, quiet setting, standing preference and excluded exercises. Preview the instructions in your selected language and optionally play them. Quiet mode starts with spoken cues off and removes jumping jacks and high knees.
3. **Choose what to remember.** **Use once** leaves the saved backup alone. **Save backup** keeps one routine and its note in this browser. **Plan a backup** also works without a key. You can save an eligible completed session with **Remember what worked**. No note is required.
4. **Come back on your terms.** Use **Start backup** or start your normal workout. Activity distinguishes partial, regular and backup sessions. Only completed sessions linked to the saved routine and occasion count as successes. From the next calendar day **Coach me back** offers a return option. After a gap of at least two calendar days, the studio also shows a welcome with your last effort. No API calls happen just because you returned. **Rest today** pauses studio prompts until the next local day. You can undo it.
5. **Review your data.** Use the pencil beside the backup or **Settings** to edit or forget it. Forgetting removes its note and completion links while keeping workout totals. **Clear activity** removes the history separately.

The interface is in English. Voice coaching supports English, Telugu, Hindi, Tamil and Kannada.

[Day 1 demo · 50 seconds](https://cdn.jsdelivr.net/gh/PrakyathReddy/forma-ai@9ea564c/docs/forma-day-1.mp4) · [Download MP4](docs/forma-day-1.mp4). This earlier demo uses synthetic English microphone input, a live Telugu response, two manually logged practice reps and a recap. It predates the backup and comeback features.

## Run locally

Use Node.js 24 and npm. Installation downloads Google's Pose Landmarker Lite model, verifies its checksum and prepares the local WebAssembly files. Internet access is required for installation and Sarvam calls.

```sh
git clone https://github.com/PrakyathReddy/forma-ai.git
cd forma-ai
npm ci
cp .env.example .env
```

Set `SARVAM_API_KEY` in `.env` using your own [Indus key](https://indus.sarvam.ai/key-management). Keep it on the server. Never commit it or prefix it with `VITE_`. Start the studio with `npm run dev` and open [localhost](http://127.0.0.1:5180). Without a key the plan editor, timer, camera and activity history still work. Voice and AI requests use your Sarvam credits.

## Try a session

1. Choose English, Telugu, Hindi, Tamil or Kannada in the top bar. This sets the language for replies and spoken workout cues.
2. Tap the microphone and say “Give me a five-minute standing workout without jumping.” Tap again to send. You can also type. Review the suggestion, then choose **Use this workout** or **Edit plan**.
3. Choose **Start workout**. To try camera counting, select **Use camera to count** and frame your whole body from the indicated angle. Choose **Begin set**. Start in the neutral position, move through a comfortable range and return. A brief pause at each end helps the tracker. Use manual controls if a rep is missed.
4. Rest between sets. **Log all** credits the full set, including reps already detected. At the end, choose **Get Sarvam recap** for a spoken summary or review local history under **Activity**.

## How the coach works

| Capability | Implementation |
| --- | --- |
| Mixed-language speech | [Saaras v4](https://docs.sarvam.ai/api/getting-started/building-for-india) in `codemix` mode transcribes short voice clips with automatic language detection. |
| Dialogue and planning | [Sarvam 105B Conversations](https://docs.sarvam.ai/api/getting-started/welcome) interprets obstacles and changes, extracts time and movement constraints, and handles workout planning, questions and optional recaps. |
| Backup and return | [The local planner](src/backup.ts) filters the routine and fits the remaining movements within a 15–900 second budget. If none fit, it can offer arm raises when permitted. Spoken plan confirmations use checked times and recorded completion counts. |
| Translated instructions | [Mayura v1](https://docs.sarvam.ai/api/getting-started/building-for-india) translates the checked sequence on request. If the ordered digits differ, Forma tries Sarvam Translate v1 and withholds output if the check still fails. This checks numbers only. |
| Speech | [Bulbul v4 Flash](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/overview) speaks coach replies, instructions, exercise cues, pace reminders and recaps. |
| Movement | [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/web_js) tracks six exercises in the browser. Manual controls work without a camera. |

Estimates assume four seconds per rep and 30 seconds of rest between sets. Actual pace, setup and pauses can change the duration. The camera cannot assess exercise safety. Counts depend on framing, visibility and pace. Stop if a movement hurts.

## Privacy and deployment

Video stays on the device. Plans, the optional backup and note, preferences, rest day and activity history live in this browser. Anyone using the same browser profile can see them. Avoid sensitive details in the note.

Coach requests send the request, selected language, current routine and any relevant saved or proposed backup, note, restrictions and completion count via the local server to Sarvam. **Coach me back** adds the calendar gap and last session type, completion status and rep total. Recaps use the selected session summary and routine. Translated previews use generated exercise instructions. Voice input sends the clip and speech playback sends text. Forma does not save recordings or transcripts to disk.

The server listens on the local computer only. Add access controls, quotas and HTTPS before exposing paid API routes publicly. GitHub hosts the code and demo.

## Verification

- `npm test` checks planning, time limits, memory, calendar gaps, translation verification, coach responses and pose tracking.
- `npm run build && npm start` runs the production bundle locally.
- With the server running and Google Chrome installed, run `npm run test:browser` in a second terminal. It checks desktop and mobile flows, simulated camera startup, activity, consent, corrections, quiet sessions and a simulated return using isolated browser profiles and local fixtures.
- **Optional paid test** — `npm run test:sarvam` uses your configured Sarvam key through the running server. It synthesizes a Telugu request, injects it into a test microphone, checks a spoken request and a typed correction, requests a translated preview, logs manual reps and advances the test date. Model outputs can vary. This does not test physical camera accuracy or long-term user retention.

Built with React, TypeScript, Vite, Express and the Sarvam JavaScript SDK. [Visual asset notes](docs/visuals.md).
