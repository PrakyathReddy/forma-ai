import assert from "node:assert/strict";
import { test } from "node:test";
import { createScaleGuard } from "../src/heightCheck.ts";
import { calibratedTracker } from "../src/calibration.ts";
import { formMeter } from "../src/formMetrics.ts";

const point = (x, y) => ({ x, y, visibility: 0.95 });
const ready = { status: "ready", counterReady: true, joint: 11 };
function person(scale = 1) {
  const p = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
  for (const [i, y] of [
    [0, 72],
    [11, 120],
    [13, 200],
    [15, 275],
    [23, 240],
    [25, 336],
    [27, 422],
    [29, 440],
  ])
    p[i] = point(320, 240 + (y - 240) * scale);
  return p;
}
function feed(guard, p, start = 0, reading = ready) {
  return [0, 50, 100]
    .map((t) => guard.check(p, reading, 480, start + t))
    .at(-1);
}

test("estimated distance requires two stable neutral links from the calibrated side", () => {
  const g = createScaleGuard(6);
  const p = person();
  assert.equal(feed(g, p), "uncertain");
  g.capture(p, 480);
  assert.equal(g.check(p, ready, 480, 0), "uncertain");
  assert.equal(feed(g, person(1.04), 50), "ok");
  assert.equal(g.check(p, { ...ready, joint: 12 }, 480, 200), "uncertain");
  assert.equal(
    g.check(p, { ...ready, counterReady: false }, 480, 250),
    "uncertain",
  );
  assert.equal(feed(g, p, 300), "ok");
  p[23].visibility = 0.4;
  assert.equal(g.check(p, ready, 480, 450), "uncertain");
  assert.equal(feed(g, person(), 500), "ok");
  assert.equal(g.check(person(), ready, 480, 1200), "uncertain");
  assert.equal(g.check(person(), ready, 480, NaN), "uncertain");
  assert.equal(g.check(person(), ready, 0, 1300), "uncertain");
  g.reset();
  assert.equal(feed(g, person()), "uncertain");
  g.capture(p, 480);
  assert.equal(feed(g, person()), "uncertain");
});

test("one discrepant link and brief changes do not permanently invalidate scale", () => {
  const g = createScaleGuard(6);
  const p = person();
  g.capture(p, 480);
  assert.equal(feed(g, p), "ok");
  p[13].y -= 24;
  for (let t = 200; t <= 900; t += 100)
    assert.equal(g.check(p, ready, 480, t), "uncertain");
  assert.equal(feed(g, person(0.8), 950), "uncertain");
  assert.equal(feed(g, person(), 1100), "ok");
});

test("a scale change during motion withholds travel without latching a camera move", () => {
  const g = createScaleGuard(6);
  g.capture(person(), 480);
  assert.equal(feed(g, person()), "ok");
  for (let t = 200; t <= 900; t += 100)
    assert.equal(
      g.check(person(0.8), { ...ready, counterReady: false }, 480, t),
      "uncertain",
    );
  assert.equal(feed(g, person(), 1000), "ok");
});

test("sustained neutral scale drift in either direction latches until a new capture", () => {
  for (const factor of [0.8, 1.16]) {
    const g = createScaleGuard(6),
      p = person(factor);
    g.capture(person(), 480);
    assert.equal(feed(g, person()), "ok");
    for (let t = 200; t < 650; t += 50)
      assert.equal(g.check(p, ready, 480, t), "uncertain");
    assert.equal(g.check(p, ready, 480, 650), "moved");
    assert.equal(feed(g, person(), 700), "moved");
    g.capture(p, 480);
    assert.equal(feed(g, p, 900), "ok");
  }
});

test("exercise-specific references tolerate a squat, a hinge, a plank and an overhead reach", () => {
  for (const id of [0, 1, 5, 7, 8]) {
    const g = createScaleGuard(id);
    const pose = person();
    if (id === 5)
      for (const i of [11, 13, 23]) pose[i + 1] = point(380, pose[i].y);
    g.capture(pose, 480);
    if (id === 1) pose[23] = point(440, 120);
    if (id === 7) pose[23] = point(414, 205);
    if (id === 8) {
      pose[11] = point(320, 220);
      pose[13] = point(320, 140);
      pose[15] = point(320, 65);
      pose[23] = point(320, 335);
    }
    const reading = {
      ...ready,
      joint: id === 0 ? 23 : id === 5 ? undefined : 11,
    };
    assert.equal(feed(g, pose, 0, reading), "ok");
    if (id === 0) pose[23] = point(250, 314);
    if (id === 5) pose[13] = point(250, 130);
    for (let t = 200; t <= 900; t += 100)
      assert.equal(
        g.check(pose, { ...reading, counterReady: false }, 480, t),
        "ok",
      );
  }
});

test("the same simulated curl retains its count and timing but loses cm when the user steps back", () => {
  for (const scale of [1, 0.8, 0.6]) {
    const guard = createScaleGuard(6),
      meter = formMeter(6),
      track = calibratedTracker(6);
    guard.capture(person(), 480);
    const result = [];
    for (let t = 0; t < 5800; t += 32) {
      const p = person(scale);
      const fraction = Math.max(
        0,
        Math.min(1, (t - 1300) / 1280, (5060 - t) / 1920),
      );
      const a = ((111 + 59 * Math.cos(fraction * Math.PI)) * Math.PI) / 180;
      p[15] = point(
        p[13].x + 75 * scale * Math.sin(a),
        p[13].y - 75 * scale * Math.cos(a),
      );
      const frame = track(p, t, 640, 480);
      const current = guard.check(p, frame, 480, t);
      const data = meter.frame(
        p,
        frame,
        t,
        480,
        current === "ok" ? 200 : undefined,
      );
      if (frame.rep) result.push(data.metrics);
    }
    assert.equal(result.length, 1);
    assert.ok(result[0].liftMs > 0 && result[0].lowerMs > 0);
    if (scale === 1) assert.ok(result[0].cm > 40);
    else assert.equal(result[0].cm, undefined);
  }
});
