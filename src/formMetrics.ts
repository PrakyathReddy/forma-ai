import { jointSpeed } from "./jointSpeed.ts";
import {
  ascendingAngle,
  lowerFirst,
  links,
  familyOf,
  scored,
} from "./movementProfiles.ts";
import type { Reference, Match } from "./repMatch.ts";
import {
  mechanicsKey,
  mechanicsFrame,
  measureMechanics,
  type Biomechanics,
  type MechanicsFrame,
} from "./biomechanics.ts";
import {
  observedAngle,
  secondaryMeasure,
  type Observation,
} from "./observations.ts";
import { angle, bendPhase, type Point } from "./tracker.ts";
import { phaseMeter, type LivePhase } from "./repPhases.ts";
import type { CameraReading } from "./calibration.ts";
import type { LiftCue } from "./liftCues.ts";
import { replayBuffer, type Replay } from "./repReplay.ts";

export const measuresForm = scored;
const hasDrift = (id: number) =>
  ["curl", "pulldown", "row"].includes(familyOf(id));

export type RepMetrics = {
  observation?: Observation;
  biomechanics?: Biomechanics;
  fullRange?: number;
  side?: "left" | "right";
  visibility?: number;
  replay?: Replay;
  segment?: symbol;
  // One-shot evidence that the person stayed in frame through a voice
  // check-in. Only the secondary cue can use this, never a reference score.
  cueFrom?: symbol;
  liftMs: number;
  lowerMs: number;
  holdMs: number;
  cm?: number;
  start: number;
  turn: number;
  finish: number;
  range: number;
  path: number;
  drift?: number;
  score: number;
  focus: LiftCue;
};
export type Trial = {
  id: number;
  set: number;
  number: number;
  metrics?: RepMetrics;
  reference?: Reference;
  establishing?: 1 | 2;
  variable?: boolean;
  match?: Match;
  // Local to comparable camera reps in this set. Never part of saved metrics.
  pathCue?: Exclude<LiftCue, "view" | "repeat">;
  improvedMechanics?: true;
  confirmedAt?: number;
  settledAt?: number;
};
export type Plot = {
  speed?: number;
  phase: LivePhase;
  joint: number;
  degrees: number;
  trace: { t: number; value: number }[];
};

type Sample = {
  mechanics?: MechanicsFrame;
  other?: number;
  degrees: number;
  lean?: number;
  visibility?: number;
};
const seen = (p?: Point) =>
  p &&
  (p.visibility ?? 0) >= 0.7 &&
  (p.visibility ?? 0) <= 1 &&
  Number.isFinite(p.x + p.y);
const apart = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);

// Compare the portion of the angular path covered in both directions
// with all observed movement. Ignore sub-3° reversals from landmark jitter.
// Curl: extra upper-arm swing relative to the torso. Rows and pulldowns:
// extra torso excursion relative to the camera vertical. These are 2D
// control indicators, not an assessment of physical safety or load.
export function controlMetrics(id: number, frames: Sample[]) {
  if (
    !measuresForm(id) ||
    frames.length < 5 ||
    frames.some(
      (f) => !Number.isFinite(f.degrees) || f.degrees < 0 || f.degrees > 180,
    )
  )
    return;
  const start = frames[0].degrees,
    finish = frames.at(-1)!.degrees;
  const all = frames.map((f) => f.degrees);
  const turn = ascendingAngle(id) ? Math.max(...all) : Math.min(...all);
  const outbound = Math.abs(start - turn),
    inbound = Math.abs(finish - turn);
  const range = Math.max(outbound, inbound);
  if (Math.min(outbound, inbound) < 15) return;
  const short = 2 * Math.min(outbound, inbound);
  let delta = 0,
    last = start;
  for (const v of all) {
    if (Math.abs(v - last) < 3) continue;
    delta += Math.abs(v - last);
    last = v;
  }
  const path = Math.max(outbound + inbound, delta + Math.abs(finish - last));
  let drift: number | undefined;
  if (hasDrift(id)) {
    // A missing shoulder or hip invalidates this component for this rep.
    const lean = frames.flatMap((f) => (f.lean === undefined ? [] : [f.lean]));
    if (lean.length !== frames.length || !lean.every(Number.isFinite)) return;
    const smooth = lean
      .slice(1, -1)
      .map((v, i) => [lean[i], v, lean[i + 2]].sort((a, b) => a - b)[1]);
    drift = Math.round(Math.max(...smooth) - Math.min(...smooth));
  }
  if (!Number.isFinite(path + (drift ?? 0))) return;
  const score = Math.round((100 * short) / (path + (drift ?? 0)));
  return { start, turn, finish, range, path, drift, score };
}

