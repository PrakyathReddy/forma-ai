import type { RepMetrics, Trial } from "./formMetrics.ts";
import { scored } from "./movementProfiles.ts";

// Ratios compare this person's own measured excursions and times. There is
// no target joint angle, prescribed speed, external weight or population norm.
export type Reference = {
  first: number;
  range: number;
  liftMs: number;
  lowerMs: number;
  holdMs: number;
};
export type Match = {
  range: number;
  tempo: number;
  score: number;
};
type Comparable = (a?: Trial, b?: Trial) => boolean;
export const arcOf = (r: RepMetrics) => r.fullRange ?? r.range;
const similarity = (a: number, b: number) => Math.min(a, b) / Math.max(a, b);
const median = (a: number[]) => [...a].sort((x, y) => x - y)[1];

export function compareToReference(
  current: RepMetrics,
  reference: Reference,
): Match | undefined {
  if (
    ![{ ...current, range: arcOf(current) }, reference].every(
      (x) =>
        Number.isFinite(x.range) &&
        x.range >= 15 &&
        x.range <= 180 &&
        x.liftMs >= 100 &&
        x.lowerMs >= 100 &&
        x.holdMs >= 0 &&
        x.liftMs + x.lowerMs + x.holdMs <= 15000,
    ) ||
    !Number.isFinite(current.score) ||
    current.score < 0 ||
    current.score > 100
  )
    return;
  const range = similarity(arcOf(current), reference.range);
  // Compare both directions independently. An equally long rep with a
  // much faster return is meaningfully different. A deliberate pause can
  // change total time, so display it separately rather than penalizing it.
  const tempo =
    (similarity(current.liftMs, reference.liftMs) +
      similarity(current.lowerMs, reference.lowerMs)) /
    2;
  return {
    range: Math.round(100 * range),
    tempo: Math.round(100 * tempo),
    score: Math.round((current.score + 100 * range + 100 * tempo) / 3),
  };
}

function eligible(t: Trial | undefined): t is Trial & { metrics: RepMetrics } {
  const r = t?.metrics;
  return !!(
    t &&
    scored(t.id) &&
    r &&
    r.segment &&
    r.replay &&
    r.replay.frames.length >= 8 &&
    (r.visibility ?? 0) >= 80 &&
    (r.visibility ?? 0) <= 100 &&
    (r.side === "left" || r.side === "right") &&
    Number.isFinite(r.score) &&
    r.score >= 0 &&
    r.score <= 100 &&
    r.liftMs >= 100 &&
    r.lowerMs >= 100 &&
    r.holdMs >= 0 &&
    r.liftMs + r.holdMs + r.lowerMs <= 15000 &&
    arcOf(r) >= 15 &&
    arcOf(r) <= 180
  );
}

// Reference is immutable within an uninterrupted, comparable sequence. A
// manual rep, missing sample, screen rotation, pause or loss of view resets it.
// Carry only four numbers and a rep number, so a long set can't pin old replays.
export function assessTrial(
  previous: Trial[],
  trial: Trial,
  comparable: Comparable,
): Trial {
  if (!eligible(trial)) return trial;
  const b = previous.at(-1),
    a = previous.at(-2);
  if (!eligible(b) || !comparable(b, trial))
    return { ...trial, establishing: 1 };
  if (b.reference) {
    const match = compareToReference(trial.metrics, b.reference);
    return match ? { ...trial, reference: b.reference, match } : trial;
  }
  if (!eligible(a) || !comparable(a, b)) return { ...trial, establishing: 2 };
  const rows = [a.metrics, b.metrics, trial.metrics];
  const ranges = rows.map(arcOf);
  const range = median(ranges);
  const repeatable = (data: number[], relative: number, floor: number) =>
    Math.max(...data) - Math.min(...data) <=
    Math.max(floor, relative * median(data));
  const lifts = rows.map((r) => r.liftMs),
    lowers = rows.map((r) => r.lowerMs);
  if (
    !repeatable(ranges, 0.15, 6) ||
    !repeatable(lifts, 0.35, 120) ||
    !repeatable(lowers, 0.35, 120) ||
    rows.some((r) => r.score < 75)
  )
    return { ...trial, establishing: 2, variable: true };
  return {
    ...trial,
    reference: {
      first: a.number,
      range,
      liftMs: median(lifts),
      lowerMs: median(lowers),
      holdMs: median(rows.map((r) => r.holdMs)),
    },
  };
}
