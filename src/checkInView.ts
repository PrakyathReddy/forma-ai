import { mechanicsKey } from "./biomechanics.ts";
import type { RepMetrics } from "./formMetrics.ts";
import { reliableClock } from "./replayAlignment.ts";
import type { Point } from "./tracker.ts";

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const clear = (v?: number) => typeof v === "number" && v >= 0.8 && v <= 1;
function inside(p: Point | undefined, w: number, h: number): p is Point {
  return (
    !!p &&
    Number.isFinite(p.x) &&
    Number.isFinite(p.y) &&
    p.x >= 0 &&
    p.x < w &&
    p.y >= 0 &&
    p.y < h
  );
}

// Check only the view between a completed rep and a new neutral stance.
// The counter must independently reacquire neutral and compare the two
// completed reps. A gesture is free to move the elbows and wrists.
export function checkInView(
  id: number,
  metrics: RepMetrics,
  now: number,
  width: number,
  height: number,
) {
  const key = mechanicsKey(id);
  const { replay, biomechanics, visibility, side } = metrics;
  if (
    !key ||
    !replay ||
    !biomechanics ||
    biomechanics.key !== key ||
    !metrics.segment ||
    (side !== "left" && side !== "right") ||
    !(visibility !== undefined && visibility >= 80 && visibility <= 100) ||
    !(biomechanics.visibility >= 80 && biomechanics.visibility <= 100) ||
    !Number.isFinite(now) ||
    now < 0 ||
    !Number.isInteger(width) ||
    width <= 0 ||
    !Number.isInteger(height) ||
    height <= 0 ||
    replay.frames.length < 8 ||
    !reliableClock(metrics)
  )
    return;
  const s = side === "left" ? 11 : 12;
  if (replay.joint !== (key === "squat" ? s + 12 : s)) return;

  const indices = [s, s + 12];
  if (key === "press") {
    const opposite = s === 11 ? 12 : 11;
    indices.push(opposite, opposite + 12);
  } else if (key !== "curl") indices.push(s + 16);

  // Copy only the few reference coordinates. Never move the reference
  // with the person, since small displacements can accumulate into a pan.
  const last = replay.frames.at(-1)!.points;
  const reference: Point[] = [];
  for (const i of indices) {
    const point = last?.[i];
    if (!inside(point, width, height)) return;
    reference.push({ x: point.x, y: point.y });
  }
  const [shoulder, hip] = reference;
  const size = distance(shoulder, hip);
  const press = key === "press";
  const breadth = press ? reference[2].x - shoulder.x : 0;
  if (size < 15 || (press && Math.abs(breadth) < 0.4 * size)) return;

  let previous = now;
  function stable(points: Point[]) {
    if (!Array.isArray(points) || points.length !== 33) return false;
    for (const [j, i] of indices.entries()) {
      const p = points[i];
      // Allow the last bit of torso extension after the return threshold.
      // Feet, or the hips of a standing lifter, should move less.
      const anchor = i >= 27 || ((press || key === "curl") && i >= 23);
      if (
        !inside(p, width, height) ||
        !clear(p.visibility) ||
        distance(p, reference[j]) > size * (anchor ? 0.12 : 0.22)
      )
        return false;
    }
    const a = points[s],
      b = points[s + 12];
    const scale = distance(a, b);
    if (Math.abs(scale - size) > 0.12 * size) return false;
    const dot =
      (a.x - b.x) * (shoulder.x - hip.x) + (a.y - b.y) * (shoulder.y - hip.y);
    if (dot < Math.cos(Math.PI / 12) * scale * size) return false;
    if (press && Math.abs((points[indices[2]].x - a.x) / breadth - 1) > 0.12)
      return false;
    return true;
  }
  // Once a frame fails there is no way to reconnect the previous cue,
  // even if the same body position reappears a few frames later.
  return (points: Point[], t: number, w: number, h: number): boolean => {
    const valid =
      Number.isFinite(t) &&
      t > previous &&
      t - previous < 250 &&
      t - now <= 60_000 &&
      w === width &&
      h === height &&
      stable(points);
    previous = valid ? t : Infinity;
    return valid;
  };
}
