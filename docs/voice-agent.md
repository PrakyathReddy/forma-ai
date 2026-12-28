# Interruptible live coaching

In Settings, enable **Live conversation** for this visit. Start hands-free and deliberately hold up a V during the set. Counting pauses. Speak while the microphone indicator is on, including while the agent is speaking. Say “resume” to resume the current set, “stop” to end the workout, or “stop listening” to switch voice off. The camera stop gesture and on-screen controls remain important because spoken stop depends on the service hearing the words and returning the transcript.

A session ends after at most one minute or the remaining workout time, whichever runs out first. Silence never implies consent. Backgrounding the tab closes the microphone and socket. Standard reply windows remain available without configuring an agent.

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

Only an opt-in conversation sends audio, the selected language and the current catalogue exercise name. Forma keeps camera images, measurements, weight, history and account identity out of the agent's initial context. The service can keep call logs and transcripts according to its workspace policy. The web app keeps only the current conversation in memory. A measured-rep question can leave the live conversation and pass the user's question to Forma's standard voice coach, which has access to the latest local observation. This releases the streaming microphone before a normal check-in can begin. Agent replies never authorize changes.

## Local verification

Run `node --test tests/voice-agent.test.mjs` for signing, privacy and local command checks. With the dev server running, use `node tests/voice-agent-browser.mjs` for a synthetic camera, a generated microphone stream and simulated Sarvam packets. Add `--live` to use credits for synthetic speech and a real private Voice Agents web session. Neither test uses the computer's camera or microphone. Set `FORMA_URL` to the local origin if using a different port. Physical-device echo, noise, accents, multilingual accuracy and recovery on a weak connection need separate evaluation.

### Initial browser findings

In a local Chrome test, one simulated push-up and a V gesture opened a real signed session. A synthetic “Stop the workout now” as the first utterance after the opening greeting produced a user transcript and ended the session. The socket and both test microphone tracks closed. In a separate test, a synthetic encouragement request followed by a spoken stop during the reply produced only one user transcript before timeout. That result alone does not identify the cause. Keep the manual stop and gesture controls available. These checks use scripted motion and speech and do not establish real-world command recognition rates.

### Missed speech and stop controls

During an opted-in conversation, [the interruption check](../src/interruptGuard.ts) holds a rolling buffer of up to five seconds in memory. When it detects a short utterance followed by about a second of quiet without a user transcript, it can send that clip to Saaras. There are at most three rechecks per conversation. A reply can only stop, pause or mute. A delivered transcript or session closure cancels pending checks. If speech recognition fails without an agent transcript or another pending check, the app closes the microphone and keeps the set paused. It allows up to eight seconds for a recheck. Continuous noise, a long utterance or an unavailable connection can still prevent detection.

Use `node tests/voice-agent-browser.mjs` with `--gesture`, `--handoff`, `--handoff-wide` or `--missed-transcript` to exercise each recovery path separately. The wide push-up case checks that counts remain available outside the five form-specific profiles. The missed-transcript simulation ended the workout through the independent check. A subsequent live run received a stop transcript and closed the socket and microphones. The separate `--live --stop-first` variant tests a stop after the greeting. Use `--outage` for a simulated double failure. Use `--missed-transcript --live-recovery` to suppress the simulated agent transcript and check a synthetic spoken stop against real Saaras. The live variants use credits.

In a local production build, the private agent returned the first request for encouragement and missed the second stop transcript. The independent check ended the workout and the browser released both microphone tracks. We also withheld the agent transcript on purpose. A first live recovery check timed out. Later calls to Saaras returned a stop in approximately 1.4 and 3.9 seconds after sending the clip. The timeout cause was not isolated. The eight-second recheck budget leaves more room for network variation. A simulated outage of both paths kept one counted rep, ended listening and left the set paused.
