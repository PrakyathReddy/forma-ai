import test from "node:test";
import assert from "node:assert/strict";
import { cleanRep, repSweep } from "../src/repLoop.ts";

test("rep arc mirrors the order and range of squats, curls and raises", () => {
  for (const [id, out, back, start, mid, turn] of [
    [0, "lower", "lift", 170, 135, 80],
    [6, "lift", "lower", 170, 130, 52],
    [5, "lift", "lower", 20, 55, 99],
  ]) {
    const read = repSweep(id);
    const values = [
      [start, "ready"],
      [mid, out],
      [turn, out],
      [turn, "hold"],
      [mid, back],
      [start, "ready"],
    ].map(([degrees, phase], i) => read({ degrees, phase }, i * 100));
    assert.deepEqual(
      values,
      [...values].sort((a, b) => a - b),
    );
    assert.equal(values[3], 50);
    assert.equal(values.at(-1), 91);
    assert.equal(read(undefined, 510), 0);
    assert.equal(read({ degrees: start, phase: "ready" }, 550), 5);
    assert.equal(read({ degrees: NaN, phase: out }), 0);
  }
});
test("a high control score alone cannot earn the glow", () => {
  const metrics = {
    score: 95,
    visibility: 80,
    focus: "repeat",
    side: "left",
    range: 92,
    liftMs: 900,
    lowerMs: 1200,
    holdMs: 0,
    replay: { frames: Array(9) },
    biomechanics: { key: "curl", degrees: 5, visibility: 90 },
  };
  const trial = { id: 6, metrics };
  assert.equal(cleanRep(trial), true);
  for (const patch of [
    { score: 94 },
    { visibility: 79 },
    { focus: "lower" },
    { biomechanics: undefined },
    { biomechanics: { ...metrics.biomechanics, degrees: 12 } },
  ])
    assert.equal(
      cleanRep({ ...trial, metrics: { ...metrics, ...patch } }),
      false,
    );
  for (const patch of [
    { metrics: undefined },
    { pathCue: "lower" },
    { match: { range: 89 } },
    { variable: true },
  ])
    assert.equal(cleanRep({ ...trial, ...patch }), false);
});
