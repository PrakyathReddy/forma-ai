import test from "node:test";
import assert from "node:assert/strict";
import { moves, validPlan, handTestId, maxPlanItems } from "../src/domain.ts";
import { calibratedTracker } from "../src/calibration.ts";
import { formMeter, controlMetrics } from "../src/formMetrics.ts";
import { scored } from "../src/movementProfiles.ts";
import { appendTrial, compareReps } from "../src/repInsights.ts";
import { compareToReference } from "../src/repMatch.ts";
import { repExample } from "../src/repExample.ts";
import { cycleFor } from "./profile-poses.mjs";
import { dayOf } from "../src/memory.ts";
import { validSyncData } from "../src/syncData.ts";
import { logWorkout, record, startWorkout } from "../src/workout.ts";
import { weeklyInput, validWeekly } from "../src/weekly.ts";
import { progressDays } from "../src/progress.ts";
import { muscleHistory } from "../src/muscleStudioData.ts";
import { progression } from "../src/progression.ts";

function run(id, cycles) {
  const tracker = calibratedTracker(id),
    meter = formMeter(id);
  let time = 0,
    trials = [];
  for (const cycle of cycles)
    for (const p of cycle) {
      const frame = tracker(p, time, 640, 480);
      const { metrics } = meter.frame(p, frame, time, 480);
      if (frame.rep)
        trials = appendTrial(trials, {
          id,
          number: trials.length + 1,
          set: 1,
          metrics,
        });
      time += 50;
    }
  return trials;
}

test("range and tempo are separate from the control of a smooth path", () => {
  const arc = (angles) => ({
    ...controlMetrics(
      0,
      angles.map((degrees) => ({ degrees })),
    ),
    liftMs: 800,
    holdMs: 200,
    lowerMs: 1200,
  });
  const full = arc([170, 120, 70, 120, 170]),
    short = arc([170, 140, 110, 140, 170]);
  assert.equal(full.score, 100);
  assert.equal(short.score, 100);
  assert.deepEqual(compareToReference(full, full), {
    score: 100,
    range: 100,
    tempo: 100,
  });
  assert.deepEqual(compareToReference(short, full), {
    score: 87,
    range: 60,
    tempo: 100,
  });
  const faster = compareToReference({ ...full, lowerMs: 600 }, full);
  assert.equal(faster.range, 100);
  assert.equal(faster.tempo, 75);
  assert.equal(compareToReference({ ...full, holdMs: 1500 }, full).tempo, 100);
  for (const change of [
    { score: NaN },
    { fullRange: 300 },
    { range: 0 },
    { lowerMs: 0 },
    { liftMs: Infinity },
  ])
    assert.equal(compareToReference({ ...full, ...change }, full), undefined);
});

test("50 profiles build a personal reference only after three continuous comparable reps", () => {
  const ids = moves.flatMap((_, i) => (scored(i) ? [i] : []));
  assert.equal(ids.length, 50);
  for (const id of ids) {
    const cycle = cycleFor(id);
    const rows = run(id, [cycle, cycle, cycle, cycle]);
    assert.equal(rows.length, 4, moves[id].name);
    assert.deepEqual(
      rows.map((t) => t.establishing),
      [1, 2, undefined, undefined],
    );
    assert.equal(rows[2].reference.first, 1);
    assert.equal(rows[2].match, undefined);
    assert.equal(rows[3].match?.range, 100, moves[id].name);
    assert.equal(rows[3].match?.tempo, 100);
    assert.ok(rows[3].metrics.observation?.degrees >= 0, moves[id].name);
    assert.ok(rows[3].match.score >= 92 && rows[3].match.score <= 100);
  }
});

test("comparison resets on a hidden landmark, low visibility, a manual count, camera motion, a side switch or a set boundary", () => {
  const id = 6,
    cycle = cycleFor(id);
  const rows = run(id, [cycle, cycle, cycle]);
  const last = rows[2],
    r = last.metrics;
  const trial = { id, set: 1, number: 4, metrics: r };
  for (const change of [
    { number: 5 },
    { set: 2 },
    { id: 25 },
    { metrics: undefined },
    ...[
      { side: "right" },
      { segment: Symbol() },
      { visibility: 79 },
      { fullRange: NaN },
      { replay: { ...r.replay, frames: r.replay.frames.slice(0, 4) } },
      {
        replay: {
          ...r.replay,
          frames: r.replay.frames.map((f) => ({
            ...f,
            points: Object.fromEntries(
              Object.entries(f.points).map(([i, p]) => [
                i,
                { x: p.x * 1.5, y: p.y * 1.5 },
              ]),
            ),
          })),
        },
      },
    ].map((m) => ({ metrics: { ...r, ...m } })),
  ]) {
    const t = appendTrial(rows, { ...trial, ...change }).at(-1);
    assert.equal(t.match, undefined);
    assert.equal(t.reference, undefined);
  }
  const interrupted = run(id, [cycle, cycle, cycle, cycle.with(26, []), cycle]);
  assert.equal(interrupted.at(-1).establishing, 1);
  const inconsistent = run(id, [cycle, cycle, cycleFor(id, { depth: 0.75 })]);
  assert.equal(inconsistent.at(-1).reference, undefined);
  const [a, b] = repExample(id);
  const adjust = (trial, fullRange) => ({
    ...trial,
    metrics: { ...trial.metrics, fullRange },
  });
  assert.equal(compareReps(adjust(a, 130), adjust(b, 107)).resolved, undefined);
});

