import { test } from "node:test";
import assert from "node:assert/strict";
import { calibratedTracker } from "../src/calibration.ts";

function leg(degrees = 175, x = 300, first = 23) {
  const p = [];
  const angle = (degrees * Math.PI) / 180;
  p[first] = {
    x: x + 100 * Math.sin(angle),
    y: 226 + 100 * Math.cos(angle),
    visibility: 0.94,
  };
  p[first + 2] = { x, y: 226, visibility: 0.93 };
  p[first + 4] = { x, y: 326, visibility: 0.95 };
  return p;
}
const standing = leg();
const squat = leg(90);

function simulate(counting = true, id = 0) {
  const next = calibratedTracker(id, counting);
  let time = 0;
  const read = (p, step = 75, w = 640, h = 480) =>
    next(p, (time += step), w, h);
  const feed = (p, n = 5) => Array.from({ length: n }, () => read(p));
  return { read, feed };
}

test("preview requires stillness, three fresh frames and a neutral start, and never counts", () => {
  const { read, feed } = simulate(false);
  assert.equal(read([]).status, "empty");
  assert.equal(feed(squat, 8).at(-1).status, "start");
  for (let i = 0; i < 16; i++)
    assert.notEqual(read(leg(175, i % 2 ? 230 : 300)).status, "ready");
  assert.equal(feed(standing, 8).at(-1).status, "ready");
  assert.equal(read(squat).status, "start");
  assert.ok(
    [...feed(squat), ...feed(standing, 10)].every((r) => !r.rep && !r.sample),
  );
  assert.equal(read(standing, 500).status, "steady");
  assert.equal(read(standing, 0).status, "steady");
  assert.equal(read(standing, 350).status, "steady");
});

test("cropping, missing frames and camera rotation cannot stitch two half reps together", () => {
  for (const loss of [
    (read) => read([]),
    (read) => read(standing, 501),
    (read) => read(standing, 0),
    (read) => read(standing, 75, 480, 640),
  ]) {
    const { feed, read } = simulate();
    assert.equal(feed(standing).at(-1).status, "ready");
    feed(squat);
    assert.notEqual(loss(read).status, "ready");
    assert.equal(feed(standing).filter((r) => r.rep).length, 0);
    feed(squat);
    assert.equal(feed(standing).filter((r) => r.rep).length, 1);
  }
});

test("active tracking rejects a brief false start, tolerates motion and recalibrates on sustained drift", () => {
  const { read, feed } = simulate();
  read(standing);
  feed(squat);
  assert.ok(feed(standing).every((r) => !r.rep));
  assert.equal(read(leg(90, 3)).status, "ready");
  feed(squat);
  assert.equal(feed(standing).filter((r) => r.rep).length, 1);
  assert.equal(feed(leg(175, 5), 10).at(-1).status, "center");
  assert.equal(feed(standing).at(-1).status, "ready");
});

test("a standing person with arms down does not unlock the push-up prompt", () => {
  const { feed } = simulate(false, 1);
  const p = leg(175, 320, 11);
  p[23] = { x: 320, y: 238, visibility: 1 };
  p[25] = { x: 320, y: 350, visibility: 1 };
  assert.equal(feed(p, 10).at(-1).status, "start");
  p[23].x = 125;
  assert.equal(feed(p, 10).at(-1).status, "ready");
});

test("a short neutral stance still arms fast jumping jacks after start", () => {
  const { read } = simulate(true, 2);
  const person = (jumping) => {
    const points = [];
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      for (const [joint, x, y] of [
        [11, 49, 120],
        [13, 56, jumping ? 50 : 188],
        [23, 32, 235],
        [27, jumping ? 136 : 33, 410],
      ])
        points[joint + i] = { x: 320 + side * x, y, visibility: 0.99 };
    }
    return points;
  };
  const closed = person(false),
    open = person(true);
  const results = [
    closed,
    closed,
    open,
    open,
    open,
    open,
    closed,
    closed,
    closed,
  ].map((p) => read(p));
  assert.equal(results.filter((r) => r.rep).length, 1);
});
