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

In a camera session, [MediaPipe landmarks](../src/Camera.tsx) drive a separate [live overlay](../src/poseOverlay.ts). Only squats and push-ups show measured degrees. The other movements highlight the joints involved in the count. The angle is a two-dimensional projection. A change of camera viewpoint can change the reading. No image, trace or joint history is written to local storage.

## What to validate with people

Observe a first-time user repositioning a phone, trying a quick set and returning after a brief obstruction. Record the time to a clear view, first-rep misses, repeated cues, accidental microphone openings and successful manual exits. Repeat in a small room and on a phone with a slower camera. Ask whether participants can distinguish an illustrated angle from a measurement of their own movement.
