import { tracksElbow } from "./domain.ts";
import {
  angle,
  jointPhase,
  bendPhase,
  counter,
  maxFrameGapMs,
  phase,
  stableMs,
  type Point,
} from "./tracker.ts";

// Measurements describe joint motion projected onto the camera image.
// Duration excludes time spent waiting at the top of the movement.
export type MotionRep = { rangeDeg: number; durationMs: number };
type MotionFrame = {
  available: boolean;
  rep: boolean;
  atStart?: boolean;
  joint?: number;
  measuredDeg?: number;
  counterReady?: boolean;
  angleDeg?: number;
  needsStart?: boolean;
  sample?: MotionRep;
};
const median = (a: number, b: number, c: number) =>
  [a, b, c].sort((x, y) => x - y)[1];

export function summarizeMotion(samples: MotionRep[]) {
  if (samples.length < 3) return null;
  const [a, b, c] = samples;
  const baselineDeg = median(a.rangeDeg, b.rangeDeg, c.rangeDeg);
  const baselineMs = median(a.durationMs, b.durationMs, c.durationMs);
  let cue: "range" | "pace" | null = null;
  if (samples.length >= 5) {
    // Require both an absolute and a relative change on two consecutive reps.
    // These are noise filters, not limits for how anyone should move.
    const recent = samples.slice(-2);
    if (
      recent.every(
        (r) => baselineDeg - r.rangeDeg >= Math.max(12, baselineDeg * 0.2),
      )
    ) {
      cue = "range";
    } else if (
      recent.every(
        (r) => r.durationMs - baselineMs >= Math.max(350, baselineMs * 0.35),
      )
    ) {
      cue = "pace";
    }
  }
  return { baselineDeg, baselineMs, cue };
}

// Pixel coordinates preserve angles on non-square frames. Very short projected
// segments amplify small landmark errors, so require both links to be distinct.
function side(points: Point[], first: number, id: number) {
  const a = points[first],
    b = points[first + 2],
    c = points[first + 4];
  if (!a || !b || !c) return null;
  const visibility = Math.min(
    a.visibility ?? 0,
    b.visibility ?? 0,
    c.visibility ?? 0,
  );
  if (
    !(visibility >= 0.7 && visibility <= 1) ||
    !Number.isFinite(a.x + a.y + b.x + b.y + c.x + c.y) ||
    Math.hypot(a.x - b.x, a.y - b.y) < 10 ||
    Math.hypot(c.x - b.x, c.y - b.y) < 10
  )
    return null;
  const degrees = angle(a, b, c);
  const phase = jointPhase(id, points, first, degrees);
  return phase === "missing" ? null : { first, visibility, degrees, phase };
}

// One instance per uninterrupted set. Never join motion across a lost limb,
// a camera stall, or a change of viewpoint from one side to the other.
export function motionTracker(id: number) {
  const first = id === 0 ? 23 : tracksElbow(id) ? 11 : null;
  // A check-in or a lost view can end while a joint is still bent. Wait
  // for the same stable starting pose the counter needs before showing "live".
  let anchored = false;
  const armed = () => {
    anchored = true;
  };
  let count = counter(armed);
  let last: number | undefined, locked: number | undefined;
  const angles: number[] = [];
  let top = 0,
    bottom = 180,
    start = -1,
    end = -1,
    frames = 0;
  function clearCycle() {
    top = frames = 0;
    bottom = 180;
    start = end = -1;
  }
  function lost(): MotionFrame {
    anchored = false;
    count = counter(armed);
    locked = undefined;
    angles.length = 0;
    clearCycle();
    return { available: false, rep: false };
  }
  return function frame(points: Point[], now: number): MotionFrame {
    if (!Number.isFinite(now)) return lost();
    const gap = last === undefined ? null : now - last;
    last = now;
    if (gap !== null && (gap <= 0 || gap > maxFrameGapMs)) return lost();
    if (first === null) {
      const stage = phase(id, points);
      return stage === "missing"
        ? lost()
        : {
            available: true,
            atStart: stage === "ready",
            counterReady: stage === "ready",
            rep: count(stage, now),
          };
    }
    let joint = side(points, locked ?? first, id);
    if (locked === undefined) {
      const other = side(points, first + 1, id);
      if (other && (!joint || other.visibility > joint.visibility))
        joint = other;
    }
    if (!joint) return lost();
    locked = joint.first;
    angles.push(joint.degrees);
    if (angles.length > 3) angles.shift();
    const degrees =
      angles.length === 3
        ? median(angles[0], angles[1], angles[2])
        : joint.degrees;
    let stage = jointPhase(id, points, locked, degrees);
    // A plank with a hand lift can bend one elbow while the supporting arm
    // stays locked. Only use the other arm to veto that conflicting evidence.
    // An occluded far arm is normal in a side view.
    if (id === 1 && stage === "effort") {
      const opposite = side(points, locked === 11 ? 12 : 11, id);
      if (opposite && bendPhase(id, opposite.degrees) === "ready")
        stage = "middle";
    }
    const result: MotionFrame = {
      available: true,
      atStart: stage === "ready" && joint.phase === "ready",
      joint: joint.first,
      measuredDeg: degrees,
      counterReady: stage === "ready",
      angleDeg: Math.round(degrees),
      rep: count(stage, now),
    };
    if (!anchored) result.needsStart = true;
    if (stage !== "ready") {
      if (top > 0) {
        if (start < 0) start = now;
        end = -1;
        frames++;
        bottom = Math.min(bottom, degrees);
      }
    } else {
      if (end < 0) end = now;
      if (start >= 0 && (result.rep || now - end >= stableMs)) {
        const durationMs = Math.round(end - start);
        // A sparse or unusually long cycle can still count without influencing
        // calibration or making a pace comparison across an extended hold.
        if (
          result.rep &&
          frames >= 4 &&
          durationMs >= 250 &&
          durationMs <= 15000
        )
          result.sample = { rangeDeg: Math.round(top - bottom), durationMs };
        clearCycle();
      }
      if (start < 0) top = Math.max(top, degrees);
    }
    return result;
  };
}
