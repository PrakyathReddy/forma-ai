import assert from "node:assert/strict";
import test from "node:test";
import { createHeightCheck, heightGuides } from "../src/heightCheck.ts";

function person(side = 0, width = 640, height = 480) {
  const points = [];
  for (const [i, y] of [
    [0, 0.15],
    [11, 0.25],
    [23, 0.5],
    [25, 0.7],
    [27, 0.88],
    [29, 0.916],
  ])
    points[i ? i + side : 0] = {
      x: width / 2,
      y: height * y,
      visibility: 0.95,
    };
  return points;
}

test("height preview accepts either profile using the actual source frame", () => {
  for (const [side, w, h] of [
    [0, 640, 480],
    [1, 480, 854],
  ]) {
    const points = person(side, w, h);
    if (side) {
      // With a hidden nose or heel, the ear and same-side toe also work.
      points[8] = points[0];
      points[32] = points[30];
      delete points[0];
      delete points[30];
    }
    const check = createHeightCheck();
    assert.deepEqual(
      [0, 60, 120].map((t) => check(points, t, w, h)),
      [false, false, true],
    );
    points[11 + side].y += 0.005 * h;
    assert.ok(check(points, 180, w, h));
  }
  const [crown, floor] = heightGuides;
  assert.ok(Math.abs(168 / (floor - crown) - 200) < 1e-8);
});

test("height preview rejects a partial, poorly aligned or crouched body", () => {
  for (const change of [
    (p) => delete p[0],
    (p) => (p[0].y = 40),
    (p) => (p[0].y = 115),
    (p) => (p[29].y = 465),
    (p) => (p[27].x = NaN),
    (p) => (p[23].visibility = 0.6),
    (p) => (p[29].visibility = undefined),
    (p) => (p[11].x = 220),
    (p) => (p[25].x = 390),
    (p) => {
      p[30] = p[29];
      delete p[29];
    },
  ]) {
    const points = person(),
      check = createHeightCheck();
    change(points);
    for (const t of [0, 60, 120, 200])
      assert.equal(check(points, t, 640, 480), false);
  }
});

test("height preview resets on slow drift, a side swap, lost frames and geometry changes", () => {
  const check = createHeightCheck(),
    points = person();
  const read = (t, p = points, w = 640, h = 480) => check(p, t, w, h);
  read(0);
  read(60);
  assert.ok(read(120));
  points.forEach((p) => (p.x += 7));
  assert.ok(read(180));
  points.forEach((p) => (p.x += 7));
  assert.equal(read(240), false);
  read(300);
  assert.ok(read(360));
  assert.equal(read(420, person(1)), false);
  read(480, person(1));
  assert.ok(read(540, person(1)));
  assert.equal(read(600, []), false);
  assert.equal(read(660, person(1)), false);
  read(720, person(1));
  assert.ok(read(780, person(1)));
  assert.equal(read(1400, person(1)), false);
  read(1460, person(1));
  assert.ok(read(1520, person(1)));
  assert.equal(read(1580, person(1), 639), false);
  assert.equal(read(1640, person(1), 0), false);
  assert.equal(read(NaN), false);
});
