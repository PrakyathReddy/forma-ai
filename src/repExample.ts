import { studyPose } from "./kinematics.ts";
import { calibratedTracker } from "./calibration.ts";
import { formMeter, type Trial } from "./formMetrics.ts";
import type { Point } from "./tracker.ts";

// An opt-in illustration. Use the same geometry as the exercise guide with
// two different tempos and pass it through the actual live analysis code.
// No camera, account, speech, or workout is created.
export function repExample(id: number) {
  const track = calibratedTracker(id),
    meter = formMeter(id);
  const trials: Trial[] = [];
  let t = 0;
  function step(fraction: number) {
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