export function priority(id: number, r: Omit<RepMetrics, "focus">): LiftCue {
  const drift = r.drift ?? 0;
  const endpoint = Math.abs(r.start - r.finish);
  const extra =
    r.path - (Math.abs(r.turn - r.start) + Math.abs(r.finish - r.turn));
  // Select one observable difference. These are filters for coaching noise,
  // not prescribed ROM, tempo or medical cut-offs.
  if (drift >= 12 && drift >= Math.max(endpoint, extra))
    return familyOf(id) === "curl" ? "elbow" : "torso";
  if (endpoint >= 12 && endpoint >= extra) return "return";
  if (extra >= 12) return "smooth";
  if (r.lowerMs < r.liftMs * 0.65 && r.liftMs - r.lowerMs >= 250)
    return familyOf(id) === "pulldown" ? "slowReturn" : "lower";
  return "repeat";
}

// A later clear rep cancels a resolved issue. Only coach the latest
// attempted camera rep, even if earlier reps have better coverage.
export function lastFocus(attempts: Trial[]) {
  const last = attempts.at(-1);
  if (!last) return;
  const r = last.metrics;
  if (!r) return { trial: last, key: "view" as const };
  return { trial: last, key: r.focus };
}

function lean(id: number, p: Point[], shoulder: number) {
  const a = p[shoulder],
    hip = p[shoulder + 12],
    elbow = p[shoulder + 2];
  if (!seen(a) || !seen(hip) || apart(a, hip) < 15) return;
  if (familyOf(id) === "curl") {
    if (!seen(elbow) || apart(a, elbow) < 10) return;
    // Keep the direction when the upper arm crosses the torso axis.
    const hx = hip.x - a.x,
      hy = hip.y - a.y,
      ex = elbow.x - a.x,
      ey = elbow.y - a.y;
    return (Math.atan2(hx * ey - hy * ex, hx * ex + hy * ey) * 180) / Math.PI;
  }
  return (Math.atan2(a.x - hip.x, hip.y - a.y) * 180) / Math.PI;
}

