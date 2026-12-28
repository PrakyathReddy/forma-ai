import { test } from "node:test";
import assert from "node:assert/strict";
import {
  evidenceFor,
  checkSegments,
  phaseTime,
  matchedSample,
  reliableClock,
} from "../src/replayAlignment.ts";
import { repExample } from "../src/repExample.ts";
import { comparable, firstPhase, duration } from "../src/repInsights.ts";

const rep = (liftMs, holdMs, lowerMs) => ({
  liftMs,
  holdMs,
  lowerMs,
  replay: {
    joint: 11,
    frames: Array.from(
      { length: 1 + (liftMs + holdMs + lowerMs) / 50 },
      (_, i) => ({ ms: i * 50, degrees: 100 + i, points: {} }),
    ),
  },
});
test("Each movement phase has its own clock regardless of which direction comes first", () => {
  const source = rep(1000, 250, 500),
    target = rep(500, 500, 2000);
  assert.ok(reliableClock(source));
  assert.equal(phaseTime(6, source, target, 500), 250);
  assert.equal(phaseTime(6, source, target, 1000), 500);
  assert.equal(phaseTime(6, source, target, 1125), 750);
  assert.equal(phaseTime(6, source, target, 1500), 2000);
  assert.equal(phaseTime(1, source, target, 250), 1000);
  assert.equal(phaseTime(1, source, target, 625), 2250);
  assert.equal(phaseTime(1, source, target, 1250), 2750);
  for (const id of [0, 1, 6, 8, 40, 48]) {
    for (let t = 0; t <= duration(source); t += 7) {
      const mapped = phaseTime(id, source, target, t);
      assert.ok(Math.abs(phaseTime(id, target, source, mapped) - t) < 0.001);
    }
  }
});
test("Never invent a hold, reuse a stale frame or stretch a completed rep", () => {
  const a = rep(500, 200, 1000),
    b = rep(1000, 0, 500);
  assert.equal(phaseTime(6, a, b, 500), 1000);
  assert.equal(phaseTime(6, a, b, 550), undefined);
  assert.equal(phaseTime(6, a, b, 700), 1000);
  assert.equal(phaseTime(6, a, b, 1200), 1250);
  assert.equal(matchedSample(6, a, b, 600, true), undefined);
  assert.equal(matchedSample(6, a, b, 600, false), b.replay.frames[12]);
  assert.equal(matchedSample(6, a, b, 1700, false), undefined);
  assert.equal(matchedSample(6, a, b, 1700, true), b.replay.frames.at(-1));
  b.replay.frames = b.replay.frames.filter((f) => f.ms < 800 || f.ms > 1200);
  assert.equal(reliableClock(b), false);
  assert.equal(matchedSample(6, a, b, 500, true), undefined);
});
test("Different speeds, same illustrated movement. Use real angle samples at the turn", () => {
  for (const id of [0, 1, 5, 6, 7, 8]) {
    const [first, second] = repExample(id);
    assert.ok(comparable(first, second));
    const a = first.metrics,
      b = second.metrics;
    const copy = structuredClone(a.replay);
    const atTurn = matchedSample(id, b, a, firstPhase(id, b), true);
    assert.ok(a.replay.frames.includes(atTurn));
    assert.ok(Math.abs(atTurn.ms - firstPhase(id, a)) <= 45);
    if (id === 1) {
      assert.equal(atTurn.degrees, 55);
      assert.equal(atTurn.ms, 480);
      assert.notEqual(
        matchedSample(id, b, a, firstPhase(id, b), false).degrees,
        atTurn.degrees,
      );
    }
    assert.deepEqual(copy, a.replay);
  }
});
test("Replay points are chosen inside the supporting interval, never outside it or on missing joints", () => {
  const r = rep(500, 200, 1000);
  r.biomechanics = {
    key: "pushup",
    label: "Body-line shift",
    degrees: 24,
    direction: 1,
    visibility: 95,
    window: { startMs: 410, endMs: 590 },
  };
  const f = r.replay.frames[10];
  const pts = {
    11: { x: 10, y: 10 },
    23: { x: 12, y: 12 },
    27: { x: 17, y: 14 },
  };
  f.points = pts;
  assert.equal(evidenceFor(1, r).frame, f);
  assert.equal(evidenceFor(19, r), undefined);
  delete pts[27];
  assert.equal(evidenceFor(1, r), undefined);
  pts[27] = { x: 17, y: 14 };
  for (const bad of [
    { visibility: 79 },
    { direction: 0 },
    { window: { startMs: 450, endMs: 550 } },
    { window: { startMs: -2, endMs: 570 } },
    { window: undefined },
  ]) {
    assert.equal(
      evidenceFor(1, { ...r, biomechanics: { ...r.biomechanics, ...bad } }),
      undefined,
    );
  }
  assert.deepEqual(checkSegments("squat", 24), [[12, 24]]);
  assert.deepEqual(checkSegments("hinge", 11), [
    [23, 25],
    [25, 27],
  ]);
  assert.deepEqual(checkSegments("curl", 12), [
    [12, 24],
    [12, 14],
  ]);
  assert.deepEqual(checkSegments("press", 12), [
    [11, 13],
    [13, 15],
    [12, 14],
    [14, 16],
  ]);
});
