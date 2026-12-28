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
import { mergeSync, setConflict } from "../src/syncMerge.ts";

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

function setHistory(first = {}, second = {}, metadata = {}) {
  const set = { id: 6, target: 5, reps: 5, camera: 0 };
  const data = snapshot({
    activity: [
      {
        ...log("day:1.session", 300),
        exerciseReps: { 6: 10 },
        camera: 0,
        sets: 2,
        training: [
          { ...set, ...first },
          { ...set, ...second },
        ],
        ...metadata,
      },
    ],
  });
  assert.ok(validSyncData(data));
  return data;
}

test("concurrent edits merge by set index and field, including clears and zero kg", () => {
  const base = setHistory(
    { kg: 5 },
    { kg: 0, effort: 6 },
    { memoryId: memory.id },
  );
  const a = setHistory(
    { kg: 5, effort: 4 },
    { kg: 0 },
    { memoryId: memory.id },
  );
  const b = setHistory({ kg: 0 }, { kg: 6.5, effort: 6 });
  const expected = setHistory({ kg: 0, effort: 4 }, { kg: 6.5 });
  const before = structuredClone([base, a, b]);
  for (const [local, remote] of [
    [a, b],
    [b, a],
    [a, expected],
    [expected, b],
  ]) {
    const result = mergeSync(base, local, remote);
    assert.deepEqual(result, { data: expected, conflicts: [] });
    assert.ok(validSyncData(result.data));
  }
  assert.deepEqual([base, a, b], before);
  const mine = setHistory({ kg: 7.5 });
  const theirs = setHistory({ effort: 7 });
  assert.deepEqual(mergeSync(null, mine, theirs), {
    data: setHistory({ kg: 7.5, effort: 7 }),
    conflicts: [],
  });
});

test("a weight collision and an effort clear compete only with edits to those fields", () => {
  const base = setHistory({ kg: 5 }, { effort: 6 });
  const a = setHistory({ kg: 0, effort: 4 }, {});
  const b = setHistory({ kg: 6 }, { kg: 8, effort: 7 });
  const pending = mergeSync(base, a, b);
  assert.deepEqual(pending.conflicts.map(setConflict), [
    { session: "day:1.session", index: 0, metric: "kg" },
    { session: "day:1.session", index: 1, metric: "effort" },
  ]);
  assert.equal(setConflict("workout plan"), undefined);
  for (const [side, expected] of [
    ["local", setHistory({ kg: 0, effort: 4 }, { kg: 8 })],
    ["remote", setHistory({ kg: 6, effort: 4 }, { kg: 8, effort: 7 })],
  ]) {
    const result = mergeSync(base, a, b, side);
    assert.deepEqual(result, { data: expected, conflicts: [] });
    assert.ok(validSyncData(result.data));
    assert.deepEqual(
      mergeSync(base, b, a, side === "local" ? "remote" : "local"),
      result,
    );
  }
});

test("deletion wins over a stale weight update and independent finishes keep whole sets", () => {
  const base = setHistory();
  const edit = setHistory({ kg: 12 });
  const different = setHistory({}, { effort: 5 }, { date: 320 });
  const changedExercise = setHistory(
    {},
    { kg: 5 },
    {
      date: 321,
      exerciseReps: { 0: 10 },
      training: [
        { id: 0, target: 5, reps: 5, camera: 0, kg: 0 },
        { id: 0, target: 5, reps: 5, camera: 0 },
      ],
    },
  );
  for (const expected of [snapshot(), different, changedExercise]) {
    for (const [a, b] of [
      [edit, expected],
      [expected, edit],
    ]) {
      const result = mergeSync(base, a, b);
      assert.deepEqual(result, { data: expected, conflicts: [] });
      assert.ok(validSyncData(result.data));
    }
  }
});
