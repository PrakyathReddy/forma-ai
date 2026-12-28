import { assessTrial } from "./repMatch.ts";
import type { Trial, RepMetrics } from "./formMetrics.ts";
import { familyOf, lowerFirst } from "./movementProfiles.ts";
import { sameView } from "./repReplay.ts";
import type { LiftCue } from "./liftCues.ts";

export type Correction = Exclude<LiftCue, "repeat" | "view">;
export type Comparison = {
  label: string;
  before: string;
  after: string;
  resolved?: Correction;
};
export const timeLabel = (ms: number) =>
  (ms / 1000).toFixed(2).replace(/0$/, "") + " s";
export const duration = (r: RepMetrics) => r.liftMs + r.lowerMs + r.holdMs;
export const firstPhase = (id: number, r: RepMetrics) =>
  lowerFirst(id) ? r.lowerMs : r.liftMs;
export const movingJoint = (id: number, joint: number) =>
  lowerFirst(id) ? joint : joint + 4;

// Keep replay memory bounded independently of workout duration. Only scalar
// measurements survive eviction, never a serialized video or a user profile.
export function appendTrial(previous: Trial[], trial: Trial) {
  const list = [...previous, assessTrial(previous, trial, comparable)];
  let remaining = 8;
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i].metrics;
    if (m?.replay && remaining-- <= 0) {
      const { replay, segment, ...summary } = m;
      list[i] = { ...list[i], metrics: summary };
      break;
    }
  }
  return list;
}

// Same uninterrupted set, consecutive camera counts, comparable orientation
// and image scale. A manual rep or the loss of a joint breaks the link.
export function comparable(a: Trial | undefined, b: Trial | undefined) {
  const x = a?.metrics,
    y = b?.metrics;
  return !!(
    a &&
    b &&
    a.set === b.set &&
    a.id === b.id &&
    b.number === a.number + 1 &&
    x?.segment &&
    x.side === y?.side &&
    x.segment === y?.segment &&
    x.replay &&
    y.replay &&
    sameView(x.replay, y.replay, a.id)
  );
}
const extra = (r: RepMetrics) =>
  r.path - Math.abs(r.start - r.turn) - Math.abs(r.finish - r.turn);
const gap = (r: RepMetrics) => Math.abs(r.start - r.finish);
const degrees = (n: number) => n + "°";
export function compareReps(
  a: Trial | undefined,
  b: Trial | undefined,
): Comparison | undefined {
  if (!comparable(a, b)) return;
  const x = a!.metrics!,
    y = b!.metrics!;
  const key = x.focus;
  // Never say that a cue resolved just because the score changed or the
  // person cut the movement short. These noise filters are UX heuristics.
  const similar =
    Math.abs(y.range - x.range) <= 0.15 * x.range &&
    (x.fullRange === undefined ||
      y.fullRange === undefined ||
      Math.abs(y.fullRange - x.fullRange) <= 0.15 * x.fullRange);
  const changed = (better: boolean) =>
    better &&
    similar &&
    y.focus === "repeat" &&
    key !== "view" &&
    key !== "repeat"
      ? key
      : undefined;
  if (key === "elbow" || key === "torso") {
    if (x.drift === undefined || y.drift === undefined) return;
    return {
      label: key === "elbow" ? "Upper-arm swing" : "Torso movement",
      before: degrees(x.drift),
      after: degrees(y.drift),
      resolved: changed(x.drift - y.drift >= 6),
    };
  }
  if (key === "return" || key === "smooth") {
    const diff = key === "return" ? gap : extra;
    return {
      label: key === "return" ? "End angle difference" : "Extra motion",
      before: degrees(diff(x)),
      after: degrees(diff(y)),
      resolved: changed(diff(x) - diff(y) >= 6),
    };
  }
  if (key === "lower" || key === "slowReturn") {
    return {
      label: familyOf(a!.id) === "pulldown" ? "Return time" : "Lowering time",
      before: timeLabel(x.lowerMs),
      after: timeLabel(y.lowerMs),
      resolved: changed(y.lowerMs - x.lowerMs >= 250),
    };
  }
  return {
    label: "Rep time",
    before: timeLabel(duration(x)),
    after: timeLabel(duration(y)),
  };
}
