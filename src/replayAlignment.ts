import { type RepMetrics } from "./formMetrics.ts";
import { type ReplayFrame } from "./repReplay.ts";
import { firstPhase, duration } from "./repInsights.ts";
import { mechanicsKey, type MechanicsKey } from "./biomechanics.ts";

// Evaluate only the playback clocks. No angle, point or score is interpolated.
type Split = Pick<RepMetrics, "liftMs" | "lowerMs" | "holdMs">;
export function phaseBounds(id: number, metrics: RepMetrics) {
  const start = firstPhase(id, metrics);
  return [0, start, start + metrics.holdMs, duration(metrics)] as const;
}
export function reliableClock(r: Split & Pick<RepMetrics, "replay">) {
  const frames = r.replay?.frames;
  return !!(
    frames &&
    frames.length >= 5 &&
    r.liftMs >= 100 &&
    r.lowerMs >= 100 &&
    r.holdMs >= 0 &&
    frames[0].ms === 0 &&
    frames.at(-1)!.ms === r.liftMs + r.lowerMs + r.holdMs &&
    frames.every(
      (f, i) =>
        Number.isFinite(f.ms) &&
        (i === 0 ||
          (f.ms > frames[i - 1].ms && f.ms - frames[i - 1].ms <= 250)),
    )
  );
}

// Match the relative position within each timed phase. At the two exact
// boundaries we can compare the turn itself, even without a shared hold.
export function phaseTime(
  id: number,
  from: RepMetrics,
  to: RepMetrics,
  time: number,
) {
  const [, turn, exit, end] = phaseBounds(id, from);
  const [, otherTurn, otherExit, otherEnd] = phaseBounds(id, to);
  if (!(time >= 0 && time <= end)) return;
  if (time <= turn) return (time / turn) * otherTurn;
  if (time < exit) {
    if (otherExit === otherTurn) return;
    return (
      otherTurn + ((time - turn) / (exit - turn)) * (otherExit - otherTurn)
    );
  }
  return otherExit + ((time - exit) / (end - exit)) * (otherEnd - otherExit);
}

export function matchedSample(
  id: number,
  current: RepMetrics,
  previous: RepMetrics,
  ms: number,
  align: boolean,
) {
  const target = align ? phaseTime(id, current, previous, ms) : ms;
  if (target === undefined || target > duration(previous) || target < 0) return;
  const [, turn, exit] = phaseBounds(id, previous);
  let closest: ReplayFrame | undefined;
  // Avoid matching a stale sample across a dropout or opposite movement.
  for (const f of previous.replay?.frames ?? []) {
    if (!align && f.ms > target) break;
    if (
      align &&
      ((target < turn && f.ms > turn) ||
        (target > exit && f.ms < exit) ||
        (target > turn && target < exit && (f.ms < turn || f.ms > exit)))
    )
      continue;
    if (
      Math.abs(f.ms - target) <= 90 &&
      (!closest || Math.abs(f.ms - target) < Math.abs(closest.ms - target))
    )
      closest = f;
  }
  return closest;
}

// These are measured segments for the secondary check, separate from the
// primary angle used for the counter. A line never fills an invisible point.
export function checkSegments(
  key: MechanicsKey,
  joint: number,
): [number, number][] {
  const s = key === "squat" ? joint - 12 : joint;
  const hip = s + 12;
  switch (key) {
    case "squat":
      return [[s, hip]];
    case "pushup":
      return [
        [s, hip],
        [hip, s + 16],
      ];
    case "curl":
      return [
        [s, hip],
        [s, s + 2],
      ];
    case "hinge":
      return [
        [hip, s + 14],
        [s + 14, s + 16],
      ];
    case "press":
      return [
        [11, 13],
        [13, 15],
        [12, 14],
        [14, 16],
      ];
  }
}
export function evidenceFor(id: number, r: RepMetrics) {
  const m = r.biomechanics,
    clip = r.replay;
  if (
    !clip ||
    !m?.window ||
    m.key !== mechanicsKey(id) ||
    !m.direction ||
    m.visibility < 80 ||
    !reliableClock(r)
  )
    return;
  const { startMs, endMs } = m.window;
  if (startMs < 0 || endMs > duration(r) || endMs - startMs < 125) return;
  const mid = (startMs + endMs) / 2,
    segments = checkSegments(m.key, clip.joint);
  const frame = clip.frames
    .filter(
      (f) =>
        f.ms >= startMs &&
        f.ms <= endMs &&
        segments.every(([a, b]) => f.points[a] && f.points[b]),
    )
    .sort((a, b) => Math.abs(a.ms - mid) - Math.abs(b.ms - mid))[0];
  if (frame)
    return {
      startMs,
      endMs,
      frame,
      segments,
      label: m.label,
      degrees: m.degrees,
    };
}
