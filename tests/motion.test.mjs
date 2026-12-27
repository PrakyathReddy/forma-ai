import test from "node:test";
import assert from "node:assert/strict";
import { motionTracker, summarizeMotion } from "../src/motion.ts";

// Synthetic pixel-space limbs, one frame each 100ms. No camera data needed.
function limb(first, degrees, visibility = 0.95, p = []) {
  const rad = (degrees * Math.PI) / 180;
  p[first] = { x: 200, y: 100, visibility };
  p[first + 2] = { x: 200, y: 200, visibility };
  p[first + 4] = {
    x: 200 + 100 * Math.sin(rad),
    y: 200 - 100 * Math.cos(rad),
    visibility,
  };
  return p;
}
function feed(id) {
  const track = motionTracker(id);
  let t = 0;
  const frame = (points, step = 100) => track(points, (t += step));
  const hold = (points, n = 4) =>
    Array.from({ length: n }, () => frame(points));
  return { frame, hold };
}
const reps = (frames) => frames.filter((f) => f.rep);

for (const [id, first, title] of [
  [0, 23, "squat"],
  [1, 12, "push-up"],
]) {
  test(
    title +
      " measures excursion and movement duration independently of standing rest",
    () => {
      const { hold } = feed(id);
      for (const waiting of [4, 40]) {
        const cycle = [
          ...hold(limb(first, 173), waiting),
          ...hold(limb(first, 130), 2),
          ...hold(limb(first, 84), 5),
          ...hold(limb(first, 139), 2),
          ...hold(limb(first, 173)),
        ];
        const hit = reps(cycle);
        assert.equal(hit.length, 1);
        assert.equal(hit[0].angleDeg, 173);
        assert.deepEqual(hit[0].sample, { rangeDeg: 89, durationMs: 900 });
      }
    },
  );
}

test("a misplaced joint for a single frame cannot drive the estimate", () => {
  const { hold, frame } = feed(0);
  const cycle = [
    ...hold(limb(23, 170)),
    frame(limb(23, 60)),
    ...hold(limb(23, 170)),
    ...hold(limb(23, 100)),
    frame(limb(23, 35)),
    ...hold(limb(23, 100)),
    ...hold(limb(23, 170)),
  ];
  const hit = reps(cycle);
  assert.equal(hit.length, 1);
  assert.equal(hit[0].sample.rangeDeg, 70);
});

test("occlusion, frame gaps, or a collapsed limb discard unfinished reps", () => {
  for (const [p, dt] of [
    [[], 100],
    [limb(23, 80, 0.6), 100],
    [limb(23, 80), 501],
    [limb(23, 80), 0],
    [limb(23, NaN), 100],
    [
      Object.assign(limb(23, 80), { 25: { x: 202, y: 100, visibility: 1 } }),
      100,
    ],
  ]) {
    const { frame, hold } = feed(0);
    hold(limb(23, 170));
    hold(limb(23, 80));
    assert.equal(frame(p, dt).available, false);
    assert.equal(reps(hold(limb(23, 170))).length, 0);
    hold(limb(23, 80));
    assert.equal(reps(hold(limb(23, 170))).length, 1);
  }
});

test("keeps the same side even when the other briefly becomes clearer", () => {
  const { hold, frame } = feed(0);
  const both = (left, right) => limb(23, 120, left, limb(24, 170, right));
  hold(both(0.8, 0.9));
  assert.equal(frame(both(1, 0.8)).angleDeg, 170);
  hold(limb(24, 83));
  assert.equal(frame(limb(23, 170)).available, false);
  assert.equal(reps(hold(limb(23, 170))).length, 0);
});

test("starting a new set halfway through a rep cannot credit it", () => {
  const first = feed(1);
  first.hold(limb(11, 170));
  first.hold(limb(11, 74));
  const next = feed(1);
  next.hold(limb(11, 74));
  assert.equal(reps(next.hold(limb(11, 170))).length, 0);
});

test("an arm lift with a clearly straight supporting arm is not a two-arm push-up", () => {
  const { hold } = feed(1);
  const arms = (left, right, confidence = 0.9) =>
    limb(11, left, 0.99, limb(12, right, confidence));
  const cycle = (bottom) =>
    reps([
      ...hold(arms(170, 170)),
      ...hold(bottom, 6),
      ...hold(arms(170, 170)),
    ]);
  assert.equal(cycle(arms(82, 173)).length, 0);
  assert.equal(cycle(arms(82, 110)).length, 1);
  assert.equal(cycle(arms(82, 170, 0.4)).length, 1);
});

test("long holds and non-calibrated exercises count without movement samples", () => {
  for (const [id, frames] of [
    [0, 155],
    [4, 6],
  ]) {
    const { hold } = feed(id);
    hold(limb(23, 170));
    hold(limb(23, 90), frames);
    const hit = reps(hold(limb(23, 170)));
    assert.equal(hit.length, 1);
    assert.equal(hit[0].sample, undefined);
  }
});

test("compare two sustained changes against the medians of the first three reps", () => {
  const rep = (rangeDeg, durationMs) => ({ rangeDeg, durationMs });
  const base = [rep(98, 1200), rep(100, 3000), rep(160, 1000)];
  assert.equal(summarizeMotion(base.slice(1)), null);
  assert.deepEqual(summarizeMotion(base), {
    baselineDeg: 100,
    baselineMs: 1200,
    cue: null,
  });
  const smaller = rep(75, 1250),
    slower = rep(95, 1800);
  const cue = (...tail) => summarizeMotion([...base, ...tail]).cue;
  assert.equal(cue(smaller), null);
  assert.equal(cue(smaller, slower), null);
  assert.equal(cue(smaller, smaller), "range");
  assert.equal(cue(slower, slower), "pace");
  assert.equal(cue(smaller, smaller, base[0]), null);
  assert.equal(cue(rep(84, 1590), rep(85, 1570)), null);
});

test("reacquiring a bent elbow prompts a reset without awarding a partial rep", () => {
  const { hold, frame } = feed(1);
  const bent = limb(11, 80);
  const ready = limb(11, 170);
  assert.ok(hold(bent).every((f) => f.needsStart && !f.rep));
  const top = hold(ready);
  assert.equal(reps(top).length, 0);
  assert.ok(!top.at(-1).needsStart);
  assert.equal(reps([...hold(bent), ...hold(ready)]).length, 1);
  frame([]);
  assert.ok(hold(bent).every((f) => f.needsStart && !f.rep));
});
