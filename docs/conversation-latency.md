# Conversation latency in a live workout

[Turn measurements](conversation-latency.csv) · [Browser test](../tests/voice-latency.mjs)

The same synthetic English audio went through the hosted hand workout before (1a96b49) and after (9da2777) the changes. Both runs used Chrome on one Mac, the default Shubh voice, a simulated camera and live Sarvam services. The hand stayed open, so the expected workout answers were five remaining, zero completed and no next set. The baseline informed tuning. A separate set of ten new turns tested the release without further tuning.

| Sample | Starts | Median ms | p95 ms | Below 700 ms | Early starts |
| --- | ---: | ---: | ---: | ---: | ---: |
| Before | 22/30 | 3,719.0 | 4,365 | 0/30 | 0 |
| After | 29/30 | 931 | 1,600 | 9/30 | 0 |
| After · general questions | 14/15 | 1,038.0 | 1,600 | 0/15 | 0 |
| After · workout facts | 9/9 | 429 | 492 | 9/9 | 0 |
| After · split questions | 6/6 | 1,163.0 | 4,052 | 0/6 | 0 |
| New prompts | 9/10 | 1,467 | 4,258 | 0/10 | 1 |

## Where the time went

Across the 19 matched release turns that used streamed playback, the median final user transcript arrived at 272 ms. The median first packet arrived at 652 ms. Audio above the 2% amplitude threshold arrived at a median of 999 ms. The median delay from that signal to estimated playback was 53 ms. 19 of those 19 signals arrived at or beyond the entire 700 ms budget. This measurement includes network and provider time and cannot isolate either.

Forma previously discarded some usable streaming answers and requested another answer and synthesis. Standalone knowledge questions now reuse the stream. For other requests, the browser can prepare a response after a final transcript while it waits for quiet. Only matching text can use that response. Stock clips for common set facts are selected locally and rechecked against the counter. The app still waits for at least 400 ms of detected quiet on complete streamed turns and allows 1,200 ms for recognized unfinished phrases. The measured release tested 168 combinations of partial transcripts, silence and transcript delay.

## Pauses and follow-up

All six matched split questions avoided early playback. Recognition still lost “warm up” in one question. In the new set, Forma started asking for clarification during a 750 ms pause after “What are the benefits of”. A follow-up revision expanded the pause suite to 252 cases, canceled pending replies when speech resumes and routed more technique questions to the stream. The table describes the measured builds before this follow-up. On the revised local build with live Sarvam, the same recording was transcribed in full at 450, 750 and 1,000 ms gaps. Estimated playback began 1,076, 1,017 and 1,128 ms after the speaker finished, respectively. Three replays cannot establish a general cutoff rate.

## Reading the measurements

Timing starts at the final synthetic input sample above 2% amplitude. Stream starts estimate the scheduled first audible sample, including browser-reported output latency. HTML starts use the playing event, which can precede audible speech. Mixed totals are playback proxies. We did not measure the physical speaker or a human speaking. A missing start after 4.5 seconds or a negative start counts as a miss. Medians and nearest-rank p95 cover observed nonnegative starts only. Starts can include clarification or incorrect answers. A stream packet can belong to a suppressed reply. See the stream start column to identify what played.

Some sessions overlapped. Network, provider load, caching, recognition and the small number of prompts limit generalization. These tests do not establish a service guarantee or performance in other languages.

## Reproducing the run

Use the fixture and host settings in [the voice guide](voice-agent.md#repeating-the-latency-check). The following commands consume Sarvam credits. Reuse the same private fixture folder across builds. Prompt indices and round numbers are zero-based. The first two suites form the matched comparison. Only run the third on the final build.

```sh
ROUNDS=2 node tests/voice-latency.mjs --live --novel
ROUNDS=1 node tests/voice-latency.mjs --live --second
ROUNDS=1 node tests/voice-latency.mjs --live --fresh
```
