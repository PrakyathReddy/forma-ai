# Dedicated Shubh speech stream

[Turn timings](speech-stream.csv) · [Test harness](../tests/voice-latency.mjs) · [Earlier measurements](upstream-latency.md)

Forma sends the same agent answer to [Bulbul v4 Flash HTTP streaming](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/best-practices) with the Shubh persona, 1.15 pace and 16 kHz linear PCM. The model generating the answer stays the same. Separate synthesis can change prosody. This path covers short English Shubh answers up to 240 characters with supported punctuation. Other voices, languages, long replies, local controls and measurements retain their usual handling.

When the final transcript looks complete, the browser can prepare the answer during the quiet window. Only a confirmed turn can play. The first stream with speech wins the turn. Subsequent chunks from the other source are ignored. Resumption cancels pending speech. The app keeps the 400 ms quiet threshold and the 1,200 ms guard for recognized unfinished clauses. These heuristics can miss natural pauses.

The dedicated path can incur extra Sarvam synthesis and AWS usage, even after cancellation. It backs off for five eligible turns after two losses or a request error. The existing agent can win immediately if the relay is slow. Once speech has started, a broken stream may truncate a reply. Forma avoids replaying it over the user.

The dedicated Lambda uses [AWS response streaming](https://docs.aws.amazon.com/lambda/latest/dg/config-rs-write-functions.html), the existing CloudFront origin checks, spending gate and shared request limits. Its role excludes workout tables, Google sessions and the Voice Agents key. It accepts only answer text. The subscription key stays server-side. The route sets no-store and does not log audio or answer text.

## Browser results

| Trial | Starts | Median ms | Slowest ms | Below 700 ms | Early |
| --- | ---: | ---: | ---: | ---: | ---: |
| previous | 10/10 | 1190 | 2401 | 0 | 0 |
| early A | 10/10 | 788.5 | 1450 | 2 | 0 |
| early B | 10/10 | 896.5 | 1571 | 1 | 0 |
| local A | 10/10 | 997.5 | 1522 | 2 | 0 |
| local B | 10/10 | 797 | 1422 | 1 | 0 |
| hosted A | 8/10 | 1024.5 | 1681 | 0 | 0 |

A uses `--unseen`, B uses `--holdout`. Both are existing English test sets of general questions with a follow-up and two split turns. Previous is the local A run on 7e19a31. Early A and B tested preparation after the quiet window. Local and hosted runs use the final code with preparation during quiet. Some local runs overlapped. The repeated recordings are regression checks, not independent human trials.

On the final local build, 16 of 20 turns used dedicated speech. For those turns the median from agent answer text to estimated playback was 247.5 ms. In local B, the recognized question about static versus dynamic stretching lost the first comparison term and the coach asked for clarification. A clarification counts as a start. The tests cannot establish conversational quality equivalence.

The hosted run hit Forma's per-viewer request cap. Both misses needed the separate contextual path. All eight playback starts used the original agent. After losing the first two races the relay backed off for five eligible turns. A separate hosted check confirmed nine chunks of PCM with first bytes at 5,322 ms. The relay returned a generic error on quota rejection during testing. The subsequent error-handling patch was verified with HTTP 400 for invalid input and HTTP 429 at the cap. This run does not establish a speedup in production.

Use the [earlier setup](conversation-latency.md) with `ROUNDS=1` and a private fixture directory. These calls use credits. Browser timing starts at the final synthetic input sample above 2% amplitude. A stream start estimates the first sample above that threshold with scheduling and reported output delay. Clip playback uses the HTML playing event, which may precede speech. The harness compares scheduled PCM with agent packets to identify the winner on final builds. Headers are not necessarily audible. A blank timing can mean a suppressed or canceled response. Negative starts or no start within the observation window count as misses. Medians use nonnegative starts only. No human microphone or physical speaker was measured.
