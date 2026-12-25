# Forma AI

A voice coach for bodyweight workouts. Ask for a routine in the time you have, review the exercises, then use your camera to count reps while the coach speaks in your preferred language.

Built from scratch for the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon), **Hit the Gym** track.

[Watch the 50-second demo](https://raw.githubusercontent.com/PrakyathReddy/forma-ai/main/docs/forma-day-1.mp4) · [Download MP4](docs/forma-day-1.mp4)

The demo uses a synthetic English microphone input for a five-minute, no-jumping workout. It shows the live Sarvam response in Telugu, a plan you can edit, two manually logged practice reps and a spoken recap. The camera counter is optional and is not shown in this clip.

![Forma AI workout studio with a workout plan, voice coach and weekly activity](docs/studio.jpg)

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

1. Choose English, Telugu, Hindi, Tamil or Kannada in the top bar. This sets the language for replies and spoken workout cues. The interface is in English.
2. Tap the microphone and say “Give me a five-minute standing workout without jumping.” Tap again to send. You can also type. Review the suggestion, then choose **Use this workout** or **Edit plan**.
3. Choose **Start workout**. To try camera counting, select **Use camera to count** and frame your whole body from the indicated angle. Choose **Begin set**. Start in the neutral position, move through a comfortable range and return. A brief pause at each end helps the tracker. Use manual controls if a rep is missed.
4. Rest between sets. **Log all** credits the full set, including reps already detected. At the end, choose **Get Sarvam recap** for a spoken summary or review local history under **Activity**.

## How the coach works

| Feature | Implementation |
| --- | --- |
| Spoken requests | [Saaras v4](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/overview) transcribes short clips with automatic language detection. |
| Planning and recaps | [Sarvam 105B Conversations](https://docs.sarvam.ai/api/getting-started/welcome) returns a reply and, when requested, a structured workout. Forma checks movement IDs, reps and rounds before previewing a routine. |
| Voice guidance | [Bulbul v4 Flash](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/overview) speaks replies, exercise cues and pace reminders. |
| Movement | [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/web_js) runs in the browser. Stable changes in joint positions drive a rep counter for squats, push-ups, jacks, high knees, reverse lunges and arm raises. |

Duration estimates allow four seconds per rep and 30 seconds of rest between sets. The camera can prompt you to slow down on successive fast strength reps. It cannot judge exercise safety. Counts depend on framing, visibility and pace. Stop if a movement hurts.

## Privacy and deployment

Video frames stay in the browser. Forma stores the selected plan, preferences and session totals in local storage. Voice clips, prompts, plan context and speech text go through a local Express server to Sarvam. A requested recap sends the workout summary. Forma does not save audio or transcripts to disk. Use **Settings → Clear activity** to remove saved sessions.

The server listens on the local computer only. For public hosting, add access controls and per-user quotas and serve the app over HTTPS before exposing the paid API routes. The GitHub repository does not host a live service.

## Verification

- `npm test` checks pose transitions, tracking interruptions, plan validation and timing.
- `npm run build && npm start` runs the production bundle locally.
- With the server running and Google Chrome installed, run `npm run test:browser` in a second terminal. It checks desktop and mobile layouts, simulated camera startup, a manual workout and saved history without calling Sarvam. Real movement accuracy needs a physical camera test.

Built with React, TypeScript, Vite, Express and the Sarvam JavaScript SDK. [Visual asset notes](docs/visuals.md).
