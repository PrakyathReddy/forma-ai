# Unfamiliar questions during a live set

[Timing data](upstream-latency.csv) · [Browser test](../tests/voice-latency.mjs) · [Earlier hosted results](conversation-latency.md)

We compared the local production bundle from 3f65b09 (localbase) with the new build (final) using the same ten recordings, including a follow-up and two mid-sentence pauses. These are development prompts. A separate ten-question holdout ran on an intermediate version before the final quality guard. The resample repeats the earlier fresh prompts, including three tracker lookups. The revised run preceded the final guard. Only localbase and final form the matched comparison.

| Trial | Starts | Median ms | Slowest start ms | Under 700 ms | Early |
| --- | ---: | ---: | ---: | ---: | ---: |
| small | 4/4 | 1053.5 | 1567 | 0 | 0 |
| large | 4/4 | 1381 | 2582 | 0 | 0 |
| localbase | 10/10 | 1386.5 | 1855 | 0 | 0 |
| revised | 10/10 | 1134 | 1762 | 0 | 0 |
| holdout | 10/10 | 1092.5 | 1940 | 1 | 0 |
| resample | 10/10 | 887.5 | 1113 | 4 | 0 |
| final | 10/10 | 1190 | 2401 | 0 | 0 |

On the 8 streamed final turns, the median time from the end of the question to agent answer text was 541 ms, to the first audio packet 675 ms, and to a signal above 2% amplitude 1055.5 ms. This includes provider and network time. An arriving packet can be silent.

## Experiments and limitations

- Small and large used 8 and 32 ms microphone packets respectively on the first four prompts of `--second`. The runs overlapped. The larger packets gave no clear benefit. Forma keeps 8 ms and the original 400 ms quiet window, extended to 1,200 ms for recognized unfinished clauses.
- We separately synthesized the first seven streamed answers from revised. The existing clip endpoint took a median of 865 ms to return the audio, compared with 619 ms from agent answer text to streamed speech signal. These were separate calls with different delivery methods. Forma keeps the stream.
- The coach now uses the live answer for more standalone explanations and context-dependent follow-ups. Requests involving the camera, workout changes and personal measurements still go through local controls or the contextual interpreter.
- Both follow-ups stayed on topic. In holdout, speech recognition dropped “a static stretch” after a 450 ms pause. The coach asked for clarification. This counts as a playback start and a missed answer. Another answer overgeneralized grip width. In revised, the agent claimed balance training “prevents injuries”. The final guard sends that wording for a second interpretation after the quiet window. It cannot verify every generated statement.
- English synthetic microphone input in Chrome on one Mac, simulated hand tracking and real Sarvam calls. Some sessions overlapped. Two hosted setup attempts timed out before any questions. The timing comparison uses local builds throughout. These small samples cannot establish quality equivalence, human interruption rates or production latency.
- The earlier benchmark explains timing conventions. Browser estimates use the first audible scheduled sample for streamed playback and the playing event for HTML audio. The latter can precede speech. Times are relative to the final synthetic input sample above 2% amplitude. An early transcript can be revised. Packet and text timings can include suppressed output. Only nonnegative starts within the observation window contribute to the median. No physical speaker was measured.

Run the browser test with the setup in [the earlier benchmark](conversation-latency.md), using `ROUNDS=1` and one of `--unseen` (matched), `--holdout` or `--fresh` (resample). Use a private fixture directory and expect real API charges.
