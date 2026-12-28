# Designing Forma for a moving user

The Studio helps someone choose or adapt a workout at arm's length. The workout view has to work from across a room. The following first-party product examples and accessibility guidance informed different decisions in those two contexts.

| Reference | What to borrow | How Forma applies it |
| --- | --- | --- |
| [Nike Training Club](https://www.nike.com/help/a/ntc-info/app) | Circuit details and movement instruction belong together. | The plan shows the exact rep count and camera view for each exercise. Select the row to study it before starting. |
| [Oura](https://support.ouraring.com/hc/en-us/articles/360058599753-How-to-Use-the-Oura-App) | Separate what matters today from deeper history. | Studio leads with today's start or resume decision. The week summarizes real sessions. Activity retains the detail. |
| [Linear](https://linear.app/now/how-we-redesigned-the-linear-ui) and [Nielsen Norman Group](https://www.nngroup.com/articles/visual-hierarchy-ux-definition/) | Make the important action distinct and quiet the surrounding navigation. | One bright primary action, a secondary manual path, and consistent alignment across the player, coach and editor. |
| [Precision Run case study](https://cslv.me/work/precision-run) | Use typography and a small number of recognizable visual cues to connect a physical studio to a screen. | Condensed display type, dark surfaces and a joint arc connect the workout cover to the movement guides and camera. |
| [Apple workout guidelines](https://developer.apple.com/design/human-interface-guidelines/workouts) and [Peloton IQ](https://www.onepeloton.com/blog/peloton-iq-strength-training-features) | In motion, prioritize count, feedback and easy access to controls. | The current tally stays in the camera frame, with a single instruction, a separate pause control and a local stop gesture. |
| [Kaia Motion Coach](https://help.kaiahealth.com/article/15-how-to-use-kaia-motion-coach) and [Kemtai](https://kemtai.com/gold-standard/) | Put visual feedback on the relevant body part and allow people to listen while moving. | A short spoken cue identifies missing joints. The highlighted camera angle follows the same limb used for counting. |
| [W3C motion](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html), [playback](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html) and [contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) | Make motion controllable and keep essential information readable without relying on color. | Guides support reduced motion, keyboard seeking, manual pause and labeled phases. Status announcements exclude rapidly changing degree values. |

## What the angles mean

The cover has a decorative elbow diagram. In the exercise guides, [joint geometry](../src/kinematics.ts) drives an articulated illustration and the angle is computed from the drawn limb. A guide can be explored without opening a camera or logging a workout.

In a camera session, [MediaPipe landmarks](../src/Camera.tsx) drive a separate [live overlay](../src/poseOverlay.ts). Squats, push-ups, curls, rows and pulldowns show measured degrees on the video. The [live graph](../src/LiveForm.tsx) also supports shoulder angles for lateral arm raises. The angle is a two-dimensional projection. A change of camera viewpoint can change the reading. No image, trace or joint history is written to local storage.

## What to validate with people

Observe a first-time user repositioning a phone, trying a quick set and returning after a brief obstruction. Record the time to a clear view, first-rep misses, repeated cues, accidental microphone openings and successful manual exits. Repeat in a small room and on a phone with a slower camera. Ask whether participants can distinguish an illustrated angle from a measurement of their own movement.

## Studio, movement studies and progress

The [Awwwards UI design gallery](https://www.awwwards.com/websites/ui-design/) led to three decisions. [5000.WORLD](https://www.awwwards.com/sites/5000-world) uses monochrome photography across the screen. [KHEIRO](https://www.awwwards.com/sites/kheiro) gives a short title room beside the subject. [Stairwell](https://www.awwwards.com/sites/stairwell-ai-powered-tip) gives complex data a focused surface. Forma pairs an edge-to-edge training photo with one high-contrast start action and places the week's totals between the cover and the workout editor. The existing camera and microphone choices stay explicit.

### Inspect a movement

[The first reel](https://www.instagram.com/reel/DhcXAmjRtq7/) points to [TalktoFit 3D Exercises](https://github.com/cihataykas/talktofit-3d-exercises/tree/bb23e63eb1ffb52d192842584e12abadb783ffe4). Forma has nine guides matching its workout library. Each shares a local body model. Eight use adapted motion paths. The high-knee illustration uses a grounded march to match Forma's counting instructions. The equipment is schematic. The [preparation script](../src/study3d/import.mjs) records the source revision and the [MIT notice](../public/study3d/LICENSE.txt) ships with the data.

The [WebGL player](../src/Study3D.tsx) requests the body and one motion file only on opening a 3D study. Drag to turn, choose a muscle to bring it into view, or pause and toggle between **Reference** and **Common mistake**. The same frame and viewpoint let you inspect a change. The **Joint angles** illustration remains available without WebGL. The models illustrate one way to perform a movement. They don't set the live scoring thresholds.

### Explore a training year

[The second reel](https://www.instagram.com/reel/DhdaQnPuxAm/) shows a luminous cloud of sessions and a training calendar in the first four seconds. The front and back body maps appear around 13 seconds. Forma uses the activity recorded on this device. No watch integration, sleep data or physiological estimates are required.

- Each point represents one local date with recorded work. Select reps, workout time or completed sets for the vertical axis. The calendar uses the same measure. Its colours are relative to the highest daily total in the selected window. Point brightness is decorative.
- The four-week, 90-day and 365-day ranges end today. Arrows move to adjacent periods. Point, tap or use the timeline arrow keys to inspect training dates. The calendar includes days without logged workouts. Expand a workout in the list for its source counts.
- Exercise mix groups recorded repetitions by movement. Select one to see weekly totals or, in a year, calendar months. The first and last intervals can be partial. Select a bar to read its exact dates. A rep can highlight multiple regions. The map is a schematic of exercise targets, with no estimate of force, hypertrophy, muscle activation or recovery.
- Sessions are assigned to the local day they were saved. Partial sessions count toward volume. Pre-adjustment repetitions follow the original movement. Older logs without exercise totals contribute to the timeline and remain unassigned on the map. No pose histories or camera frames are added to storage.
- With no history, Activity opens a labelled example year. **Exit example** shows your own history. The example uses deterministic fictional sessions in memory. It cannot change the plan, workout history or the coach's context.
