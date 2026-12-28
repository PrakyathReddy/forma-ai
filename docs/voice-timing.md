# Forma voice timing · 28 December 2026

The benchmark uses Chrome on one Mac, a simulated camera and English Bulbul speech with the live Sarvam agent on the [hosted hand workout](https://forma.beyondmatter.ai/?test=hand). Sessions reused the same synthetic audio files. No physical microphone or speaker was measured.

[Individual measurements](voice-timing.csv) · [Test runner](../tests/voice-latency.mjs) · [Reproduction instructions](voice-agent.md#repeating-the-latency-check)

| Scenario | Build | Starts / attempts | Median ms | p95 ms | Under 700 ms |
| --- | --- | ---: | ---: | ---: | ---: |
| Open question | Baseline | 24/24 | 750.5 | 1278 | 9/24 |
| Mid-sentence pause | Baseline | 5/6 | 907 | 1026 | 1/6 |
| Open question | Updated | 24/24 | 744.5 | 941 | 10/24 |
| Mid-sentence pause | Updated | 6/6 | 834 | 905 | 0/6 |
| Rep count | Baseline | 8/8 | 1745 | 4159 | 0/8 |
| Rep count | First attempt | 8/8 | 2152.5 | 2362 | 0/8 |
| Rep count | Updated | 16/16 | 419 | 569 | 16/16 |

The median time to start rep-count playback fell from 1,745 ms to 419 ms (76%). All 16 final checks started within 569 ms. The open-question median moved by only 6 ms. In 11 of 24 updated open questions, the first above-threshold speech arrived at the browser at or after 700 ms. The median gap between arrival and estimated playback was 54 ms. This test cannot separate network delay from provider processing.

All six updated split questions had a playback start after the last input sample. No early starts were measured. The small sample covers two sentence patterns.

The baseline was [5763f00](https://github.com/PrakyathReddy/forma-ai/commit/5763f00). The [first client update](https://github.com/PrakyathReddy/forma-ai/commit/3bc2a64) included 8 ms microphone packets, more time for unfinished questions and an early fetch for a matching Sarvam count recording. That fetch timed out at 650 ms and could cause a second request. The [follow-up](https://github.com/PrakyathReddy/forma-ai/commit/a01842b) lets the download run during the welcome and limits additional waiting after the question. Updated count trials ran on the follow-up. The updated English streaming trials spanned both builds, which shared the same English streaming behavior.

- **Rep counts.** Four questions repeated twice per session, with three reps remaining. One baseline session, one unsuccessful optimization and two final sessions. The endpoint is the HTML audio playing event. The final trials also checked the displayed answer. Counts use measured set state and an existing Sarvam voice clip. They do not measure generation of new answers.
- **Open questions.** Eight exercise questions per session, rotated across three sessions per condition. The endpoint is the first scheduled sample over 2% amplitude plus reported browser audio latency. The signal arrival column records when a matching above-threshold audio packet reached the updated client. The baseline did not log that field.
- **Pauses.** Two additional split questions per session with 450, 750 or 1,000 ms of silence. Each split question appears once at each duration. A blank playback time is a miss within the 4.5-second observation window. Medians and nearest-rank p95 use observed starts. Every attempt counts toward the under-700 rate. A separate [deterministic test](../tests/liveSetStream.test.mjs) covers 112 combinations of fragments, transcript delays and pauses using simulated events.

These are sequential runs on a single setup with some overlapping sessions. Repetition, changing network conditions, service load and warm caches limit generalization. Small-sample p95 can equal the maximum. The test measures playback timing and flags interruptions. It cannot establish conversational accuracy, how people experience interruptions, or a latency guarantee.
