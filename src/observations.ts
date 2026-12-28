import { familyOf, links } from "./movementProfiles.ts";
import { angle, type Point } from "./tracker.ts";

// A second camera-plane measure describes what moved along with the primary
// joint. It is descriptive only. Never infer spinal posture or joint loading.
export function observedAngle(id: number, points: Point[], joint: number) {
  function read([a, b, c]: number[]) {
    const p = points[a],
      q = points[b],
      r = points[c];
    if (
      ![p, q, r].every(
        (x) =>
          x &&
          Number.isFinite(x.x + x.y) &&
          (x.visibility ?? 0) >= 0.8 &&
          (x.visibility ?? 0) <= 1,
      ) ||
      Math.hypot(p.x - q.x, p.y - q.y) < 15 ||
      Math.hypot(r.x - q.x, r.y - q.y) < 15
    )
      return;
    return angle(p, q, r);
  }
  switch (familyOf(id)) {
    case "squat":
      return read([joint - 12, joint, joint + 2]);
    case "hinge":
      return read([joint + 12, joint + 14, joint + 16]);
    case "pushup":
      return read([joint, joint + 12, joint + 16]);
    case "raise":
    case "press": {
      const left = read(links(id, 11)),
        right = read(links(id, 12));
      return left === undefined || right === undefined
        ? undefined
        : Math.abs(left - right);
    }
  }
}

export type Observation = { label: string; degrees: number };
export function secondaryMeasure(
  id: number,
  frames: { other?: number }[],
  drift?: number,
): Observation | undefined {
  const family = familyOf(id);
  if (drift !== undefined && Number.isFinite(drift))
    return {
      label: family === "curl" ? "Upper-arm swing" : "Torso movement",
      degrees: drift,
    };
  if (
    frames.length < 5 ||
    frames.some((f) => f.other === undefined || !Number.isFinite(f.other))
  )
    return;
  const values = frames.map((f) => f.other!);
  const smooth = values
    .slice(1, -1)
    .map((_, i) => values.slice(i, i + 3).sort((a, b) => a - b)[1]);
  if (family === "raise" || family === "press")
    return {
      label: "Peak arm angle gap",
      degrees: Math.round(Math.max(...smooth)),
    };
  const label =
    family === "hinge"
      ? "Knee excursion"
      : family === "squat"
        ? "Hip excursion"
        : "Body line change";
  return {
    label,
    degrees: Math.round(Math.max(...smooth) - Math.min(...smooth)),
  };
}
