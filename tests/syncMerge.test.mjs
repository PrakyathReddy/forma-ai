import test from "node:test";
import assert from "node:assert/strict";
import { initial } from "../src/domain.ts";
import {
  adjustedFinish,
  logWorkout,
  record,
  startWorkout,
  totalReps,
} from "../src/workout.ts";
import { validSyncData } from "../src/syncData.ts";
import { mergeSync } from "../src/syncMerge.ts";

const snapshot = (fields = {}) => ({
  plan: initial,
  memory: null,
  restDay: null,
  activity: [],
  inProgress: null,
  ...fields,
});
const morning = { ...initial, title: "Morning", rounds: 1 };
const evening = { ...initial, title: "Evening" };
const memory = {
  id: "home",
  plan: morning,
  limits: startWorkout(morning).limits,
  cue: "After work",
};
const log = (sessionId, date) => ({
  sessionId,
  date,
  title: "Morning",
  reps: 10,
  seconds: 60,
  sets: 1,
  complete: true,
});

test("fresh sync preserves local records, and defaults on a new device do not replace an existing plan", () => {
  const a = snapshot({
    plan: morning,
    memory,
    restDay: 123,
    activity: [log("a", 10)],
  });
  assert.deepEqual(mergeSync(null, a, null), { data: a, conflicts: [] });
  assert.deepEqual(mergeSync(null, snapshot(), a), { data: a, conflicts: [] });
  assert.deepEqual(mergeSync(null, a, snapshot()), { data: a, conflicts: [] });
  const reordered = { items: morning.items, rounds: 1, title: "Morning" };
  assert.deepEqual(mergeSync(null, snapshot({ plan: reordered }), a), {
    data: a,
    conflicts: [],
  });
});

test("one-sided edits, clears and additions merge independently of transport order", () => {
  const old = log("old", 20),
    newer = log("new", 30);
  const base = snapshot({ memory, restDay: 100, activity: [old] });
  const a = { ...base, plan: morning, activity: [] };
  const b = {
    ...base,
    restDay: null,
    memory: null,
    activity: [newer, { ...old, memoryId: "old" }],
  };
  const expected = {
    data: snapshot({ plan: morning, activity: [newer] }),
    conflicts: [],
  };
  assert.deepEqual(mergeSync(base, a, b), expected);
  assert.deepEqual(mergeSync(base, b, a), expected);
  assert.deepEqual(mergeSync(base, a, expected.data), expected);
});

test("independent offline sessions merge, legacy rows dedupe and richer history wins", () => {
  const { sessionId, ...legacy } = log("unused", 12);
  const detail = { ...legacy, exerciseReps: { 0: 10 } };
  const a = log("a", 50),
    b = log("b", 50);
  const c = { ...log("c", 40), complete: false };
  const done = { ...c, complete: true };
  const left = snapshot({ activity: [a, c, legacy] });
  const right = snapshot({ activity: [b, done, detail] });
  const expected = snapshot({ activity: [a, b, done, detail] });
  for (const [mine, theirs] of [
    [left, right],
    [right, left],
    [left, expected],
  ])
    assert.deepEqual(mergeSync(null, mine, theirs).data, expected);
});

test("explicit choice only affects colliding fields and retains both devices' history", () => {
  const a = snapshot({
    plan: morning,
    memory,
    inProgress: startWorkout(morning),
    activity: [log("a", 50)],
    restDay: 123,
  });
  const b = snapshot({
    plan: evening,
    memory: { ...memory, id: "office" },
    inProgress: startWorkout(evening),
    activity: [log("b", 70)],
  });
  const result = mergeSync(null, a, b);
  assert.deepEqual(result.conflicts, [
    "workout plan",
    "saved backup",
    "paused workout",
  ]);
  assert.equal(result.data.inProgress, a.inProgress);
  for (const [side, selected] of [
    ["local", a],
    ["remote", b],
  ]) {
    assert.deepEqual(mergeSync(null, a, b, side), {
      data: {
        ...selected,
        restDay: 123,
        activity: [...b.activity, ...a.activity],
      },
      conflicts: [],
    });
  }
  assert.deepEqual(
    mergeSync(snapshot(), snapshot({ restDay: 10 }), snapshot({ restDay: 20 }))
      .conflicts,
    ["rest day"],
  );
});

test("same-session checkpoints keep the furthest whole workout without adding counters", () => {
  const work = startWorkout(initial);
  const first = record(work, "manual");
  const second = record(first, "camera");
  const adapted = adjustedFinish(second, [{ id: 0, reps: 3 }], work.limits);
  const next = record(adapted, "manual");
  const resting = record(work, "all");
  function later(before, a, b, expected) {
    const state = (inProgress) => snapshot({ inProgress });
    for (const [mine, theirs] of [
      [a, b],
      [b, a],
    ]) {
      const result = mergeSync(state(before), state(mine), state(theirs));
      assert.deepEqual(result.conflicts, []);
      assert.deepEqual(result.data.inProgress, expected);
      assert.ok(validSyncData(result.data));
    }
  }
  assert.equal(totalReps(next), 3);
  later(work, { ...second, seconds: 90 }, next, next);
  later(second, first, second, second);
  later(work, first, { ...first, seconds: 10 }, { ...first, seconds: 10 });
  later(work, second, adapted, adapted);
  later(work, resting, { ...resting, rest: 10 }, { ...resting, rest: 10 });
});

test("a logged session supersedes a stale draft and cannot suppress a new workout", () => {
  const w = record(startWorkout(initial), "camera");
  const more = record(w, "manual");
  const base = snapshot({ inProgress: w });
  const stale = snapshot({ inProgress: more });
  const complete = snapshot({ activity: [logWorkout(w, 300)] });
  const fresh = { ...complete, inProgress: startWorkout(evening) };
  for (const current of [complete, fresh]) {
    assert.deepEqual(mergeSync(base, stale, current), {
      data: current,
      conflicts: [],
    });
    assert.deepEqual(mergeSync(base, current, stale), {
      data: current,
      conflicts: [],
    });
  }
  assert.deepEqual(mergeSync(complete, snapshot(), stale), {
    data: snapshot(),
    conflicts: [],
  });
  assert.deepEqual(mergeSync(base, snapshot(), base), {
    data: snapshot(),
    conflicts: [],
  });
});

test("clearing a backup detaches its memory ID without replacing unrelated log data", () => {
  const row = log("a", 300);
  const base = snapshot({
    memory,
    activity: [{ ...row, memoryId: memory.id }],
  });
  const cleared = snapshot({ activity: [row] });
  assert.deepEqual(mergeSync(base, base, cleared).data, cleared);
  assert.deepEqual(mergeSync(base, cleared, base).data, cleared);
});
