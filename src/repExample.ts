import { along, direction, dist, studyPose } from "./kinematics.ts";
import { appendTrial } from "./repInsights.ts";
import { calibratedTracker } from "./calibration.ts";
import { formMeter, type Trial } from "./formMetrics.ts";
import type { Point } from "./tracker.ts";

// Shared by the guide animations and the synthetic camera checks.
export function exampleLandmarks(id: number, fraction: number) {
  const pose = studyPose(id, fraction);
  const points: Point[] = Array.from({ length: 33 }, () => ({
    x: 0,
    y: 0,
    visibility: 0,
  }));
  for (const side of [0, 1]) {
    const chain = [...pose.arms[1 - side], ...pose.legs[1 - side]];
    for (const [index, [x, y]] of chain.entries())
      points[[11, 13, 15, 23, 25, 27][index] + side] = {
        x,
        y,
        visibility: 0.95,
      };
  }
  return points;
}

// An opt-in illustration. Use the same geometry as the exercise guide with
// two different tempos and pass it through the actual live analysis code.
// No camera, account, speech, or workout is created.
export function repExample(id: number) {
  const track = calibratedTracker(id),
    meter = formMeter(id);
  const trials: Trial[] = [];
  let t = 0;
  function step(fraction: number) {
    const points = exampleLandmarks(id, fraction);
    const frame = track(points, t, 460, 320);
    const { metrics } = meter.frame(points, frame, t, 320);
    if (frame.rep)
      trials.push({ id, number: trials.length + 1, set: 1, metrics });
    t += 40;
  }
  const down = id === 0 || id === 1;
  for (const lower of [14, 43]) {
    for (let i = 0; i < 14; i++) step(0);
    for (let i = 1, n = down ? lower : id === 8 ? 58 : 47; i <= n; i++)
      step((0.5 * i) / n);
    for (let i = 1, n = down ? 47 : lower; i <= n; i++)
      step(0.5 + (0.5 * i) / n);
    for (let i = 0; i < 9; i++) step(1);
  }
  return trials;
}

// Bend the illustrated push-up at the hip while keeping its hand and ankle
// planted. Rotate the leg so the shoulder stays on the guide's original ray
// from the ankle, then solve the elbow from the two fixed arm lengths.
function pushupSample(phase: number, bend: number): Point[] {
  const { arms, legs } = studyPose(1, phase);
  const [start, elbow, wrist] = arms[1],
    [hip, knee, ankle] = legs[1];
  const rad = Math.PI / 180;
  const leg = dist(ankle, hip),
    torso = dist(hip, start);
  const tilt =
    direction(ankle, start) +
    Math.atan2(
      torso * Math.sin(bend * rad),
      leg + torso * Math.cos(bend * rad),
    ) /
      rad;
  const bentHip = along(ankle, tilt, leg);
  const bentKnee = along(ankle, tilt, dist(ankle, knee));
  const shoulder = along(bentHip, tilt - bend, torso);
  const arm = dist(start, elbow),
    forearm = dist(elbow, wrist),
    reach = dist(shoulder, wrist);
  const angle =
    Math.acos((arm ** 2 + reach ** 2 - forearm ** 2) / (2 * arm * reach)) / rad;
  const bentElbow = along(shoulder, direction(shoulder, wrist) + angle, arm);

  const points: Point[] = Array.from({ length: 33 }, () => ({
    x: 0,
    y: 0,
    visibility: 0,
  }));
  const side = [shoulder, bentElbow, wrist, bentHip, bentKnee, ankle];
  for (const [index, [x, y]] of side.entries())
    points[[11, 13, 15, 23, 25, 27][index]] = { x, y, visibility: 0.95 };
  return points;
}

// Synthetic preview only. Vary the illustrated motion, leaving the camera
// pipeline to detect the reps, measure any sustained shift and confirm a cue.
// Include still frames on both ends for calibration and return to ready.
const bends = [24, 24, 0];
const framesPerRep = 93;
export const exampleFrames = bends.length * framesPerRep;
export const exampleIntervalMs = 40;
export function cueExampleFrame(index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= exampleFrames)
    throw new RangeError("Unknown example frame");
  const bend = bends[Math.floor(index / framesPerRep)];
  const phase = Math.max(0, Math.min(1, ((index % framesPerRep) - 14) / 68));
  const depth = Math.sin(Math.PI * phase) ** 2;
  const motion = Math.max(0, Math.min(1, (depth - 0.25) * 2));
  return pushupSample(phase, (bend * (1 - Math.cos(Math.PI * motion))) / 2);
}

export function cueExample(): Trial[] {
  const id = 1;
  const track = calibratedTracker(id),
    meter = formMeter(id);
  let trials: Trial[] = [];
  for (let index = 0; index < exampleFrames; index++) {
    const points = cueExampleFrame(index);
    const t = index * exampleIntervalMs;
    const frame = track(points, t, 460, 320);
    const { metrics } = meter.frame(points, frame, t, 320);
    if (frame.rep)
      trials = appendTrial(trials, {
        id,
        set: 1,
        number: trials.length + 1,
        metrics,
      });
  }
  return trials;
}
