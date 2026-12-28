# Try the six Sarvam integrations locally

Start Forma with `npm run dev` and open [localhost](http://localhost:5180/). Follow the [setup in the README](../README.md) if this is a new checkout. Put private settings in the ignored `.env` file on the server. Restart after changing them. Leave browser camera and microphone permission prompts under your control.

## During a workout

In **Settings**, enable **Live conversation** and **Log sets by voice** for this visit. They work independently and reset on reload or account changes. Keep voice guidance on, choose **Start hands-free workout**, and follow the camera setup prompts.

- **Token Factory.** After Forma notices a repeated movement pattern, ask “Why does that matter?” or “How can I change it?” during a reply window. [Gemma 4](../explain.mjs) classifies the question. The browser selects words for the [observed movement](../src/cueExplanations.ts). It supplies counts from the workout. The model gets the question and language and cannot invent a measurement or edit a set. The five specific checks cover squats, push-ups, curls, Romanian deadlifts and overhead presses. Limited visibility can prevent a form answer.
- **Voice Agents.** Hold up a V and release it to pause and start a [private conversation](voice-agent.md). Wait for the mic indicator. Ask for encouragement, interrupt, or say “resume” or “stop”. A question such as “How many reps left?” ends the live stream and goes to the local coach. After its answer wait for **Listening** before responding. A thumbs-down gesture and on-screen controls remain available if speech is missed.
- **Dictate.** After a completed workout, say “Twelve and a half kilos, effort eight.” Give the total external load in kilograms and an effort from one to ten. Use “bodyweight” for zero. Listen to the readback and then confirm with “yes”, repeat both corrected values, skip a set, or stop. [Dictate](../dictate.mjs) proposes values. [A separate reply](../src/dictate.ts) confirms each save. Existing entries are skipped. A silent or interrupted reply leaves unconfirmed values out of the log.

## Before a workout

- **Document AI.** Open **Workout plan → Import plan**. Choose a clear JPEG, PNG or simple single-page PDF up to 3 MB. Remove personal details. Sending the file requires a separate action. [Check the extracted table](../src/DocumentPlan.tsx) against the original. Resolve uncertain values and replace or exclude exercises without camera support. Review up to nine distinct exercises, one to four shared rounds and one to thirty reps per exercise. Forma uses a 30-second rest between sets. A draft never replaces the plan automatically.
- **Content Studio.** Open the movement guide for any of the five exercises above and select **Listen to guide**. [English, Telugu and Hindi audio and captions](../public/coaching/) ship with the app. Bulbul generated the original English speech. Content Studio dubbed the two Indian languages with a preset voice and voice cloning disabled. Playback needs no microphone or model request.
- **Cowork.** Choose **Workout plan → Prepare setup**, select camera view or equipment and choose **Prepare with Cowork**. The [private agent](../cowork.mjs) receives exercise IDs, names, equipment categories, views and your priority. The server and browser check the suggested order. It must keep the first exercise, include every exercise exactly once and avoid increasing changes for your priority. Forma preserves weight amounts, reps and rounds. Check the preview and use **Use this order** only if the sequence suits your workout.

## Server configuration

- `SARVAM_API_KEY` enables model and document requests. Camera measurements stay in the browser. See [data handling](../public/privacy.html) before sharing a plan or voice clip.
- Follow the [Voice Agents setup](voice-agent.md) for the dedicated server key and pinned version. Ordinary short check-ins still work without a private voice agent.
- Set `SARVAM_COWORK_AGENT_ID` to the private station planner. On a new workspace, `node --env-file=.env scripts/setup-cowork.mjs --create-private` creates the draft, appends its ID to the local environment file, saves version one and activates it. Inspect any interrupted setup before using `--resume-private`. The script checks the draft identity and instructions first.
- If hosting separately, supply the non-secret agent identifiers and voice version when generating the stack. The hosted server expects the dedicated Voice Agents key in the secure parameter `/beyondmatter/forma/voice-agent`. Keep the private key out of build variables and browser code.

## Reproduce the checks

Run `npm test` and `npm run build`. With the local dev server and Chrome available, run `npm run test:browser` and `npm run test:products`. These use simulated services, movement and microphones. Product checks include a missing transcript, failure of both speech paths, gesture stop, switching back to measured coaching, microphone cleanup, consent and cancellation.

The following optional checks contact Sarvam and use credits. Inputs are synthetic. Use the local server with both private agents configured.

```sh
node --env-file=.env tests/products-live.mjs
node --env-file=.env tests/dictate-live.mjs
node --env-file=.env tests/document-live.mjs
node tests/voice-agent-browser.mjs --live
node tests/voice-agent-browser.mjs --missed-transcript --live-recovery
```

To regenerate the packaged guides, run `node --env-file=.env scripts/dub-guides.mjs squat pushup curl hinge press` with ffmpeg and ffprobe available. This starts paid dubbing jobs and replaces the guide assets. Existing assets are sufficient for testing.

In local service checks, Gemma classified English and Telugu follow-ups. Dictate extracted a corrected 12.5 kg, a Telugu 10 kg example and a zero-load set. Document AI read both rows of a synthetic two-exercise PDF. Cowork reduced camera switches from two to one in a four-exercise example. These are individual examples. They do not establish accuracy under real gym noise, accents, motion or complex document layouts.
