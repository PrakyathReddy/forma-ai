import test from "node:test";
import assert from "node:assert/strict";
import { handTestId, initial, moves } from "../src/domain.ts";
import { dayOf, validExerciseReps } from "../src/memory.ts";
import { progressDays, sampleLogs } from "../src/progress.ts";
import {
  adjustedFinish,
  logWorkout,
  record,
  recover,
  startWorkout,
  totalReps,
} from "../src/workout.ts";

const restore = (work) => recover(JSON.parse(JSON.stringify(work)), []);
const nextSet = (work) => record({ ...work, rest: 0 }, "all");
const adjust = (work, id, reps) =>
  adjustedFinish(work, [{ id, reps }], work.limits);

test("completed rounds, a manual finish and a partial next set have a single source of exercise counts", () => {
  let work = record(startWorkout(initial), "camera");
  for (let i = 0; i < initial.items.length; i++) work = nextSet(work);
  work = record({ ...restore(work), rest: 0 }, "manual");
  const partial = logWorkout(work, 1000);
  assert.deepEqual(partial.exerciseReps, { 0: 13, 1: 8, 2: 20, 4: 10 });
  assert.equal(partial.camera, 1);
  assert.equal(partial.reps, 51);
  assert.equal(partial.sets, 4);
  for (let i = 0; i < initial.items.length; i++) work = nextSet(work);
  const done = logWorkout(restore({ ...work, pendingAt: 1200 }), 1200);
  assert.deepEqual(done.exerciseReps, { 0: 24, 1: 16, 2: 40, 4: 20 });
  assert.equal(done.complete, true);
});

test("repeated adjustments carry partial work across a swap, resume and return to the same exercise", () => {
  let work = record(startWorkout(initial), "camera");
  work = adjust(work, 4, 5);
  work = record(record(work, "camera"), "manual");
  const changed = restore(adjust(work, 0, 3));
  const done = nextSet(changed);
  const log = logWorkout(done, 1234);
  assert.deepEqual(log.exerciseReps, { 0: 4, 4: 2 });
  assert.equal(log.banked, 3);
  assert.equal(log.reps, totalReps(done));
  assert.equal(log.camera, 2);
  assert.deepEqual(logWorkout(changed, 1234).exerciseReps, { 0: 1, 4: 2 });
});

test("older or malformed adjusted drafts retain totals without inventing a breakdown", () => {
  const draft = adjust(record(startWorkout(initial), "manual"), 5, 3);
  for (const bankedByExercise of [
    undefined,
    null,
    {},
    [1],
    { 0: 2 },
    { 0: "1" },
    { 0: -1, 1: 2 },
    { "00": 1 },
    { [handTestId]: 1 },
  ]) {
    const work = restore({ ...draft, bankedByExercise });
    assert.equal(work.banked, 1);
    assert.equal(work.bankedByExercise, undefined);
    const log = logWorkout(nextSet(adjust(work, 1, 3)), 2000);
    assert.equal(log.reps, 4);
    assert.equal(log.exerciseReps, undefined);
  }
});

const entry = (date, updates = {}) => ({
  date,
  title: "Workout",
  seconds: 70,
  reps: 10,
  sets: 1,
  complete: true,
  ...updates,
});

test("calendar bins include empty dates and partial sessions, and preserve legacy totals without double counting", () => {
  const now = new Date(2026, 0, 1, 12).getTime();
  const today = dayOf(now);
  const old = new Date(2025, 11, 30, 15).getTime();
  const logs = [
    entry(old),
    entry(old, { complete: false }),
    entry(old, { sessionId: "ab" }),
    entry(now, { sessionId: "ab", exerciseReps: { 0: 6, 1: 4 } }),
    entry(now - 1000, {
      sessionId: "cd",
      complete: false,
      exerciseReps: { 0: 10 },
    }),
    entry(now - 2000, { exerciseReps: { 0: 20 } }),
    entry(now + 1000),
    entry(NaN),
    entry(8.65e15),
    entry(-1),
    null,
    entry(now, { reps: 0 }),
    entry(now, { reps: -1 }),
    entry(now, { reps: 0.5 }),
  ];
  const before = structuredClone(logs);
  const days = progressDays(logs, today, 3, now);
  assert.deepEqual(
    days.map((d) => d.day),
    [today - 2, today - 1, today],
  );
  assert.deepEqual(
    days.map((d) => d.sessions),
    [2, 0, 3],
  );
  assert.deepEqual(
    days.map((d) => d.complete),
    [1, 0, 2],
  );
  assert.deepEqual(
    days.map((d) => d.reps),
    [20, 0, 30],
  );
  assert.deepEqual(
    days.map((d) => d.seconds),
    [140, 0, 210],
  );
  assert.deepEqual(
    days.map((d) => d.sets),
    [2, 0, 3],
  );
  assert.deepEqual(
    days.map((d) => d.exerciseReps),
    [{}, {}, { 0: 16, 1: 4 }],
  );
  assert.equal(days[2].logs[2].exerciseReps, undefined);
  assert.deepEqual(before, logs);
  assert.deepEqual(progressDays(logs, today, 0), []);
});

test("a spring clock change and both occurrences of the autumn hour stay on the correct local days", () => {
  const tz = process.env.TZ;
  try {
    process.env.TZ = "America/New_York";
    for (const [before, after] of [
      ["2026-03-08T01:45:00-05:00", "2026-03-08T03:15:00-04:00"],
      ["2026-11-01T01:45:00-04:00", "2026-11-01T01:15:00-05:00"],
    ]) {
      const today = dayOf(Date.parse(after));
      const logs = [entry(Date.parse(before)), entry(Date.parse(after))];
      assert.deepEqual(
        progressDays(logs, today + 1, 3).map((d) => d.sessions),
        [0, 2, 0],
      );
    }
  } finally {
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  }
});

test("the illustrative year is repeatable, spans leap day and uses only catalog exercises", () => {
  const today = dayOf(new Date(2024, 10, 12).getTime());
  const sample = sampleLogs(today);
  assert.deepEqual(sample, sampleLogs(today));
  const days = progressDays(sample, today, 365);
  assert.equal(
    days.reduce((n, d) => n + d.sessions, 0),
    sample.length,
  );
  assert.ok(days.at(-1).sessions);
  assert.ok(days.some((d) => d.sessions > 1));
  assert.ok(sample.every((l) => validExerciseReps(l.exerciseReps, l.reps)));
  // The historical sample year deliberately covers the original nine. It
  // must not fabricate completed beta lifts just because they now exist.
  assert.deepEqual(
    [...new Set(sample.flatMap((l) => Object.keys(l.exerciseReps)))].sort(),
    moves.slice(0, 9).map((_, id) => String(id)),
  );
  const monday = days.findIndex((d) => (d.day + 3) % 7 === 0);
  for (let i = monday; i + 7 <= days.length; i += 7) {
    const active = days.slice(i, i + 7).filter((d) => d.sessions).length;
    assert.ok(active >= 3 && active <= 5);
  }
});
