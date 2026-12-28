import test from "node:test";
import assert from "node:assert/strict";
import { initial, handTestId } from "../src/domain.ts";
import {
  adjustedFinish,
  startWorkout,
  record,
  logWorkout,
} from "../src/workout.ts";
import { validSyncData } from "../src/syncData.ts";

const plan = { title: "Short set", rounds: 1, items: [{ id: 0, reps: 3 }] };
const memory = {
  id: "backup-1",
  plan,
  cue: "After class",
  limits: { seconds: 60, quiet: true, standing: true, avoid: [1, 2] },
};
const fresh = {
  plan: initial,
  memory: null,
  restDay: null,
  activity: [],
  inProgress: null,
};
const partial = record(startWorkout(initial), "camera");
const saved = logWorkout(
  record(startWorkout(plan, memory, memory.id), "all"),
  20000,
);
const adjusted = adjustedFinish(partial, plan.items, memory.limits, 90000);
const snapshot = {
  ...fresh,
  memory,
  restDay: 20006,
  activity: [saved],
  inProgress: adjusted,
};

test("sync accepts genuine plans, saved backups, adjusted progress and older summary-only activity", () => {
  const legacy = {
    date: 1000,
    title: "Older session",
    seconds: 125,
    reps: 3,
    sets: 1,
    complete: true,
  };
  for (const v of [
    fresh,
    snapshot,
    JSON.parse(JSON.stringify(snapshot)),
    {
      ...snapshot,
      inProgress: partial,
      activity: [saved, legacy, { ...legacy, date: 2000 }],
    },
    { ...fresh, activity: [logWorkout(partial, 10000)] },
  ]) {
    assert.equal(validSyncData(v), true);
  }
});

test("private or unsupported fields are rejected at every nesting level", () => {
  for (const route of [
    "",
    "plan",
    "plan.items",
    "plan.items.0",
    "memory",
    "memory.plan",
    "memory.plan.items.0",
    "memory.limits",
    "memory.limits.avoid",
    "activity",
    "activity.0",
    "activity.0.exerciseReps",
    "inProgress",
    "inProgress.plan.items.0",
    "inProgress.limits",
    "inProgress.bankedByExercise",
  ]) {
    const candidate = JSON.parse(JSON.stringify(snapshot));
    const target = route
      ? route.split(".").reduce((v, k) => v[k], candidate)
      : candidate;
    target.rawPose = [0.2, 0.5];
    assert.equal(validSyncData(candidate), false, route);
  }
});

test("sync refuses duplicate sessions, completed drafts and malformed or unsafe counters", () => {
  for (const invalid of [
    null,
    true,
    {},
    { ...fresh, activity: null },
    { ...fresh, activity: [null] },
    { ...fresh, activity: [{}] },
    { ...fresh, memory: {} },
    { ...fresh, restDay: -1 },
    { ...fresh, restDay: 1e20 },
    { ...fresh, plan: { ...plan, items: [null] } },
    { ...fresh, plan: { ...plan, items: [{ id: handTestId, reps: 1 }] } },
    { ...snapshot, memory: { ...memory, cue: "x".repeat(101) } },
    {
      ...snapshot,
      memory: { ...memory, limits: { ...memory.limits, avoid: [handTestId] } },
    },
    { ...snapshot, activity: [saved, saved] },
    { ...snapshot, inProgress: record(startWorkout(plan), "all") },
    { ...snapshot, inProgress: { ...partial, pendingAt: 123 } },
    { ...snapshot, inProgress: { ...partial, id: saved.sessionId } },
    { ...snapshot, inProgress: { ...adjusted, bankedByExercise: { 0: 5 } } },
    {
      ...snapshot,
      inProgress: { ...adjusted, deadline: Number.MAX_SAFE_INTEGER },
    },
    { ...snapshot, inProgress: { ...adjusted, count: 50 } },
    { ...snapshot, activity: new Array(5) },
    ...[
      { sessionId: "" },
      { memoryId: "a".repeat(129) },
      { date: Infinity },
      { seconds: NaN },
      { sets: 1.5 },
      { camera: 4 },
      { complete: 1 },
      { reps: 0 },
      { exerciseReps: { 0: 1 } },
      { exerciseReps: { [handTestId]: 3 } },
    ].map((change) => ({ ...fresh, activity: [{ ...saved, ...change }] })),
  ]) {
    assert.equal(validSyncData(invalid), false);
  }
});
