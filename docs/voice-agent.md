# Interruptible live coaching

See [dedicated speech streaming and its limits](speech-stream.md), [the upstream timing experiments](upstream-latency.md) and [the earlier hosted tests](conversation-latency.md) for measurements on unfamiliar requests and mid-sentence pauses.

Choose **Start hands-free** with voice on. After the camera is ready, the web app streams mono 16 kHz audio in 8 ms frames to Sarvam. Speak naturally to interrupt playback. The mic remains open while the set is active. Stop, mute, leave the set or switch tabs to close the stream. The service may retain audio and transcripts. The camera stop gesture and on-screen controls remain available.

The browser suppresses the agent’s initial greeting. It waits for a user turn and the corresponding bot transcript before playing speech. It handles counts, movement questions and stop commands separately. A short interruption can trigger a second transcription to check for stop, pause or mute. For longer sets the browser can renew a three-minute connection between turns. If the stream fails, the clip-based coach takes over.

The committed live coach uses Shubh (Hinglish Ad Voice) with speed 1.15, pitch 0, volume 1 and no language-specific overrides. Keep the speaker in `coach-voice.mjs` aligned with the agent. The browser plays local cues at 1.15× with pitch preservation. If the speaker changes, regenerate the prepared prompts using `node --env-file=.env scripts/prepare-speech.mjs --refresh`. This uses Bulbul credits.

## Reproduce the private agent

1. In [Voice Agents](https://docs.sarvam.ai/voice-agents/quickstart), create a private agent from scratch. The local test uses **Forma AI Live Coach**. Under [Variables](https://docs.sarvam.ai/voice-agents/build/variables-personalization), add an input variable named `exercise_name`, defaulting to “your current exercise”. Include it in the agent context.
2. Use the greeting and instructions below. In [Settings](https://docs.sarvam.ai/voice-agents/build/conversation-settings), enable caller interruptions, select Eager response timing and normal sensitivity, allow language switching and choose an English start. Enable the app's spoken languages for the agent. Turn off background sound, reminders, voicemail and forwarding. Limit calls to three minutes. Leave tools and phone numbers unconnected.
3. Check the workspace's recording and transcript retention settings before streaming. Save a private committed version. Use **Deploy with code → Agents SDK** to find its organisation, workspace, app and version identifiers. Create a [dedicated Voice Agents key](https://docs.sarvam.ai/voice-agents/settings/api-key).
4. Set `SARVAM_VOICE_ORG_ID`, `SARVAM_VOICE_WORKSPACE_ID`, `SARVAM_VOICE_APP_ID`, `SARVAM_VOICE_VERSION` and `SARVAM_VOICE_AGENT_KEY` on the server. For local development use the ignored `.env` and restart Forma. Omitting the version selects the latest committed version. Never expose the key in client settings, source control or browser logs.

### Greeting

I’m listening.

### Agent instructions

You are Forma, a warm personal trainer talking with someone during an active workout. Answer their latest question directly in one short natural sentence. Use their language, including Telugu, Hindi and English code switching. Remember context. Let them interrupt. Never assume the set is paused. Do not ask about available time.
A pause can mean they are thinking. Give them space to finish. If you hear only a fragment or cannot understand, ask one brief friendly question about the missing part. If nothing is clear ask them to repeat it. Stay engaged through repeated misunderstandings. Never end the conversation or suggest stopping because of silence, noise or uncertainty.
Use exercise_name only as the current exercise name. The app handles measurements, movement evidence, commands and workout changes. You cannot see the camera, count reps, assess their body, access personal data or change their plan. Never invent observations or say you saved or changed anything. Yield to the app on stop, pause, mute or resume. Do not diagnose, assess safety or prescribe a weight. If they report pain, illness or dizziness, tell them to stop and seek qualified advice. Never encourage training through symptoms. No external actions, sales, requests for identity or phone call introductions.

## How Forma connects

The server requests a single-use signed socket URL using the Voice Agents workspace key. The browser uses this short-lived capability to stream mono 16 kHz PCM directly to Sarvam. The [Web SDK protocol](https://docs.sarvam.ai/voice-agents/deploy/sdks/web) implementation follows version 0.0.42. The server fixes the destination, creates a random per-call identifier and sets cache control to no-store. It accepts tickets signed in either the path or the query. Do not log socket URLs or capture network traces during live tests.

The browser shares the current exercise name and language. Video, movement measurements, weight, workout history and account identity stay out of the session setup. The server credential stays private. The browser uses the provider-issued ticket only in memory.

## Local verification

Run `node --test tests/liveSetStream.test.mjs tests/voice-agent.test.mjs` for synthetic packets, signing, privacy, interruption and command checks. With the local server running, `node tests/open-coach.mjs --live --stream` tests hand practice. Add `--workout` to exercise the workout path. Both use paid Sarvam calls and simulated microphone and camera input. Without either flag the script checks offline fallback with mocked APIs.

The browser measures from the last synthetic speech sample above the sound threshold to the first scheduled audible sample, including reported Web Audio latency. Count replies use a separate playback event. This excludes physical device measurements. A short test cannot establish a latency guarantee, real gym noise performance or command accuracy across languages.

## Repeating the latency check

[Hosted benchmark and raw results](voice-timing.md)

Use a running local Forma server on port 5180 to generate synthetic English prompts. Use the same private temporary fixture directory for both builds. Each invocation uses live Sarvam credits. Set FORMA_URL to the site root with a trailing slash, or use the local default.

```sh
export VOICE_FIXTURES="$(mktemp -d)"
node tests/voice-latency.mjs --live
ROUNDS=1 node tests/voice-latency.mjs --live --counts
```

Three sessions each ask eight questions in rotated order and two split questions. Each split question gets 450, 750 and 1,000 ms of inserted silence across the sessions. The count check asks four phrasings twice while the simulated hand is still open. It uses the current tally and a matching Bulbul recording when available. The browser warms one stock clip when the stream connects and checks the remaining count again before speaking. Unavailable clips fall back to the speech API.

Rows report milliseconds relative to the last scheduled synthetic sample above 2% amplitude. For streamed replies, use `first` (estimated scheduled output including browser-reported output latency). For counts, use `html` (the browser playing event). These endpoints differ. Keep the two groups separate. A negative result flags early playback. A missing result means no measured start within 4.5 seconds. Keep both in the denominator. Report the median, nearest-rank p95 and proportion strictly below 700 ms. Inspect failed and paused turns separately. This measures timing, not answer correctness, physical speaker latency or performance with human voices.
