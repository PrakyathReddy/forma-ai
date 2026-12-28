# Interruptible live coaching

Choose **Start hands-free** with voice on. After the camera is ready, the web app streams mono 16 kHz audio in 16 ms frames to Sarvam. Speak naturally to interrupt playback. The mic remains open while the set is active. Stop, mute, leave the set or switch tabs to close the stream. The service may retain audio and transcripts. The camera stop gesture and on-screen controls remain available.

The browser suppresses the agent’s original pause greeting. It waits for a user turn and the corresponding bot transcript before playing speech. It handles counts, movement questions and stop commands separately. A short interruption can trigger a second transcription to check for stop, pause or mute. For longer sets the browser can renew a one-minute connection between turns. If the stream fails, the clip-based coach takes over.

## Reproduce the private agent

1. In [Voice Agents](https://docs.sarvam.ai/voice-agents/quickstart), create a private agent from scratch. The local test uses **Forma AI Live Coach**. Under [Variables](https://docs.sarvam.ai/voice-agents/build/variables-personalization), add an input variable named `exercise_name`, defaulting to “your current exercise”. Include it in the agent context.
2. Use the greeting and instructions below. In [Settings](https://docs.sarvam.ai/voice-agents/build/conversation-settings), enable caller interruptions, use balanced response timing and normal sensitivity, allow language switching and choose an English start. Enable the app's spoken languages for the agent. Turn off background sound, reminders, voicemail and forwarding. Limit calls to one minute. Leave tools and phone numbers unconnected.
3. Check the workspace's recording and transcript retention settings before streaming. Save a private committed version. Use **Deploy with code → Agents SDK** to find its organisation, workspace, app and version identifiers. Create a [dedicated Voice Agents key](https://docs.sarvam.ai/voice-agents/settings/api-key).
4. Set `SARVAM_VOICE_ORG_ID`, `SARVAM_VOICE_WORKSPACE_ID`, `SARVAM_VOICE_APP_ID`, `SARVAM_VOICE_VERSION` and `SARVAM_VOICE_AGENT_KEY` on the server. For local development use the ignored `.env` and restart Forma. Omitting the version selects the latest committed version. Never expose the key in client settings, source control or browser logs.

### Greeting

Your set is paused. What would you like to ask?

### Agent instructions

You are Forma, a brief conversational guide for a person who has deliberately paused a workout. Address the person directly in their chosen language. Understand Hindi, Telugu and English code-switching. Reply in one short sentence at a time, then listen. Allow interruptions. Never monologue, introduce a phone call, sell anything or ask for identity.
Treat the input variable exercise_name as the name of the current exercise only. You do not have camera access, measurements, personal data, rep history or permission to edit the workout. Never make up a measurement, remaining count or observation. Do not give a diagnosis, judge safety, prescribe a weight or recommend training through symptoms. If they feel pain, unwell or dizzy, tell them to stop. For medical or injury queries defer to a qualified professional.
Help the person ask the in-app coach a question, understand the current exercise or stay encouraged. For an unclear request ask a short clarifying question. The app separately handles form questions, corrections and plan changes. Never say that you counted a rep, changed the workout or saved anything. Explain that the user can say resume to continue or stop to finish. Do not say those commands unless guidance is needed. If the user asks to stop, mute, pause or resume, yield immediately to the app. Do not take any external action.

## How Forma connects

The server requests a single-use signed socket URL using the Voice Agents workspace key. The browser uses this short-lived capability to stream mono 16 kHz PCM directly to Sarvam. The [Web SDK protocol](https://docs.sarvam.ai/voice-agents/deploy/sdks/web) implementation follows version 0.0.42. The server fixes the destination, creates a random per-call identifier and sets cache control to no-store. It accepts tickets signed in either the path or the query. Do not log socket URLs or capture network traces during live tests.

The browser shares the current exercise name and language. Video, movement measurements, weight, workout history and account identity stay out of the session setup. The server credential stays private. The browser uses the provider-issued ticket only in memory.

## Local verification

Run `node --test tests/liveSetStream.test.mjs tests/voice-agent.test.mjs` for synthetic packets, signing, privacy, interruption and command checks. With the local server running, `node tests/open-coach.mjs --live --stream` tests hand practice. Add `--workout` to exercise the workout path. Both use paid Sarvam calls and simulated microphone and camera input. Without either flag the script checks offline fallback with mocked APIs.

The browser measures from the last synthetic speech sample above the sound threshold to the first scheduled audible sample, including reported Web Audio latency. Count replies use a separate playback event. This excludes physical device measurements. A short test cannot establish a latency guarantee, real gym noise performance or command accuracy across languages.