// One meter per uninterrupted set. Count decisions always come from the
// calibrated tracker. It can accept a rep we cannot split or score.
export function formMeter(id: number) {
  const replay = replayBuffer(id);
  const speed = jointSpeed();
  const pulling = hasDrift(id);
  let referenceLinks: number[] | undefined;
  let waitForStart = false;
  const key = mechanicsKey(id);
  let cueFrom: symbol | undefined;
  let segment = Symbol(),
    validScale: number | undefined;
  let meter = phaseMeter(id),
    side: number | undefined,
    last = -Infinity;
  let cycle: Sample[] = [];
  let anchor: Sample | undefined;
  let returning = false;
  const trace: Plot["trace"] = [];
  function reset() {
    replay.reset();
    speed.reset();
    referenceLinks = undefined;
    waitForStart = false;
    segment = Symbol();
    cueFrom = undefined;
    validScale = undefined;
    cycle = [];
    trace.length = 0;
    side = anchor = undefined;
    returning = false;
    meter = phaseMeter(id);
    last = -Infinity;
  }
  function frame(
    points: Point[],
    reading: CameraReading,
    t: number,
    height: number,
    scale?: number,
    comparableView = true,
  ): { plot?: Plot; metrics?: RepMetrics; projectionLost?: boolean } {
    if (
      reading.status !== "ready" ||
      !measuresForm(id) ||
      points.length !== 33 ||
      !Number.isFinite(t) ||
      !Number.isFinite(height) ||
      height <= 0
    ) {
      reset();
      return {};
    }
    if (t <= last || t - last > 250) reset();
    last = t;
    let joint = reading.joint,
      measured = reading.measuredDeg ?? reading.angleDeg;
    if (familyOf(id) === "raise") {
      // One shoulder for the entire trace. Both must pass the counter.
      const confidence = (i: number) => {
        const link = [points[i], points[i + 2], points[i + 12]];
        return link.every(seen) &&
          apart(link[0], link[1]) > 12 &&
          apart(link[0], link[2]) > 12
          ? Math.min(...link.map((p) => p.visibility ?? 0))
          : 0;
      };
      joint =
        side ?? reading.joint ?? (confidence(12) > confidence(11) ? 12 : 11);
      const a = points[joint + 12],
        b = points[joint],
        c = points[joint + 2];
      if (seen(a) && seen(b) && seen(c) && apart(a, b) > 12 && apart(b, c) > 12)
        measured = angle(a, b, c);
    }
    if (
      joint === undefined ||
      measured === undefined ||
      !Number.isFinite(measured) ||
      measured < 0 ||
      measured > 180 ||
      (side !== undefined && side !== joint) ||
      !links(id, joint).every((i) => seen(points[i]))
    ) {
      reset();
      return {};
    }
    side = joint;
    const degrees = Math.round(measured);
    const travel = points[lowerFirst(id) ? joint : joint + 4];
    const neutral = reading.counterReady ?? bendPhase(id, measured) === "ready";
    const [a, b, c] = links(id, joint).map((i) => points[i]);
    const lengths = [apart(a, b), apart(b, c)];
    // A high visibility score alone cannot rule out an arm pointing at
    // the camera. Invalidate this cycle, without changing the rep counter.
    if (pulling) {
      if (waitForStart && !neutral) return { projectionLost: true };
      waitForStart = false;
      const baseline = referenceLinks;
      if (
        baseline &&
        lengths.some(
          (n, i) => Math.min(n, baseline[i]) < 0.55 * Math.max(n, baseline[i]),
        )
      ) {
        reset();
        last = t;
        waitForStart = true;
        return { projectionLost: true };
      }
      if (neutral) referenceLinks = lengths;
    }
    let rate: number | undefined;
    if (
      comparableView &&
      Math.min(...lengths) >= 18 &&
      [a, b, c].every((p) => (p.visibility ?? 0) >= 0.8)
    ) {
      rate = speed.read(angle(a, b, c), t);
    } else speed.reset();
    const clip = replay.frame(points, joint, degrees, neutral, t, reading.rep);
    // A momentary loss of scale invalidates travel for the whole rep, even
    // when the camera regains a reference before the counter confirms.
    if (!neutral && (returning || cycle.length === 0)) validScale = scale;
    if (scale !== validScale) validScale = undefined;
    const { phase, split } = meter(
      measured,
      t,
      reading.rep,
      seen(travel) ? travel.y : undefined,
      neutral,
    );
    const current: Sample = {
      other: observedAngle(id, points, joint),
      degrees,
      visibility: Math.min(
        ...[...links(id, joint), ...(hasDrift(id) ? [joint + 12] : [])].map(
          (i) => points[i]?.visibility ?? 0,
        ),
      ),
      lean: hasDrift(id) ? lean(id, points, joint) : undefined,
    };
    if (key && comparableView)
      current.mechanics = mechanicsFrame(
        key,
        points,
        joint,
        t,
        height,
        current.lean,
      );
    if (!neutral && anchor) {
      if (returning || cycle.length === 0) cycle = [anchor];
      returning = false;
      cycle.push(current);
      if (cycle.length > 1800) {
        reset();
        return {};
      }
    } else if (neutral) {
      if (cycle.length && !returning) {
        cycle.push(current);
        returning = true;
      }
      anchor = current;
    }
    trace.push({ t, value: degrees });
    while (trace.length > 720 || trace[0].t < t - 6000) trace.shift();
    const plot = { phase, joint, degrees, speed: rate, trace: trace.slice() };
    if (!reading.rep) return { plot };
    const priorCue = cueFrom;
    cueFrom = undefined;
    const check =
      split && cycle.length >= 5 ? controlMetrics(id, cycle) : undefined;
    const visibility = check
      ? Math.round(100 * Math.min(...cycle.map((f) => f.visibility ?? 0)))
      : undefined;
    const observation = secondaryMeasure(id, cycle, check?.drift);
    const comparableSegment =
      comparableView && (scale === undefined || validScale !== undefined)
        ? segment
        : undefined;
    const biomechanics =
      key && check && clip && comparableSegment
        ? measureMechanics(key, cycle, clip)
        : undefined;
    cycle = [];
    returning = false;
    if (!split || !check) return { plot };
    const { liftMs, lowerMs, holdMs, travelPx } = split;
    const cm =
      travelPx &&
      validScale &&
      Number.isFinite(validScale) &&
      validScale > 0 &&
      travelPx <= height
        ? Math.round((travelPx * validScale) / height)
        : undefined;
    const details = { ...check, liftMs, lowerMs, holdMs, cm: cm || undefined };
    return {
      plot,
      metrics: {
        ...details,
        observation,
        biomechanics,
        fullRange: reading.sample?.rangeDeg,
        visibility,
        side: joint % 2 ? "left" : "right",
        focus: priority(id, details),
        replay: clip,
        segment: comparableSegment,
        ...(priorCue && biomechanics && { cueFrom: priorCue }),
      },
    };
  }
  return {
    frame,
    reset,
    afterQuestion(previous: symbol) {
      if (anchor && !cycle.length) cueFrom = previous;
    },
  };
}
