import {
  ascendingAngle,
  familyOf,
  lowerFirst,
  scored,
} from "./movementProfiles.ts";
import { bendPhase, maxFrameGapMs } from "./tracker.ts";

export type PhaseSplit = {
  liftMs: number;
  holdMs: number;
  lowerMs: number;
  travelPx?: number;
};
export type LivePhase = "ready" | "lift" | "hold" | "lower";
type Reading = { phase: LivePhase; split?: PhaseSplit };
type Frame = { at: number; depth: number; y?: number };

// Resolve a hold only at the deepest observed turn. A slow, continuous
// reversal also spends time in this band, so trim the ramps on either side.
function plateau(frames: Frame[], peak: number) {
  const top = frames[peak].depth;
  let a = peak,
    b = peak;
  while (a > 0 && frames[a - 1].depth >= top - 2) a--;
  while (b + 1 < frames.length && frames[b + 1].depth >= top - 2) b++;
  let jitter = false;
  for (let i = a; i < b; i++) {
    const step = frames[i + 1].depth - frames[i].depth;
    if (i < peak ? step < 0 : step > 0) jitter = true;
  }
  if (!jitter) {
    a = b = peak;
    while (b + 1 < frames.length && frames[b + 1].depth === top) b++;
  }
  const duration = frames[b].at - frames[a].at;
  if (b - a >= 2 && duration >= 150) {
    // Quantized angles can sit on the same degree for many frames during
    // a slow turn. Require a distinct pause compared with the nearby ramp.
    let enter = a,
      exit = b;
    while (enter > 0 && frames[enter - 1].depth > top - 5) enter--;
    while (exit + 1 < frames.length && frames[exit + 1].depth > top - 5) exit++;
    const approach = frames[a].at - frames[enter].at;
    const departure = frames[exit].at - frames[b].at;
    if (duration > 2 * Math.max(approach, departure)) return { a, b };
  }
  return { a: peak, b: peak };
}

// Pixel y grows down the image. Require a coherent excursion in that
// direction for squats, push-ups and pulldowns, and up otherwise. Smooth
// isolated spikes and omit travel when the endpoints disagree or drift.
function travel(frames: Frame[], startY: number | undefined, down: boolean) {
  if (startY === undefined || !Number.isFinite(startY)) return;
  const y = [startY];
  for (const f of frames) {
    if (f.y === undefined || !Number.isFinite(f.y)) return;
    y.push(f.y);
  }
  const end = y[y.length - 1];
  const base = (startY + end) / 2;
  let span = 0,
    distance = 0,
    largestStep = 0,
    prev = startY;
  for (let i = 1; i < y.length - 1; i++) {
    const mid = [y[i - 1], y[i], y[i + 1]].sort((a, b) => a - b)[1];
    span = Math.max(span, down ? mid - base : base - mid);
    largestStep = Math.max(largestStep, Math.abs(mid - prev));
    distance += Math.abs(mid - prev);
    prev = mid;
  }
  distance += Math.abs(end - prev);
  largestStep = Math.max(largestStep, Math.abs(end - prev));
  if (
    span >= 8 &&
    Math.abs(startY - end) <= 0.3 * span &&
    distance <= 3.5 * span &&
    largestStep <= 0.65 * span
  )
    return Math.round(span);
}

// Check both sides of the turn in the direction of increasing depth.
// Require observed motion through the middle and reject double reversals.
function resolved(frames: Frame[], start: number, turn: number, step: 1 | -1) {
  if (
    Math.abs(turn - start) < 2 ||
    Math.abs(frames[turn].at - frames[start].at) < 100
  )
    return false;
  const end = frames[turn].depth;
  let deepest = frames[start].depth;
  let middle = false;
  for (let i = start; i !== turn; i += step) {
    const d = frames[i].depth;
    if (d < deepest - 12) return false;
    deepest = Math.max(deepest, d);
    if (d > frames[start].depth + 3 && d < end - 3) middle = true;
  }
  return middle;
}

function measure(
  frames: Frame[],
  peak: number,
  startY: number | undefined,
  id: number,
) {
  const down = lowerFirst(id);
  const last = frames.length - 1;
  const total = Math.round(frames[last].at - frames[0].at);
  if (total < 250 || total > 15000) return;
  if (
    peak === 0 ||
    peak === last ||
    frames[peak].depth -
      Math.max(frames[peak - 1].depth, frames[peak + 1].depth) >
      30
  )
    return;
  const { a, b } = plateau(frames, peak);
  if (!resolved(frames, 0, a, 1) || !resolved(frames, last, b, -1)) return;
  const first = Math.round(frames[a].at - frames[0].at);
  const second = Math.round(frames[b].at - frames[0].at);
  const split: PhaseSplit = {
    liftMs: down ? total - second : first,
    holdMs: second - first,
    lowerMs: down ? first : total - second,
  };
  const pixels = travel(frames, startY, down || familyOf(id) === "pulldown");
  if (pixels !== undefined) split.travelPx = pixels;
  return split;
}

// One meter per uninterrupted view of a single joint. Use the counter's
// existing gates and time only the interval from leaving ready to returning.
// The counter alone decides whether to issue a rep.
export function phaseMeter(id: number) {
  const down = lowerFirst(id);
  const supported = scored(id);
  // The press and raise start at the smaller angle, unlike pulls and squats.
  const normalize = (x: number) => (ascendingAngle(id) ? x : 180 - x);
  const effort = (depth: number) =>
    bendPhase(id, normalize(depth)) === "effort";
  const frames: Frame[] = [];
  let last = -Infinity,
    peak = 0;
  let anchor: Frame | undefined;
  let pending: { at: number; split: PhaseSplit } | undefined;
  function reset() {
    frames.length = peak = 0;
    anchor = pending = undefined;
  }
  return (
    angle: number,
    now: number,
    rep: boolean,
    y?: number,
    counterReady?: boolean,
  ): Reading => {
    if (
      !supported ||
      !Number.isFinite(now) ||
      !Number.isFinite(angle) ||
      angle < 0 ||
      angle > 180
    ) {
      reset();
      return { phase: "ready" };
    }
    const gap = now - last;
    last = now;
    // A rep may still count on a sparse stream. Do not estimate a split
    // across a gap large enough to hide the whole turn.
    if (gap <= 0 || gap > maxFrameGapMs || (frames.length && gap > 250))
      reset();
    const depth = normalize(angle);
    const frame = { depth, at: now, y };
    if (counterReady ?? bendPhase(id, angle) === "ready") {
      if (frames.length && anchor && effort(frames[peak].depth)) {
        frames.push(frame);
        const split = measure(frames, peak, anchor.y, id);
        if (split) pending = { at: now, split };
      }
      frames.length = peak = 0;
      anchor = frame;
      if (pending && now - pending.at > maxFrameGapMs) pending = undefined;
      if (rep && pending) {
        const { split } = pending;
        pending = undefined;
        return { phase: "ready", split };
      }
      return { phase: "ready" };
    }
    pending = undefined;
    if (
      !anchor ||
      rep ||
      frames.length >= 1800 ||
      (frames.length && now - frames[0].at > 15000)
    ) {
      reset();
      return { phase: "ready" };
    }
    frames.push(frame);
    if (depth > frames[peak].depth) peak = frames.length - 1;
    const max = frames[peak].depth;
    if (effort(max)) {
      if (max - depth >= 5) return { phase: down ? "lift" : "lower" };
      const { a, b } = plateau(frames, peak);
      if (b > a)
        return {
          phase: b === frames.length - 1 ? "hold" : down ? "lift" : "lower",
        };
    }
    return { phase: down ? "lower" : "lift" };
  };
}
