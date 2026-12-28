# What changed after the cue?

Research and implementation notes · 28 December 2026

A lifter doing curls hears a suggestion to slow the lowering phase. The next comparable rep takes longer to lower. Forma gives a double tick, shows the two measured durations, and stops repeating the cue. The lifter can later check the joint motion against the graph, including where the earlier rep finished. The comparison disappears when the evidence no longer supports it.

Try the [illustrated replay](https://forma.beyondmatter.ai/?demo=replay), or open **Studio → Live form coach → Compare two example reps**. Scrub the graph or choose **Turn**, then switch the earlier rep on and off. The preview uses animated guide coordinates and needs no camera, microphone or credentials.

## What we found on Instagram

We inspected public captions and sampled muted frames where available. The demos illustrate interfaces and coaching ideas. Edited clips cannot establish live latency, diagnostic validity or counting accuracy.

| Source | What the example shows | Decision for Forma |
| --- | --- | --- |
| [Langer Lifts](https://www.instagram.com/reel/DhcQ7YoRo2a/) | The original reference links phase timing, a movement graph and one coaching priority. | Preserve one focus and let the next rep test it. |
| [God of Prompt](https://www.instagram.com/reel/DgyMlNrHFlK/) | A filmed press, alignment lines, rep tabs and height and speed plots. It covers the same demonstration as Jey’s X post below. | Link the current joint, its path and time. Avoid treating reposts as independent demonstrations. |
| [Metric × Tim Griesser](https://www.instagram.com/reel/DgiCbxzBxdC/) | A bright plate trace and a small tile show one lift at a time, changing with the rep. [Metric’s guide](https://metric.coach/articles/the-complete-guide-to-bar-path-tracking-with-your-smartphone) explains its path display. | Leave a short trail behind the observed wrist, shoulder or hip. A wrist cannot establish plate speed. |
| [WODProof Bionic Rowing](https://www.instagram.com/reel/ChUu1Y6gtN3/) | A stroke counter and a joint drawing accompany a side view. [The launch coverage](https://thebarbellspin.com/fitness/wodproof-launches-ai-based-rowing-coach/) describes live coaching. | Use audio during effort and let people inspect the movement when they pause. |
| [Vintage Lifts](https://www.instagram.com/reel/DZNJu3NMu7D/) | A coach traces a bar’s movement with a board and pen. | Keep the trajectory legible enough for the athlete to inspect it. |
| [Training Lab](https://www.instagram.com/reel/DYAbkCsTOZF/) | A coach separates deadlift timing, bracing and bar path in a breakdown. | Separate what we can time from muscle activation, which we cannot see. This did not add deadlift detection. |
| [University of Iceland sports research × GymAware](https://www.instagram.com/reel/DgqdD00Rz3i/) | A tether connects the bar to a sensor during squats. | The instrument and the tracked object matter. Omit force, load and bar velocity from the phone-only analysis. |

## What builders shared on X

We checked the public posts through X’s embed service and followed the accompanying write-ups where available. Each row identifies a design idea or a claim made by its author.

| Source | Useful observation | How we used it |
| --- | --- | --- |
| [Jey’s press analysis](https://x.com/0xJeyx/status/2129996505377300945) and [the related prompt](https://x.com/godofprompt/status/2130301691132313732) | The post describes a reference silhouette and an initially misleading estimate affected by the region selected. | The dashed reference is the lifter’s previous visible motion. We make no claim that it is ideal. |
| [Sebastian Golijow’s FormVision set](https://x.com/sebxdev/status/2115029976252866644) | The builder reports separate values for each bench press and identifies the plate as the tracked object. | Show the before and after values with units and name the tracked joint. |
| [Hironori Nakae’s Pose Analysis](https://x.com/hironori_yan/status/1855752296522535356) and [Japanese walkthrough](https://note.com/hironori_nakae/n/n8996461302d1) | One playback position controls joint motion and a highlighted location in the graph. | Play at full speed or half speed, drag the graph and step through actual samples with the arrow keys. |
| [100dFit](https://x.com/100dFitApp/status/1996338659944169477) and [developer diary](https://note.com/mr_fit/n/nef78cb8be80e?hl=en) | A phone strapped to the thigh gives audible squat count and depth feedback. | Give distinguishable nonverbal feedback without making someone look at a phone during a rep. |
| [PulseMotion TV](https://x.com/AdamBabinicz/status/2101311756962341078) and [its build notes](https://devpost.com/software/pulsemotion-tv-ai-fitness-pose-coach) | The creator pairs on-device analysis with a voice interface designed for viewing across a room. | Keep the speech short. Video and replay coordinates stay local. |
| [Wevolver on DeepFit](https://x.com/WevolverApp/status/1613407973195321345) | Camera counting and real-time cues were already being demonstrated in 2023. | Focus the experience on the result of the cue, including when no trustworthy comparison is available. |

[Arcus](https://arcusvbt.com/product/comparison) and [FormForge](https://www.formforge.fitness/) also describe synchronized comparisons. [Tonal Smart View](https://tonal.com/blogs/all/tonal-smart-view) combines live feedback with later review and has access to cable sensors. These products informed the separation between the live screen and the review. Their instrumentation and accuracy cannot be assumed for Forma.

## What the evidence supports

- A [systematic review and meta-analysis of feedback during resistance training](https://link.springer.com/article/10.1007/s40279-023-01877-2) found improvements in immediate performance with feedback. Much of the evidence concerned barbell velocity. This supports testing feedback following each rep. It does not establish an ideal speaking frequency, validate the path score, or prove long-term adherence.
- A [four-week squat study](https://scholarworks.utep.edu/kines_papers/72/) trained knee flexion and centre of pressure using audio in 42 young men. It motivates eyes-free cues. A phone camera cannot measure centre of pressure in this setup.
- A [44-participant camera-position study](https://mhealth.jmir.org/2026/1/e82412/) found substantial differences in squat and push-up detection across angles and distances. Its models and exercise protocols differ from Forma’s. We check for changes in projected size and orientation and avoid a universal camera-distance prescription.
- A [BlazePose Heavy study](https://rehab.jmir.org/2026/1/e102399/) retained 177 of 210 observations under a confidence criterion. Agreement depended on task and on which observations were retained. Forma uses Lite. Report coverage, misses and extra detections alongside error on retained measurements.
- [Gu et al., ICML 2024](https://proceedings.mlr.press/v235/gu24a.html) describe the gap between pose confidence and real accuracy. Visibility is a filter. We never display a visibility threshold as a percentage probability of good form.

## What the app checks

1. [Capture](../src/repReplay.ts) keeps only visible shoulder, elbow, wrist, hip, knee and ankle coordinates, time relative to the rep and the displayed angle. It retains at most 360 samples per rep, up to 24 samples per second. Up to eight recent scored replays remain in workout memory. The browser saves no video, face landmarks or replay files. Reloading or leaving clears them.
2. [Comparison](../src/repInsights.ts) requires consecutive scored reps, the same exercise, side and set, uninterrupted tracking and compatible projected geometry at departure, turn and return. A restart, manual count, unscored rep, flip or substantial view change breaks the pairing. The overlay translates starting anchors and uses one scale and one clock. It holds the last sample of a finished rep. No time stretching or invented joints.
3. A cue can clear when the next rep needs no other correction and the measured range stays within 15% of the earlier one. A longer controlled return must change by at least 250 ms. For drift, endpoint error or excess motion, the difference must be at least 6°. These are conservative product choices for suppressing noise. They require validation.
4. [Scale checks](../src/heightCheck.ts) compare two visible body links with their projections at calibration. Unstable references suppress centimetres immediately. Sustained concordant drift of at least 15% for 450 ms in the ready position requires a fresh calibration. A stationary-looking viewpoint can still distort angles or travel. Retaining a count does not certify the rest of the measurements.
5. In hands-free mode a single tick marks a count, two ticks indicate a measured response to the previous cue, and a lower tick indicates a count without a score. Completion can use a [localized observation](../src/changeCopy.ts) in place of a repeated instruction. Only the chosen phrase and language are needed for Bulbul. These signals never open the microphone.

## Reusable implementation prompts

These original prompts capture the design choices. Runtime calculations are deterministic.

**Coach one change.** Select the strongest observable difference from a complete rep. Give one short cue after the movement. Compare only the next uninterrupted rep from a compatible view. Describe what changed and show both values. Suppress the comparison if range shortened materially or a different issue took priority.

**Replay without video.** Link a scrubber, projected joint path and angle plot to the same sampled timestamps. Overlay the preceding rep in a different colour and line style. Mark when either rep finishes. Keep the drawing private to the session and never fill in a hidden limb.

**Challenge the measurement.** Repeat the same trajectory at two distances, with a switched arm, with an occlusion and with missing frames. Verify exactly which outputs disappear. Preserve valid counts and avoid scoring evidence that cannot be resolved.

## What still needs field testing

Recruit consenting lifters across cameras, limb proportions, lighting, clothing and angles. Keep new evaluation videos separate from tuning examples. Include abandoned reps, moved phones and bystanders. Have two independent reviewers mark start, turn and return. Report misses, extra counts, scored fraction, timing error, false corrections and responses after cues by exercise. Compare projected travel with an object of known displacement in the same plane. Check whether users can distinguish the sounds without looking and whether the change persists in a later set without prompting. [Current verification and limitations](validation.md#live-form-coach).
