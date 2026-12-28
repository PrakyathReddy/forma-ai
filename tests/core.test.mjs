import { test } from "node:test";
import assert from "node:assert/strict";
import { angle, phase, counter } from "../src/tracker.ts";
import { initial, moves, validPlan, minutes, fitTime } from "../src/domain.ts";
test("validated exercises and rep limits", () => {
  assert.ok(validPlan(initial));
  for (const items of [
    [],
    [{ id: moves.length, reps: 10 }],
    [{ id: 1, reps: 45 }],
    [{ id: 1, reps: 0 }],
    [initial.items[0], initial.items[0]],
    [null],
  ])
    assert.equal(validPlan({ ...initial, items }), false);
  assert.equal(validPlan({ ...initial, rounds: 5 }), false);
  assert.equal(validPlan({ ...initial, title: "" }), false);
});
test("five minute request is sized with set rests included", () => {
  assert.equal(minutes(initial), 10);
  const plan = fitTime(initial, 5);
  assert.equal(minutes(plan), 5);
  assert.ok(validPlan(plan));
  assert.equal(minutes(initial), 10);
});
test("pose counter requires a stable neutral → effort → neutral cycle", () => {
  const track = counter();
  const samples = [
    "effort",
    "effort",
    "ready",
    "ready",
    "effort",
    "middle",
    "ready",
    "ready",
    "effort",
    "effort",
    "middle",
    "ready",
    "ready",
    "ready",
  ];
  const results = samples.map((s, i) => track(s, i * 115));
  assert.deepEqual(
    results.map((x, i) => (x ? i : null)).filter((x) => x != null),
    [12],
  );
});
test("loss of landmarks and frame stalls discard partial reps", () => {
  for (const input of [
    ["missing", "missing"],
    ["middle", "middle"],
  ]) {
    const track = counter();
    const states = [
      "ready",
      "ready",
      "effort",
      "effort",
      ...input,
      "ready",
      "ready",
    ];
    const hits = states.map((s, i) =>
      track(s, i * 115 + (i > 4 && input[0] === "middle" ? 600 : 0)),
    );
    assert.ok(!hits.includes(true));
  }
});
const pt = (x, y, visibility = 1) => ({ x, y, visibility });
test("joint estimates, confidence checks and missing landmarks", () => {
  assert.equal(angle(pt(0, 0), pt(0, 10), pt(9, 10)), 90);
  for (let i = 0; i < moves.length; i++) assert.equal(phase(i, []), "missing");
  for (const id of [0, 1, 4]) {
    const p = [],
      j = id === 1 ? 11 : 23;
    p[j] = pt(0, 0);
    p[j + 2] = pt(0, 2);
    p[j + 4] = pt(0, 4);
    assert.equal(phase(id, p), "ready");
    p[j + 4] = pt(2, 2);
    assert.equal(phase(id, p), "effort");
    p[j].visibility = 0.2;
    assert.equal(phase(id, p), "missing");
  }
});
test("front-view movements use both sides", () => {
  const p = [];
  for (const i of [0, 1]) {
    p[11 + i] = pt(i, 0);
    p[13 + i] = pt(i, 1);
    p[23 + i] = pt(i, 2);
    p[25 + i] = pt(i, 4);
    p[27 + i] = pt(i, 6);
  }
  for (const id of [2, 3, 5]) assert.equal(phase(id, p), "ready");
  p[25] = pt(-0.2, 2);
  assert.equal(phase(3, p), "effort");
  p[13] = pt(-1, 0);
  p[14] = pt(2, 0);
  assert.equal(phase(5, p), "effort");
  p[13] = pt(-1, -1);
  p[14] = pt(2, -1);
  p[27] = pt(-1, 6);
  p[28] = pt(2, 6);
  assert.equal(phase(2, p), "effort");
});
test("short workouts keep a useful effort-to-rest ratio", () => {
  const long = {
    title: "No jumping",
    rounds: 2,
    items: [0, 1, 3, 4, 5].map((id) => ({ id, reps: 12 })),
  };
  const plan = fitTime(long, 5);
  assert.equal(minutes(plan), 5);
  assert.equal(plan.rounds, 1);
  assert.ok(plan.items.every((i) => i.reps === 9));
});
