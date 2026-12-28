import assert from "node:assert/strict";
import test from "node:test";
import { checkInView } from "../src/checkInView.ts";
import { calibratedTracker } from "../src/calibration.ts";
import { formMeter } from "../src/formMetrics.ts";
import { cycleFor } from "./profile-poses.mjs";

function fixture(id, side = 0) {
  const tracker = calibratedTracker(id),
    meter = formMeter(id);
  const cycle = cycleFor(id, { side });
  for (const [index, points] of cycle.entries()) {
    const now = index * 50;
    const reading = tracker(points, now, 640, 480);
    const { metrics } = meter.frame(points, reading, now, 480);
    if (reading.rep) {
      assert.ok(metrics.biomechanics);
      const start = () => checkInView(id, metrics, now, 640, 480);
      return {
        metrics,
        now,
        start,
        rest: cycle.slice(index + 1),
        neutral: cycle.at(-1),
      };
    }
  }
  assert.fail("Synthetic rep did not finish");
}

test("Both tracked sides can settle, gesture and return to neutral on each measured lift", () => {
  for (const id of [0, 1, 6, 40, 48]) {
    for (const side of [0, 1]) {
      const { start, now, rest, neutral } = fixture(id, side);
      const check = start();
      let time = now;
      for (const points of rest)
        assert.ok(check(points, (time += 50), 640, 480), String(id));
      const gesture = structuredClone(neutral);
      for (const i of [13, 14, 15, 16]) gesture[i].visibility = 0;
      for (let i = 0; i < 100; i++)
        assert.ok(check(gesture, (time += 50), 640, 480));
      assert.ok(check(neutral, (time += 50), 640, 480));
    }
  }
});

test("A single missing, unreliable or out-of-frame anchor permanently breaks continuity", () => {
  for (const [id, required] of [
    [0, [11, 23, 27]],
    [1, [11, 23, 27]],
    [6, [11, 23]],
    [40, [11, 23, 27]],
    [48, [11, 12, 23, 24]],
  ]) {
    const { start, now, neutral } = fixture(id);
    for (const i of required)
      for (const changes of [
        { visibility: 0.79 },
        { visibility: 1.1 },
        { x: NaN },
        { x: 640 },
        { y: -1 },
        { y: 480 },
      ]) {
        const check = start();
        const invalid = structuredClone(neutral);
        Object.assign(invalid[i], changes);
        assert.equal(check(invalid, now + 50, 640, 480), false, String(id));
        assert.equal(check(neutral, now + 100, 640, 480), false);
      }
  }
});

test("Pan, zoom, rotation, shoulder narrowing and foot drift invalidate a stable-looking pose", () => {
  const { start, now, neutral } = fixture(6);
  const smaller = structuredClone(neutral);
  smaller[11].y += 20;
  assert.equal(start()(smaller, now + 50, 640, 480), false);
  const rotated = structuredClone(neutral);
  rotated[11].x += 23;
  rotated[23].x -= 12;
  assert.equal(start()(rotated, now + 50, 640, 480), false);
  const check = start();
  const pan = structuredClone(neutral);
  for (let i = 1; i <= 20; i++) {
    for (const point of pan) point.x++;
    assert.equal(check(pan, now + i * 50, 640, 480), i <= 13);
  }
  for (const [id, i, dx] of [
    [48, 12, 14],
    [0, 27, 16],
  ]) {
    const camera = fixture(id);
    const moved = structuredClone(camera.neutral);
    moved[i].x += dx;
    assert.equal(camera.start()(moved, camera.now + 50, 640, 480), false);
  }
});

test("Clock gaps, stale frames, dimension changes and long pauses cannot reconnect", () => {
  const { now, start, neutral } = fixture(1);
  for (const [dt, w, h] of [
    [0, 640, 480],
    [-1, 640, 480],
    [NaN, 640, 480],
    [250, 640, 480],
    [10, 641, 480],
    [10, 640, 481],
  ]) {
    const check = start();
    assert.equal(check(neutral, now + dt, w, h), false);
    assert.equal(check(neutral, now + 50, 640, 480), false);
  }
  assert.equal(start()([], now + 50, 640, 480), false);
  const check = start();
  for (let dt = 200; dt <= 60000; dt += 200)
    assert.equal(check(neutral, now + dt, 640, 480), true);
  assert.equal(check(neutral, now + 60001, 640, 480), false);
});

test("Only an eligible measured rep can anchor the view and no source frames are retained", () => {
  const { metrics, now, start, neutral } = fixture(1);
  const guard = start();
  assert.equal(checkInView(19, metrics, now, 640, 480), undefined);
  assert.equal(checkInView(6, metrics, now, 640, 480), undefined);
  for (const patch of [
    { visibility: 79 },
    { side: "right" },
    { segment: undefined },
    { biomechanics: undefined },
    { biomechanics: { ...metrics.biomechanics, visibility: 79 } },
    { replay: undefined },
    { lowerMs: 0 },
  ])
    assert.equal(
      checkInView(1, { ...metrics, ...patch }, now, 640, 480),
      undefined,
    );
  metrics.replay.frames.at(-1).points[23].x = NaN;
  assert.equal(start(), undefined);
  assert.equal(guard(neutral, now + 50, 640, 480), true);
});
