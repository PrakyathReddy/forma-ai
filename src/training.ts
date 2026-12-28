import { maxPlanItems, moves, validKg } from "./domain.ts";
import type { Log } from "./memory.ts";

// Only the session ledger travels with a synced workout. "form" is attached
// at read time from a separate, optional, profile-local collection.
export type FormSummary = {
  visibility?: number;
  n: number;
  score: number;
  range: number;
  spread: number;
  liftMs: number;
  lowerMs: number;
  holdMs: number;
  cues: number;
  resolved: number;
  side?: "left" | "right" | "mixed";
};
export type SetLog = {
  id: number;
  target: number;
  reps: number;
  camera: number;
  kg?: number;
  effort?: number;
  form?: FormSummary;
};
const int = (x: number, lo: number, hi: number) =>
  Number.isSafeInteger(x) && x >= lo && x <= hi;

export function validSummary(f: FormSummary, camera: number) {
  return (
    !!f &&
    typeof f === "object" &&
    !Array.isArray(f) &&
    int(f.n, 1, camera) &&
    int(f.score, 0, 100) &&
    int(f.range, 1, 180) &&
    int(f.spread, 0, 180) &&
    int(f.liftMs, 0, 60000) &&
    int(f.holdMs, 0, 60000) &&
    int(f.lowerMs, 0, 60000) &&
    int(f.cues, 0, f.n) &&
    int(f.resolved, 0, f.cues) &&
    (f.visibility === undefined || int(f.visibility, 0, 100)) &&
    (f.side === undefined || ["left", "right", "mixed"].includes(f.side)) &&
    Object.keys(f).every((k) =>
      [
        "n",
        "score",
        "range",
        "spread",
        "liftMs",
        "lowerMs",
        "holdMs",
        "cues",
        "resolved",
        "side",
        "visibility",
      ].includes(k),
    )
  );
}
export function usableForm(set: SetLog) {
  const f = set.form;
  return (
    !!f &&
    validSummary(f, set.camera) &&
    f.n >= 3 &&
    f.n >= set.reps * 0.8 &&
    f.side !== "mixed"
  );
}

export function validTraining(sets: unknown, reps: number): sets is SetLog[] {
  if (
    !Array.isArray(sets) ||
    !sets.length ||
    sets.length > maxPlanItems * 4 * 30 ||
    Object.keys(sets).length !== sets.length
  )
    return false;
  let sum = 0;
  for (const row of sets) {
    if (
      !row ||
      Object.getPrototypeOf(row) !== Object.prototype ||
      !Object.keys(row).every((k) =>
        ["id", "target", "reps", "camera", "kg", "effort", "form"].includes(k),
      ) ||
      !int(row.id, 0, moves.length - 1) ||
      !int(row.target, 1, 30) ||
      !int(row.reps, 1, row.target) ||
      !int(row.camera, 0, row.reps) ||
      (row.kg !== undefined && !validKg(row.kg)) ||
      (row.effort !== undefined && !int(row.effort, 1, 10)) ||
      (row.form !== undefined && !validSummary(row.form, row.camera))
    )
      return false;
    sum += row.reps;
  }
  return sum === reps;
}
// Also validate nested keys and totals before accepting anything from sync.
// Partial sets count towards reps but never towards completed sets.
export function ledgerMatches(
  rows: SetLog[],
  reps: number,
  camera: number | undefined,
  sets: number,
  totals: Log["exerciseReps"],
) {
  if (
    !validTraining(rows, reps) ||
    !totals ||
    rows.some((r) => Object.hasOwn(r, "form"))
  )
    return false;
  const counts: Record<number, number> = {};
  let cameras = 0,
    full = 0;
  for (const r of rows) {
    counts[r.id] = (counts[r.id] ?? 0) + r.reps;
    cameras += r.camera;
    full += Number(r.target === r.reps);
  }
  return (
    cameras === camera &&
    full === sets &&
    Object.keys(counts).every((k) => counts[+k] === totals[+k])
  );
}