test("foreshortening a squat torso keeps the lock but real rotation cancels the rep", () => {
  const id = moves.findIndex((m) => m.slug === "dumbbell-squat");
  function projected(rotated) {
    return cycleFor(id).map((p, i) => {
      const bending = i >= 24 && i < 43;
      const f = bending ? 0.77 : 1;
      const q = p.map((x) => ({ ...x }));
      q[11].x = q[23].x + (q[11].x - q[23].x) * f;
      q[11].y = q[23].y + (q[11].y - q[23].y) * f;
      const width = rotated && bending ? 1.6 : 1;
      q[12] = { ...q[11], x: q[11].x - 61 * width };
      q[24] = { ...q[23], x: q[23].x - 38 * width };
      return q;
    });
  }
  assert.equal(run(id, [projected(false)]).length, 1);
  assert.equal(run(id, [projected(true)]).length, 0);
});

test("expanded ids preserve history, sync and weekly totals without authorizing beta load increases", () => {
  const now = Date.now(),
    today = dayOf(now);
  assert.equal(handTestId, moves.length);
  assert.equal(maxPlanItems, 9);
  assert.equal(
    validPlan({
      title: "Overflow",
      rounds: 1,
      items: moves.slice(0, 10).map((_, id) => ({ id, reps: 3 })),
    }),
    false,
  );
  for (let id = 9; id < moves.length; id++) {
    const plan = { title: "Calibration", rounds: 1, items: [{ id, reps: 4 }] };
    const work = startWorkout(plan);
    const inProgress = record(work, "camera");
    let done = inProgress;
    for (let i = 0; i < 3; i++) done = record(done, "camera");
    const log = logWorkout(done, now);
    const payload = {
      plan,
      memory: null,
      restDay: null,
      activity: [log],
      inProgress: null,
    };
    assert.ok(
      validSyncData({ ...payload, activity: [], inProgress }),
      moves[id].name,
    );
    assert.ok(validSyncData(payload));
    assert.deepEqual(log.exerciseReps, { [id]: 4 });
    const weekly = weeklyInput(progressDays([log], today, 14, now), "en-IN");
    assert.ok(validWeekly(weekly));
    assert.equal(weekly.exerciseReps[id], 4);
    assert.ok(validWeekly({ ...weekly, exerciseReps: Array(9).fill(0) }));
    assert.equal(muscleHistory([log], today).unknown, 0);
    const training = [
      {
        ...log.training[0],
        effort: 5,
        kg: 10,
        form: {
          n: 4,
          side: "left",
          score: 96,
          range: 84,
          spread: 3,
          liftMs: 1000,
          holdMs: 120,
          lowerMs: 1100,
          cues: 0,
          resolved: 0,
        },
      },
    ];
    const logs = [0, 2].map((offset) => ({
      ...log,
      training,
      date: now - offset * 86400000,
      sessionId: String(offset),
    }));
    assert.equal(validSyncData({ ...payload, activity: logs }), false);
    const decision = progression(plan, logs, today);
    assert.equal(decision.changes.length, 0);
    assert.match(decision.decisions[0].reason, /beta/);
  }
});

test("a collapsed thigh projection discards the rep before selecting a clear alternate leg", () => {
  const id = moves.findIndex((m) => m.slug === "barbell-squat");
  function cycle(visibility) {
    return cycleFor(id).map((p, i) => {
      const q = p.map((x) => ({ ...x }));
      for (const j of [11, 23, 25, 27])
        q[j + 1] = { ...p[j], x: p[j].x + 7, visibility };
      if (i >= 28 && i <= 37) q[25] = { ...q[23], y: q[23].y + 5 };
      return q;
    });
  }
  const clear = cycle(0.91),
    weak = cycle(0.74);
  assert.equal(run(id, [clear]).length, 0);
  const later = run(id, [clear, clear, clear]);
  assert.equal(later.length, 2);
  for (const rep of later) assert.equal(rep.metrics?.side, "right");
  assert.equal(run(id, [weak, weak]).length, 0);
});
