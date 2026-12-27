import test from "node:test";
import assert from "node:assert/strict";
import { initial } from "../src/domain.ts";
import { durationSeconds } from "../src/backup.ts";
import {
  countdown,
  timeLeft,
  exercise,
  finished,
  fits,
  logWorkout,
  proposeFinish,
  record,
  recover,
  startWorkout,
  totalReps,
} from "../src/workout.ts";

const fresh = () => startWorkout(initial);
const limits = { seconds: 90, standing: true, quiet: true, avoid: [2] };
const reload = (w) => recover(JSON.parse(JSON.stringify(w)), []);
const four = () =>
  Array.from({ length: 4 }).reduce((w) => record(w, "camera"), fresh());

test("restoring an interruption keeps exact source counts, including a manual set completion", () => {
  const w = reload(four());
  assert.equal(totalReps(w), 4);
  const next = record(w, "all");
  assert.equal(totalReps(next), 12);
  assert.equal(next.camera, 4);
  assert.equal(next.index, 1);
  assert.equal(next.rest, 30);
  assert.deepEqual(record(next, "manual"), next);
  assert.equal(logWorkout(next, 0).sets, 1);
  assert.equal(logWorkout(next, 0).complete, false);
});
test("a mid-set adjustment and another correction carry each completed rep exactly once", () => {
  const w = four();
  const a = proposeFinish(w, limits, 90000, 4000);
  assert.equal(a.banked, 4);
  assert.equal(a.camera, 4);
  assert.equal(a.deadline, 90000);
  assert.deepEqual(
    a.plan.items.map((x) => x.id),
    [0, 4],
  );
  assert.ok(a.plan.items[0].reps <= 8);
  assert.ok(durationSeconds(a.plan) <= 86);
  const b = proposeFinish(
    record(a, "manual"),
    { ...limits, avoid: [0, 2] },
    a.deadline,
    11000,
  );
  assert.equal(totalReps(b), 5);
  assert.equal(exercise(b).id, 4);
  const completed = record(reload(b), "all");
  const entry = logWorkout(completed, 14000);
  assert.equal(finished(completed), true);
  assert.equal(entry.reps, 5 + b.plan.items[0].reps);
  assert.equal(entry.camera, 4);
  assert.equal(entry.banked, 5);
  assert.equal(entry.adapted, true);
  assert.equal(entry.complete, true);
  assert.equal(recover(a, [entry]), null);
  assert.equal(entry.sets, 1);
});
test("a time limit covers inference, review, pending rest and all inter-set rests", () => {
  const onBreak = record(fresh(), "all");
  const result = proposeFinish(onBreak, limits, 90000, 10000);
  assert.equal(result.rest, 30);
  assert.ok(durationSeconds(result.plan) + 30 <= 80);
  assert.equal(fits(result, 10000), true);
  assert.equal(fits(result, 60000), false);
  assert.equal(proposeFinish(onBreak, limits, 90000, 59000), null);
  assert.equal(proposeFinish(fresh(), limits, 90000, 87000), null);
});
test("unavailable movements never create a new exercise or a phantom win for the saved backup", () => {
  const work = startWorkout(
    initial,
    {
      plan: { title: "Small", rounds: 1, items: [{ id: 0, reps: 8 }] },
      limits,
      cue: "Temporary private note",
    },
    "existing",
  );
  assert.ok(!JSON.stringify(work).includes("Temporary private note"));
  assert.equal(
    proposeFinish(work, { ...limits, avoid: [0] }, undefined, 0),
    null,
  );
  const next = proposeFinish(record(work, "manual"), limits, 90000, 3500);
  assert.equal(next.plan.items[0].reps, 7);
  assert.equal(logWorkout(record(next, "all"), 10000).memoryId, undefined);
  assert.equal(logWorkout(record(next, "all"), 10000).backup, true);
});
test("invalid or finished snapshots are ignored and no second-round work is replayed", () => {
  const w = four();
  for (const override of [
    { count: 12 },
    { index: -1 },
    { index: 8 },
    { camera: 5 },
    { banked: 10 },
    { rest: 31 },
    { plan: null },
    { seconds: NaN },
    { limits: {} },
  ])
    assert.equal(recover({ ...w, ...override }, []), null);
  let run = fresh();
  for (let i = 0; i < 5; i++) run = record({ ...run, rest: 0 }, "all");
  assert.equal(totalReps(run), 62);
  const finish = proposeFinish(run, limits, 90000, 2000);
  assert.equal(finish.priorSets, 5);
  assert.equal(exercise(finish).id, 4);
  assert.equal(totalReps(finish), 62);
});

test("display the last fraction of a second without spending it in a proposal", () => {
  assert.equal(timeLeft(60000, 59001), 0);
  assert.equal(countdown(60000, 59001), 1);
  assert.equal(countdown(60000, 59999), 1);
  assert.equal(countdown(60000, 60000), 0);
  assert.equal(countdown(60000, 60001), 0);
});

test("only an unlogged pending finish can reopen at the final count", () => {
  const work = startWorkout({
    title: "Quick",
    rounds: 1,
    items: [{ id: 0, reps: 3 }],
  });
  const end = record(record(work, "camera"), "all");
  const pending = { ...end, pendingAt: 1750000000000 };
  assert.equal(reload(end), null);
  const restored = reload(pending);
  assert.equal(restored.pendingAt, pending.pendingAt);
  const log = logWorkout(restored, restored.pendingAt);
  assert.deepEqual(log, logWorkout(end, pending.pendingAt));
  assert.equal(log.complete, true);
  assert.equal(log.reps, 3);
  assert.equal(log.camera, 1);
  assert.equal(recover(pending, [log]), null);
  for (const invalid of [
    { count: 1 },
    { rest: 1 },
    { index: 2 },
    { pendingAt: -1 },
    { pendingAt: "123" },
  ])
    assert.equal(reload({ ...pending, ...invalid }), null);
  assert.equal(reload({ ...work, pendingAt: 100 }), null);
});
