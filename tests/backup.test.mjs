import { test } from "node:test";
import assert from "node:assert/strict";
import { initial, moves, validPlan, maxPlanItems } from "../src/domain.ts";
import {
  buildBackup,
  durationSeconds,
  validLimits,
  restoreBackupTargets,
  equipmentIds,
} from "../src/backup.ts";

const limits = { seconds: 300, quiet: false, standing: false, avoid: [] };

test("backup limits reject unsafe coercions, unknown exercises and duplicate exclusions", () => {
  assert.ok(validLimits({ ...limits, seconds: 15 }));
  assert.ok(validLimits({ ...limits, seconds: 900 }));
  for (const invalid of [
    null,
    {},
    ...[14, 901, 60.1, "300", NaN].map((seconds) => ({ ...limits, seconds })),
    { ...limits, quiet: 1 },
    { ...limits, standing: "false" },
    ...[null, {}, [1, 1], [-1], [1.5], ["1"], [moves.length], [,]].map(
      (avoid) => ({
        ...limits,
        avoid,
      }),
    ),
  ]) {
    assert.equal(validLimits(invalid), false);
    assert.equal(buildBackup(initial, invalid), null);
  }
  assert.equal(buildBackup({ ...initial, rounds: 0 }, limits), null);
});

test("exact time counts round breaks, preserves compliant plans and never adds work", () => {
  assert.equal(durationSeconds(initial), 610);
  for (const seconds of [610, 900])
    assert.equal(buildBackup(initial, { ...limits, seconds }), initial);
  const reduced = buildBackup(initial, limits);
  assert.deepEqual(reduced.items, initial.items);
  assert.equal(reduced.rounds, 1);
  assert.equal(durationSeconds(reduced), 290);
});

test("combine restrictions without changing the main workout", () => {
  const original = structuredClone(initial);
  const result = buildBackup(initial, {
    ...limits,
    quiet: true,
    standing: true,
    avoid: [4],
  });
  assert.deepEqual(result.items, [{ id: 0, reps: 12 }]);
  assert.deepEqual(initial, original);
});

test("only substitute arm raises if permitted and all familiar moves are excluded", () => {
  const cardio = {
    title: "Cardio",
    rounds: 4,
    items: [
      { id: 2, reps: 15 },
      { id: 3, reps: 10 },
    ],
  };
  const quiet = { ...limits, quiet: true };
  const backup = buildBackup(cardio, quiet);
  assert.equal(backup.rounds, 1);
  assert.deepEqual(backup.items, [{ id: 5, reps: 8 }]);
  assert.equal(buildBackup(cardio, { ...quiet, avoid: [5] }), null);
  assert.equal(
    buildBackup(initial, { ...limits, avoid: [0, 1, 2, 3, 4, 5] }),
    null,
  );
});

test("small budgets preserve full rests and do not pad the plan to fill time", () => {
  assert.equal(
    durationSeconds(buildBackup(initial, { ...limits, seconds: 15 })),
    12,
  );
  const minute = buildBackup(initial, { ...limits, seconds: 60 });
  assert.deepEqual(minute.items, [{ id: 0, reps: 12 }]);
  const short = buildBackup(initial, { ...limits, seconds: 90 });
  assert.deepEqual(short.items, [
    { id: 0, reps: 7 },
    { id: 1, reps: 7 },
  ]);
  assert.equal(durationSeconds(short), 86);
});

test("valid bounded plan for every budget when familiar moves remain", () => {
  const base = {
    title: "Mixed",
    rounds: 4,
    items: moves.slice(0, maxPlanItems).map((_, id) => ({
      id,
      reps: [14, 20, 21, 7, 15, 4, 8, 10, 6][id],
    })),
  };
  for (let seconds = 15; seconds <= 900; seconds++) {
    for (const quiet of [true, false]) {
      const spec = { seconds, standing: true, quiet, avoid: [4] };
      const plan = buildBackup(base, spec);
      assert.ok(validPlan(plan));
      assert.ok(durationSeconds(plan) <= seconds);
      assert.ok(plan.rounds <= base.rounds);
      for (const { id, reps } of plan.items) {
        assert.ok(id !== 1 && id !== 4 && id !== 8);
        if (quiet) assert.ok(id !== 2 && id !== 3);
        assert.ok(reps <= base.items[id].reps);
      }
    }
  }
});

test("local backup targets stay with their exercise and respect equipment restrictions", () => {
  const base = {
    title: "Press and curl",
    rounds: 1,
    items: [
      { id: moves.findIndex((x) => x.family === "press"), reps: 5, kg: 16 },
      { id: 6, reps: 6, kg: 5 },
    ],
  };
  const selected = {
    ...base,
    items: [
      { id: 6, reps: 3 },
      { id: 5, reps: 5, kg: 100 },
    ],
  };
  const restored = restoreBackupTargets(base, selected, limits);
  assert.deepEqual(restored.items, [
    { id: 6, reps: 3, kg: 5 },
    { id: 5, reps: 5 },
  ]);
  const unweighted = { ...limits, avoid: equipmentIds };
  assert.deepEqual(buildBackup(base, unweighted).items, [{ id: 6, reps: 6 }]);
  assert.deepEqual(restoreBackupTargets(base, selected, unweighted).items, [
    { id: 6, reps: 3 },
    { id: 5, reps: 5 },
  ]);
  assert.equal(base.items[1].kg, 5);
  assert.equal(buildBackup(base, limits), base);
});
