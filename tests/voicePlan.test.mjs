import { equipmentIds } from "../src/backup.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { initial, validPlan, moves } from "../src/domain.ts";
import {
  logWorkout,
  record,
  recover,
  startWorkout,
  totalReps,
} from "../src/workout.ts";
import {
  estimatePace,
  proposeVoiceFinish,
  voiceDuration,
  voiceFits,
} from "../src/voicePlan.ts";

const minute = { seconds: 60, avoid: [], quiet: false, standing: false };
const squats = (count) =>
  Array.from({ length: count }).reduce(
    (w) => record(w, "camera"),
    startWorkout(initial),
  );

test("pace uses the three most recent full cycles and never rewards rushing", () => {
  assert.equal(estimatePace([0, 1000, 2000, 3000]), 4);
  assert.equal(estimatePace([0, 1000, 2000, 3000, 8500, 14300]), 6);
  assert.equal(estimatePace([50, 4050, 16050, 20050]), 4);
  assert.equal(estimatePace([0, 4000, 8000]), undefined);
  for (const end of [NaN, Infinity, 0, 8000, 8010, 24000])
    assert.equal(estimatePace([0, 4000, 8000, end]), undefined);
});

test("a spoken minute keeps eight reps, a break and review time, then rechecks on acceptance", () => {
  const work = squats(8);
  const slow = proposeVoiceFinish(work, minute, 60000, 8000, 15, 6);
  const normal = proposeVoiceFinish(work, minute, 60000, 8000, 15, undefined);
  assert.deepEqual(slow.plan.items, [{ id: 0, reps: 3 }]);
  assert.deepEqual(normal.plan.items, [{ id: 0, reps: 4 }]);
  assert.equal(voiceDuration(slow, 6), 33);
  assert.equal(voiceFits(slow, 27000, 6), true);
  assert.equal(voiceFits(slow, 27001, 6), false);
  assert.equal(work.count, 8);
  assert.equal(work.rest, 0);
  assert.equal(slow.banked, 8);
  assert.equal(slow.rest, 15);
  assert.equal(slow.id, work.id);
  const restored = recover(JSON.parse(JSON.stringify(slow)), []);
  assert.equal(totalReps(restored), 8);
  const log = logWorkout(record({ ...restored, rest: 0 }, "all"), 59000);
  assert.equal(log.reps, 11);
  assert.equal(log.camera, 8);
  assert.equal(log.complete, true);
  assert.equal(log.adapted, true);
});

test("a skipped movement cannot donate its pace, completed reps or excluded exercises", () => {
  const limits = { ...minute, standing: true, quiet: true, avoid: [0] };
  const work = squats(8);
  const change = proposeVoiceFinish(work, limits, 60000, 5000, 0, 9);
  assert.deepEqual(change.plan.items, [{ id: 4, reps: 10 }]);
  assert.equal(voiceDuration(change, undefined), 40);
  assert.equal(totalReps(change), 8);
  assert.equal(
    proposeVoiceFinish(work, { ...limits, avoid: [0, 4] }, 60000, 5000, 0, 9),
    null,
  );
  const after = record(change, "camera");
  const corrected = proposeVoiceFinish(
    after,
    limits,
    undefined,
    21000,
    0,
    undefined,
  );
  assert.equal(corrected.deadline, 60000);
  assert.equal(totalReps(corrected), 9);
  assert.deepEqual(corrected.plan.items, [{ id: 4, reps: 6 }]);
});

test("no plan borrows time from an existing or explicit rest or a spent deadline", () => {
  const work = { ...squats(12), rest: 17 };
  assert.equal(
    proposeVoiceFinish(work, minute, 60000, 0, 10, undefined).rest,
    17,
  );
  assert.equal(
    proposeVoiceFinish(work, minute, 60000, 0, 22, undefined).rest,
    22,
  );
  for (const rest of [-1, 10.2, NaN, 31])
    assert.equal(
      proposeVoiceFinish(work, minute, 60000, 0, rest, undefined),
      null,
    );
  for (const now of [11001, 59000, 60000, 70000])
    assert.equal(
      proposeVoiceFinish(work, minute, 60000, now, 30, undefined),
      null,
    );
});

test("varying time budgets only shorten the eligible set and preserve progress", () => {
  let work = startWorkout(initial);
  for (let i = 0; i < 7; i++) work = record({ ...work, rest: 0 }, "all");
  work = record({ ...work, rest: 0 }, "manual");
  const prior = totalReps(work);
  let prev = 0;
  for (let seconds = 15; seconds <= 180; seconds++) {
    const limit = { ...minute, seconds };
    const next = proposeVoiceFinish(
      work,
      limit,
      seconds * 1000,
      0,
      0,
      undefined,
    );
    if (seconds < 19) {
      assert.equal(next, null);
      continue;
    }
    assert.ok(validPlan(next.plan));
    assert.equal(next.plan.rounds, 1);
    assert.equal(next.plan.items.length, 1);
    const [{ id, reps }] = next.plan.items;
    assert.equal(id, 2);
    assert.ok(reps >= prev && reps <= 19);
    prev = reps;
    assert.ok(voiceDuration(next, undefined) <= Math.min(seconds - 15, 60));
    assert.equal(next.priorSets, 7);
    assert.equal(totalReps(next), prior);
  }
  const done = record(work, "all");
  assert.equal(proposeVoiceFinish(done, minute, 60000, 0, 0, undefined), null);
});

test("a voice correction keeps a selected weight until a no-equipment request", () => {
  const id = moves.findIndex((m) => m.family === "press");
  const w = startWorkout({
    title: "Press and curl",
    rounds: 1,
    items: [
      { id, reps: 8, kg: 10 },
      { id: 6, reps: 6, kg: 3 },
    ],
  });
  const active = record(w, "camera");
  const unchanged = proposeVoiceFinish(active, minute, undefined, 0, 0, 4);
  assert.deepEqual(unchanged.plan.items, [{ id, reps: 7, kg: 10 }]);
  const subset = proposeVoiceFinish(
    active,
    { ...minute, avoid: equipmentIds },
    undefined,
    0,
    0,
    4,
  );
  assert.deepEqual(subset.plan.items, [{ id: 6, reps: 6 }]);
  assert.equal(totalReps(subset), 1);
  assert.equal(w.plan.items[1].kg, 3);
});
