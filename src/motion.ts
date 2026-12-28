import { ascendingAngle, familyOf, links, scored } from "./movementProfiles.ts";
import {
  angle,
  jointPhase,
  bendPhase,
  counter,
  maxFrameGapMs,
  phase,
  stableMs,
  strictTracking,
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
  const [a, b, c] = links(id, first).map((i) => points[i]);
  if (!a || !b || !c) return null;
  const confidences = [a, b, c].map((p) => p.visibility ?? 0);
  const visibility = Math.min(...confidences);
  if (
    !(visibility >= 0.7 && Math.max(...confidences) <= 1) ||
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
export function motionTracker(id: number, preferredLeg?: number) {
  const primary = measure(id, preferredLeg);
  return familyOf(id) === "squat" && !strictTracking(id)
    ? guardProjection(id, primary)
    : primary;
}

// In an oblique squat the knee can hide the hip on the higher-confidence
// side. Run the other leg independently, starting only at a shared neutral.
// Never transfer a partial cycle, a timer, or angles from one leg to another.
function guardProjection(id: number, primary: ReturnType<typeof measure>) {
  type Reference = { y: number; length: number };
  let backup:
    | {
        read: ReturnType<typeof measure>;
        joint: number;
        near: Reference;
        far: Reference;
        since?: number;
        transit: boolean;
      }
    | undefined;
  let selected: ReturnType<typeof measure> | undefined;

  function thigh(p: Point[], i: number) {
    const hip = p[i],
      knee = p[i + 2];
    return { y: hip.y, length: Math.hypot(hip.x - knee.x, hip.y - knee.y) };
  }
  return (p: Point[], t: number): MotionFrame => {
    if (selected) {
      const frame = selected(p, t);
      if (!frame.available) {
        selected = undefined;
        primary([], t);
      }
      return frame;
    }
    const frame = primary(p, t);
    const j = frame.joint;
    if (!frame.available || j === undefined || frame.rep) {
      backup = undefined;
      return frame;
    }
    const k = j === 23 ? 24 : 23;
    if (!backup && frame.atStart) {
      const other = side(p, k, id);
      if (other?.phase === "ready" && other.visibility >= 0.8)
        backup = {
          read: measure(id, undefined, k),
          joint: k,
          near: thigh(p, j),
          far: thigh(p, k),
          transit: false,
        };
    }
    if (!backup) return frame;
    const other = backup.read(p, t);
    if (!other.available || other.rep || k !== backup.joint) {
      backup = undefined;
      return frame;
    }
    const near = thigh(p, j),
      far = thigh(p, k);
    if (frame.atStart && other.atStart) {
      backup.near = near;
      backup.far = far;
      backup.transit = false;
    }
    const angle = other.measuredDeg!;
    if (!other.needsStart && angle >= 118 && angle <= 154)
      backup.transit = true;
    // Require two descending hips, continuous travel on the alternate
    // side, and sustained loss of projected length on the original side.
    if (
      !backup.transit ||
      other.needsStart ||
      angle >= 118 ||
      near.length > backup.near.length * 0.65 ||
      far.length < backup.far.length * 0.65 ||
      near.y - backup.near.y < backup.near.length * 0.2 ||
      far.y - backup.far.y < backup.far.length * 0.2
    ) {
      backup.since = undefined;
      return frame;
    }
    backup.since ??= t;
    if (t - backup.since < stableMs) return frame;
    selected = backup.read;
    backup = undefined;
    return other;
  };
}

function measure(id: number, preferredLeg?: number, onlySide?: number) {
  const family = familyOf(id);
  const first = !scored(id) ? null : family === "squat" ? 23 : 11;
  const strict = strictTracking(id);
  // A check-in or a lost view can end while a joint is still bent. Wait
  // for the same stable starting pose the counter needs before showing "live".
  let anchored = false,
    fromReady = false;
  const armed = () => {
    anchored = true;
  };
  let count = counter(armed, strict);
  let last: number | undefined, locked: number | undefined;
  let clearFrames = 0;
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
    anchored = fromReady = false;
    clearFrames = 0;
    count = counter(armed, strict);
    locked = undefined;
    angles.length = 0;
    clearCycle();
    return { available: false, rep: false };
  }
  return function frame(points: Point[], now: number): MotionFrame {
    if (!Number.isFinite(now) || !Array.isArray(points)) return lost();
    const gap = last === undefined ? null : now - last;
    last = now;
    if (gap !== null && (gap <= 0 || gap > (strict ? 250 : maxFrameGapMs)))
      return lost();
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
    let joint = side(points, locked ?? onlySide ?? first, id);
    if (locked === undefined && onlySide === undefined) {
      const other = side(points, first + 1, id);
      const preferred = preferredLeg === first ? joint : other;
      // After a foreshortened squat, try the alternate leg on a fresh
      // lock only. All the same pose checks apply to that leg.
      if (
        strict &&
        family === "squat" &&
        preferredLeg !== undefined &&
        preferred?.first === preferredLeg &&
        preferred.visibility >= 0.85
      )
        joint = preferred;
      else if (other && (!joint || other.visibility > joint.visibility))
        joint = other;
    }
    // Legacy raises still count from both arms at their original visibility
    // threshold. Withhold range if the isolated measuring arm is unclear.
    if (!joint) {
      if (family !== "raise" || strict) return lost();
      const stage = phase(id, points);
      if (stage === "missing") return lost();
      locked = undefined;
      angles.length = 0;
      clearCycle();
      return {
        available: true,
        atStart: stage === "ready",
        counterReady: stage === "ready",
        rep: count(stage, now),
      };
    }
    locked = joint.first;
    angles.push(joint.degrees);
    if (angles.length > 3) angles.shift();
    const degrees =
      angles.length === 3
        ? median(angles[0], angles[1], angles[2])
        : joint.degrees;
    let stage =
      family === "raise"
        ? phase(id, points)
        : jointPhase(id, points, locked, degrees, fromReady);
    // The median can erase a fast push-up lockout. Require a real top
    // in the clear three-frame window, a near-top median sustained for
    // the normal debounce and a previous deep bend. Never widen setup.
    clearFrames = joint.visibility >= 0.85 ? clearFrames + 1 : 0;
    if (
      family === "pushup" &&
      !strict &&
      anchored &&
      bottom < 108 &&
      stage === "middle" &&
      degrees >= 150 &&
      clearFrames >= 3 &&
      angles.some((a) => bendPhase(id, a) === "ready")
    )
      stage = "ready";
    // In a hand-release push-up a straight elbow can mean the arm opened
    // sideways on the floor. A counted top also needs the wrist below
    // the shoulder, with a clear downward component in the camera view.
    if (family === "pushup" && stage === "ready") {
      const shoulder = points[locked],
        wrist = points[locked + 4];
      const dy = wrist.y - shoulder.y;
      if (dy < 0.5 * Math.hypot(wrist.x - shoulder.x, dy)) stage = "middle";
    }
    fromReady = stage === "ready";
    // A plank with a hand lift can bend one elbow while the supporting arm
    // stays locked. Only use the other arm to veto that conflicting evidence.
    // An occluded far arm is normal in a side view.
    if (family === "pushup" && stage === "effort") {
      const opposite = side(points, locked === 11 ? 12 : 11, id);
      if (opposite && bendPhase(id, opposite.degrees) === "ready")
        stage = "middle";
    }
    if (stage === "missing") return lost();
    // A bilateral endpoint is valid only after both arms have traversed
    // the middle. They need not cross it in the exact same video frame.
    let otherTransit = true;
    if (strict && (family === "press" || family === "raise")) {
      const [a, b, c] = links(id, locked === 11 ? 12 : 11).map(
        (i) => points[i],
      );
      otherTransit = bendPhase(id, angle(a, b, c)) === "middle";
    }
    const result: MotionFrame = {
      available: true,
      atStart: stage === "ready" && joint.phase === "ready",
      joint: joint.first,
      measuredDeg: degrees,
      counterReady: stage === "ready",
      angleDeg: Math.round(degrees),
      // A delayed median or an arm disagreement can produce a synthetic
      // "middle" frame. Only the measured angle supplies transit evidence.
      rep: count(
        stage,
        now,
        bendPhase(id, joint.degrees) === "middle",
        otherTransit,
      ),
    };
    if (!anchored) result.needsStart = true;
    const extension = ascendingAngle(id) ? 180 - degrees : degrees;
    if (stage !== "ready") {
      if (top > 0) {
        if (start < 0) start = now;
        end = -1;
        frames++;
        bottom = Math.min(bottom, extension);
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
      if (start < 0) top = Math.max(top, extension);
    }
    return result;
  };
}
