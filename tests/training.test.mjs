import test from "node:test";
import assert from "node:assert/strict";
import { dayOf } from "../src/memory.ts";
import { buildBackup } from "../src/backup.ts";
import { validPlan } from "../src/domain.ts";
import { startWorkout, record, logWorkout, recover } from "../src/workout.ts";
import { proposeVoiceFinish } from "../src/voicePlan.ts";
import { validSyncData } from "../src/syncData.ts";
import {
  captureForm,
  withHistory,
  pruneHistory,
  eraseHistory,
  finishHistory,
} from "../src/movementHistory.ts";
import { progression } from "../src/progression.ts";
import { usableForm, validTraining } from "../src/training.ts";

const now = Date.now() - 10000,
  today = dayOf(now);
const plan = {
  title: "Strength",
  items: [{ id: 6, reps: 12, kg: 20 }],
  rounds: 1,
};
const session = (days = 0) => {
  const w = record(startWorkout(plan), "all");
  const log = logWorkout(w, now - days * 86400000);
  Object.assign(log.training[0], { kg: 20, effort: 6 });
  return log;
};
const payload = {
  plan,
  inProgress: null,
  memory: null,
  restDay: null,
  activity: [],
};
const form = {
  side: "left",
  visibility: 95,
  n: 12,
  score: 92,
  range: 106,
  spread: 6,
  liftMs: 900,
  lowerMs: 1230,
  holdMs: 210,
  cues: 1,
  resolved: 1,
};
test("per-set ledger survives camera, manual completion, voice adjustment, backup and resume", () => {
  const original = record(startWorkout(plan), "camera");
  const next = proposeVoiceFinish(original, original.limits, undefined, now, 0);
  assert.equal(next.plan.items[0].kg, 20);
  assert.equal(
    buildBackup(plan, { ...original.limits, seconds: 20 }).items[0].kg,
    20,
  );
  assert.ok(validSyncData({ ...payload, inProgress: next }));
  const restored = recover(JSON.parse(JSON.stringify(next)), []);
  const result = logWorkout(record(record(restored, "camera"), "all"), now);
  assert.deepEqual(result.training, [
    { id: 6, reps: 1, target: 12, camera: 1 },
    { id: 6, reps: 11, target: 11, camera: 1 },
  ]);
  assert.equal(result.sets, 1);
  assert.ok(validSyncData({ ...payload, activity: [result] }));
  const legacy = { ...original };
  delete legacy.training;
  assert.equal(logWorkout(record(legacy, "all"), now).training, undefined);
});
test("sync permits explicit load and effort only, rejects raw readings, mismatches and malformed sets", () => {
  const log = session();
  assert.ok(validSyncData({ ...payload, activity: [log] }));
  const w = record(startWorkout(plan), "camera");
  for (const patch of [
    { form },
    { frame: 5 },
    { camera: 100 },
    { id: 8888 },
    { target: 11 },
    { reps: 3 },
    { kg: null },
    { kg: 0.001 },
    { effort: 0 },
    { effort: 11 },
    { kg: Infinity },
    { kg: -20 },
    { id: 5 },
  ]) {
    const change = (row) => ({
      ...row,
      training: [{ ...row.training[0], ...patch }],
    });
    assert.equal(validSyncData({ ...payload, activity: [change(log)] }), false);
    assert.equal(validSyncData({ ...payload, inProgress: change(w) }), false);
  }
  for (const bad of [null, { at: 1 }, [], [null], [1]]) {
    assert.equal(
      validSyncData({ ...payload, inProgress: { ...w, training: bad } }),
      false,
    );
  }
  assert.equal(
    validPlan({ ...plan, items: [{ id: 0, reps: 10, kg: 15 }] }),
    false,
  );
});
test("progression changes reps or load only after repeated matching effort on separate days", () => {
  const logs = [session(), session(2)];
  const before = JSON.stringify(logs);
  const result = progression(plan, logs, today);
  assert.deepEqual(result.next.items, [{ id: 6, reps: 10, kg: 20.5 }]);
  assert.ok(validPlan(result.next));
  assert.equal(JSON.stringify(logs), before);
  assert.equal(progression(result.next, logs, today).changes.length, 0);
  for (const l of logs) {
    l.training[0].kg = 5;
  }
  const five = { ...plan, items: [{ id: 6, reps: 12, kg: 5 }] };
  assert.deepEqual(progression(five, logs, today).next.items, [
    { id: 6, reps: 13, kg: 5 },
  ]);
  for (const patch of [
    { kg: 6 },
    { kg: undefined },
    { effort: undefined },
    { target: 13 },
    { effort: 8 },
  ]) {
    const altered = structuredClone(logs);
    Object.assign(altered[0].training[0], patch);
    assert.equal(progression(five, altered, today).changes.length, 0);
  }
  for (const id of [0, 1, 4]) {
    const body = { ...plan, items: [{ id, reps: 12 }] };
    const rows = logs.map((l) => ({
      ...l,
      exerciseReps: { [id]: 12 },
      training: [{ ...l.training[0], id }],
    }));
    assert.equal(progression(body, rows, today).changes.length, 0);
    rows.forEach((l) => (l.training[0].kg = 0));
    assert.equal(progression(body, rows, today).next.items[0].reps, 13);
  }
});
test("recent partial, stale history, backup, repeated same day and camera uncertainty all hold", () => {
  for (const other of [
    session(),
    session(40),
    { ...session(3), complete: false },
    { ...session(1), adapted: true },
    { ...session(1), backup: true },
  ]) {
    assert.equal(
      progression(plan, [session(), other], today).changes.length,
      0,
    );
  }
  const rows = [session(), session(2)];
  for (const log of rows) {
    log.camera = 12;
    Object.assign(log.training[0], { form, camera: 12 });
  }
  assert.equal(progression(plan, rows, today).changes.length, 1);
  for (const patch of [
    undefined,
    { n: 9 },
    { side: "right" },
    { range: 89 },
    { score: 85 },
    { spread: 55 },
  ]) {
    rows[0].training[0].form = patch ? { ...form, ...patch } : undefined;
    assert.equal(progression(plan, rows, today).changes.length, 0);
  }
  assert.equal(
    usableForm({ reps: 2, camera: 2, form: { ...form, n: 2 } }),
    false,
  );
});
test("consented set aggregates survive a reload without saving coordinates or retaining another profile's data", () => {
  const prefix = "forma.a.";
  const db = new Map();
  const store = {
    getItem: (k) => db.get(k) ?? null,
    setItem: (k, v) => db.set(k, v),
    removeItem: (k) => db.delete(k),
  };
  let work = startWorkout({ ...plan, items: [{ id: 6, reps: 4 }] });
  const read = (i) =>
    captureForm(
      prefix,
      work.id,
      work.training,
      {
        ...form,
        range: 100 + i,
        score: [90, 91, 92, 91][i],
        replay: { frames: [[1, 2]] },
        segment: Symbol(),
        cm: 50,
      },
      i === 1,
      i === 1,
      store,
    );
  work = record(work, "camera");
  read(0);
  assert.equal(db.size, 0);
  store.setItem(prefix + "keepForm", "true");
  read(0);
  for (let i = 1; i < 4; i++) {
    work = record(recover(JSON.parse(JSON.stringify(work)), []), "camera");
    read(i);
  }
  assert.doesNotMatch(
    JSON.stringify([...db]),
    /frames|replay|points|cm"|trace/,
  );
  const entry = logWorkout(work, now);
  finishHistory(prefix, entry, store);
  const hydrated = withHistory([entry], prefix, store);
  const result = hydrated[0].training[0].form;
  assert.equal(result.score, 91);
  assert.equal(result.range, 102);
  assert.equal(result.spread, 3);
  assert.equal(result.cues, 1);
  assert.equal(result.resolved, 1);
  assert.equal(result.visibility, 95);
  assert.equal(
    withHistory([entry], "forma.b.", store)[0].training[0].form,
    undefined,
  );
  assert.ok(validTraining(hydrated[0].training, 4));
  assert.equal(validSyncData({ ...payload, activity: hydrated }), false);
  assert.ok(validSyncData({ ...payload, activity: [entry] }));
  pruneHistory(prefix, [], store);
  assert.deepEqual(withHistory([entry], prefix, store), [entry]);
  eraseHistory(prefix, store);
  assert.equal(db.size, 1);
});
