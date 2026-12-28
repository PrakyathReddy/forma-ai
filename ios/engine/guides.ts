import { along, direction, dist, type XY } from "../../src/kinematics.ts";
import { mechanicsKey } from "../../src/biomechanics.ts";
import { exampleLandmarks } from "../../src/repExample.ts";
import type { Point } from "../../src/tracker.ts";

export const guideWidth = 460,
  guideHeight = 320;

export function normalized(points: Point[], width: number, height: number) {
  return points.map(({ x, y, visibility }) => ({
    x: x / width,
    y: y / height,
    visibility,
  }));
}

// The web guide has a 2D study for the first three movements. The two
// barbell guides use fixed-length links in the same illustration space.
export function guidePoints(id: number, phase: number): Point[] {
  const key = mechanicsKey(id);
  if (!key || !Number.isFinite(phase) || phase < 0 || phase > 1) return [];
  if (key !== "press" && key !== "hinge") return exampleLandmarks(id, phase);
  const points: Point[] = Array.from({ length: 33 }, () => ({
    x: 0,
    y: 0,
    visibility: 0,
  }));
  const travel = Math.sin(Math.PI * phase) ** 2;
  for (const side of [0, 1]) {
    const put = (i: number, [x, y]: XY) => {
      points[i + side] = { x, y, visibility: 0.95 };
    };
    const press = key === "press";
    const ankle: XY = press
      ? [230 + (side ? -22 : 22), 286]
      : [213 - 12 * side, 279 - 3 * side];
    const knee = along(ankle, press ? -90 : -88 + 2 * travel, press ? 50 : 62);
    const hip = along(knee, press ? -90 : -94 - 14 * travel, press ? 52 : 64);
    const shoulder = press
      ? along(hip, side ? -95 : -85, 68)
      : along(hip, -86 + 62 * travel, 74);
    let elbow: XY, wrist: XY;
    if (press) {
      // Constrain the grip spacing and solve each elbow from the two arm
      // lengths to keep the bar path vertical throughout the press.
      const sign = side ? -1 : 1;
      wrist = [shoulder[0] + 30 * sign, shoulder[1] - 24 - 38 * travel];
      const reach = dist(shoulder, wrist);
      const rotation = Math.acos(
        (37 ** 2 + reach ** 2 - 33 ** 2) / (2 * 37 * reach),
      );
      elbow = along(
        shoulder,
        direction(shoulder, wrist) + sign * ((rotation * 180) / Math.PI),
        37,
      );
    } else {
      const tilt = 80 + 29 * travel;
      elbow = along(shoulder, tilt, 42);
      wrist = along(elbow, tilt, 38);
    }
    put(11, shoulder);
    put(13, elbow);
    put(15, wrist);
    put(23, hip);
    put(25, knee);
    put(27, ankle);
  }
  return points;
}

export function pose(id: number, phase: number) {
  return normalized(guidePoints(id, phase), guideWidth, guideHeight);
}
