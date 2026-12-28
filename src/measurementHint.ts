import type { MechanicsKey } from "./biomechanics.ts";
import type { CameraReading } from "./calibration.ts";
import type { Point } from "./tracker.ts";

// Mirror the evidence needed by mechanicsFrame. The counter may have
// enough visibility even when its secondary measurement does not.
const joints = {
  11: "shoulder",
  13: "elbow",
  15: "wrist",
  23: "hip",
  25: "knee",
  27: "ankle",
};
const needs = {
  squat: [11, 23, 25, 27],
  pushup: [11, 13, 15, 23, 27],
  curl: [11, 13, 15, 23],
  hinge: [11, 23, 25, 27],
  press: [11, 13, 15, 23],
} as const;
const purpose = {
  squat: "check torso tilt",
  pushup: "check your body line",
  curl: "check your upper arm",
  hinge: "check knee bend",
  press: "compare elbow angles",
};

function placement(
  key: MechanicsKey,
  joint: number,
  points: Point[],
  width: number,
  height: number,
) {
  const side = joint - (key === "squat" ? 23 : 11);
  if (side !== 0 && side !== 1) return;
  const clear = (i: number) => {
    const p = points[i];
    return (
      p &&
      p.x >= 0 &&
      p.x <= width &&
      p.y >= 0 &&
      p.y < height &&
      (p.visibility ?? 0) >= 0.8 &&
      (p.visibility ?? 0) <= 1
    );
  };
  const missing = needs[key].filter((i) =>
    key === "press" ? !clear(i) || !clear(i + 1) : !clear(i + side),
  );
  if (!missing.length) return;
  if (missing.length === 1) {
    const name = joints[missing[0]];
    const part = key === "press" ? "both " + name + "s" : "your near " + name;
    return "Show " + part + " to " + purpose[key];
  }
  if (key === "press")
    return missing.includes(23)
      ? "Show both arms and hips"
      : "Show both arms from shoulder to wrist";
  if (key === "curl") return "Show your near arm and hip";
  if (key === "pushup")
    return missing.every((i) => i === 23 || i === 27)
      ? "Show your near hip and ankle to check your body line"
      : "Show your near arm, hip and ankle";
  return "Show your near side from shoulder to ankle";
}

// A single weak frame can invalidate a measurement. Ask for a placement
// change only after the same issue persists. Never delay a recovery.
export function measurementHint(key?: MechanicsKey) {
  let candidate: string | undefined;
  let since = 0,
    last = -Infinity,
    side: number | undefined;
  function reset() {
    candidate = undefined;
    last = -Infinity;
  }
  function read(
    frame: CameraReading,
    points: Point[],
    width: number,
    height: number,
    t: number,
  ) {
    if (
      !key ||
      frame.status !== "ready" ||
      frame.joint === undefined ||
      !Number.isFinite(t + width + height) ||
      width <= 0 ||
      height <= 0
    ) {
      reset();
      return;
    }
    const next = placement(key, frame.joint, points, width, height);
    if (
      next !== candidate ||
      frame.joint !== side ||
      t <= last ||
      t - last > 150
    ) {
      candidate = next;
      side = frame.joint;
      since = t;
    }
    last = t;
    if (t - since >= 200) return next;
  }
  return { read, reset };
}
