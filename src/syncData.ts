import { ledgerMatches } from "./training.ts";
import { maxPlanItems, moves, validPlan, type Plan } from "./domain.ts";
import { validLimits, type Limits } from "./backup.ts";
import {
  validExerciseReps,
  validMemory,
  type Log,
  type Memory,
} from "./memory.ts";
import { recover, type Workout } from "./workout.ts";

export type SyncData = {
  plan: Plan;
  memory: Memory | null;
  restDay: number | null;
  activity: Log[];
  inProgress: Workout | null;
};

// Keep this allowlist independent of the runtime types. New local fields
// (for example a recording or pose samples) need explicit review before sync.
function plain(value: unknown) {
  return (
    !!value &&
    typeof value === "object" &&
    (Object.getPrototypeOf(value) === Object.prototype ||
      Object.getPrototypeOf(value) === null)
  );
}
function only(value: object, fields: string[]) {
  return (
    plain(value) && Object.keys(value).every((key) => fields.includes(key))
  );
}
function dense(items: unknown[], max: number) {
  if (!Array.isArray(items) || items.length > max) return false;
  const keys = Object.keys(items);
  return (
    keys.length === items.length && keys.every((key, i) => key === String(i))
  );
}
const id = (v: string) =>
  typeof v === "string" && /^[A-Za-z0-9_.:-]{1,128}$/.test(v);
const integer = (v: number, max: number) =>
  Number.isSafeInteger(v) && v >= 0 && v <= max;
const maxDate = 8.64e15;
const maxSeconds = 86400;
const maxSets = maxPlanItems * 4;

function plan(p: Plan) {
  return (
    only(p, ["title", "rounds", "items"]) &&
    dense(p.items, maxPlanItems) &&
    validPlan(p) &&
    p.items.every((item) => only(item, ["id", "reps", "kg"]))
  );
}
function limits(l: Limits) {
  return (
    only(l, ["seconds", "quiet", "standing", "avoid"]) &&
    dense(l.avoid, moves.length) &&
    validLimits(l)
  );
}
function memory(m: Memory) {
  return (
    only(m, ["id", "cue", "plan", "limits"]) &&
    id(m.id) &&
    plan(m.plan) &&
    limits(m.limits) &&
    validMemory(m)
  );
}

function log(l: Log) {
  return (
    only(l, [
      "date",
      "title",
      "seconds",
      "reps",
      "sets",
      "complete",
      "sessionId",
      "camera",
      "adapted",
      "banked",
      "backup",
      "memoryId",
      "exerciseReps",
      "training",
    ]) &&
    (l.training === undefined ||
      ledgerMatches(l.training, l.reps, l.camera, l.sets, l.exerciseReps)) &&
    integer(l.date, maxDate) &&
    integer(l.seconds, maxSeconds) &&
    typeof l.title === "string" &&
    !!l.title.trim() &&
    l.title.length <= 40 &&
    integer(l.reps, maxSets * 30) &&
    l.reps > 0 &&
    integer(l.sets, maxSets) &&
    typeof l.complete === "boolean" &&
    (l.sessionId === undefined || id(l.sessionId)) &&
    (l.memoryId === undefined || id(l.memoryId)) &&
    (l.camera === undefined || integer(l.camera, l.reps)) &&
    (l.banked === undefined || integer(l.banked, l.reps)) &&
    (l.adapted === undefined || typeof l.adapted === "boolean") &&
    (l.backup === undefined || typeof l.backup === "boolean") &&
    (l.exerciseReps === undefined ||
      (plain(l.exerciseReps) && validExerciseReps(l.exerciseReps, l.reps)))
  );
}

function draft(w: Workout, activity: Log[]) {
  // A failed Activity write (pendingAt) must be retried on the source device.
  return (
    only(w, [
      "id",
      "plan",
      "limits",
      "memoryId",
      "backup",
      "adapted",
      "deadline",
      "index",
      "count",
      "banked",
      "bankedByExercise",
      "priorSets",
      "training",
      "camera",
      "seconds",
      "rest",
    ]) &&
    id(w.id) &&
    (w.memoryId === undefined || id(w.memoryId)) &&
    plan(w.plan) &&
    limits(w.limits) &&
    integer(w.seconds, maxSeconds) &&
    (w.deadline === undefined || integer(w.deadline, maxDate)) &&
    (w.bankedByExercise === undefined || plain(w.bankedByExercise)) &&
    // Recovery returns a copy when it has to discard a malformed breakdown.
    recover(w, activity) === w
  );
}

export function validSyncData(value: unknown): value is SyncData {
  const data = value as SyncData;
  if (
    !only(data, ["plan", "memory", "restDay", "activity", "inProgress"]) ||
    !plan(data.plan) ||
    (data.memory !== null && !memory(data.memory)) ||
    (data.restDay !== null && !integer(data.restDay, maxDate / 86400000)) ||
    !dense(data.activity, 12_000)
  )
    return false;
  const ids = new Set<string>();
  for (const entry of data.activity) {
    if (!log(entry)) return false;
    if (entry.sessionId !== undefined) {
      if (ids.has(entry.sessionId)) return false;
      ids.add(entry.sessionId);
    }
  }
  return data.inProgress === null || draft(data.inProgress, data.activity);
}
