import test from "node:test";
import assert from "node:assert/strict";
import { motionTracker } from "../src/motion.ts";
import { calibratedTracker } from "../src/calibration.ts";
import { startPosition } from "../src/startPosition.ts";

// Pixel-space chains with known bend angles and projected thigh lengths.
function chain(j, angle, length = 100, visibility = 0.98, p = []) {
  const a = (angle * Math.PI) / 180,
    x = j % 2 ? 300 : 345;
  p[j] = {
    x: x + length * Math.sin(a),
    y: 220 + length * Math.cos(a),
    visibility,
  };
  p[j + 2] = { x, y: 220, visibility };
  p[j + 4] = { x, y: 320, visibility };
  return p;
}

test("only a fresh, uninterrupted ready stance can prime the first rep", () => {
  for (const situation of [
    "ready",
    "gap",
    "bent",
    "lost",
    "rotate",
    "duplicate",
    "too short",
  ]) {
    const position = startPosition(0),
      preview = calibratedTracker(0, false);
    let t = 0;
    const watch = (p) => {
      const frame = preview(p, (t += 75), 640, 480);
      assert.equal(frame.rep, false);
      position.observe(frame, p, t, 640, 480);
    };
    for (let n = 0; n < (situation === "too short" ? 3 : 9); n++)
      watch(chain(23, 175));
    if (situation === "lost") watch([]);
    if (situation === "bent") watch(chain(23, 90));
    const start =
      t + (situation === "gap" ? 220 : situation === "duplicate" ? 0 : 75);
    const read = position.take(start) ?? calibratedTracker(0);
    assert.equal(position.take(start + 1), undefined);
    const counts = [
      135, 125, 95, 90, 90, 90, 90, 135, 172, 175, 175, 175, 175,
    ].map((a, n) =>
      read(
        chain(23, a),
        start + n * 75,
        situation === "rotate" ? 480 : 640,
        480,
      ),
    );
    assert.equal(
      counts.filter((f) => f.rep).length,
      Number(situation === "ready"),
      situation,
    );
  }
});

test("the second leg can supply a whole squat, never a spliced or newly visible half", () => {
  for (const condition of [
    "clear",
    "hidden",
    "late",
    "stationary",
    "one-frame",
    "incomplete",
    "no transit",
  ]) {
    const track = motionTracker(0);
    let t = 0;
    const feed = (left, right, len = 100, v = 0.91) =>
      track(chain(23, left, len, 0.99, chain(24, right, 100, v)), (t += 75));
    const many = (n, ...args) => Array.from({ length: n }, () => feed(...args));
    const readings = [
      ...many(6, 175, 175, 100, condition === "late" ? 0 : 0.91),
      ...many(3, 160, condition === "no transit" ? 175 : 135),
      ...many(2, 147, 100, condition === "stationary" ? 100 : 55),
      ...many(
        4,
        140,
        88,
        condition === "one-frame" || condition === "stationary" ? 100 : 44,
        condition === "hidden" ? 0 : 0.91,
      ),
      ...many(3, 160, 132),
      ...many(5, 175, condition === "incomplete" ? 135 : 175),
    ];
    const reps = readings.filter((f) => f.rep);
    assert.equal(reps.length, Number(condition === "clear"), condition);
    if (reps.length) assert.equal(reps[0].joint, 24);
  }
});

test("fast push-ups require observed lockout, clear frames and a sustained return", () => {
  for (const [peak, visibility, expected] of [
    [[145, 158, 152, 145], 0.98, 1],
    [[145, 153, 152, 145], 0.98, 0],
    [[145, 170, 138, 135], 0.98, 0],
    [[145, 158, 152, 145], 0.75, 0],
    [[145, 158, 152, 145], 0, 0],
  ]) {
    const track = motionTracker(1);
    let time = 0;
    const feed = (a, v = 0.98) => track(chain(11, a, 100, v), (time += 70));
    for (const a of [173, 173, 173, 134, 126, 90, 85, 85, 85, 85, 125, 130])
      feed(a);
    const result = peak.map((a) => feed(a, visibility));
    assert.equal(result.filter((r) => r.rep).length, expected);
    const rest = Array.from({ length: 6 }, () => feed(170));
    assert.equal(
      rest.filter((r) => r.rep).length,
      visibility === 0 ? 0 : 1 - expected,
    );
  }
});

test("a sideways hand release at floor level is not a push-up return", () => {
  const track = motionTracker(1);
  let time = 0;
  const hold = (points) =>
    Array.from({ length: 6 }, () => track(points, (time += 70)));
  const opened = chain(11, 178);
  for (const i of [11, 13, 15])
    [opened[i].x, opened[i].y] = [opened[i].y, opened[i].x];
  assert.ok(hold(opened).every((f) => !f.atStart));
  hold(chain(11, 175));
  hold(chain(11, 80));
  assert.ok(hold(opened).every((f) => !f.rep));
  hold(chain(11, 85));
  assert.equal(hold(chain(11, 175)).filter((f) => f.rep).length, 1);
});
