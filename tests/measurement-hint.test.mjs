import assert from "node:assert/strict";
import test from "node:test";
import { mechanicsKey } from "../src/biomechanics.ts";
import { calibratedTracker } from "../src/calibration.ts";
import { formMeter } from "../src/formMetrics.ts";
import { measurementHint } from "../src/measurementHint.ts";
import { cycleFor, poseFor } from "./profile-poses.mjs";

const ready = { status: "ready", joint: 11 };
function tip(key, points, joint = 11) {
  const hint = measurementHint(key);
  const sample = (t) => hint.read({ ...ready, joint }, points, 640, 480, t);
  assert.equal(sample(0), undefined);
  assert.equal(sample(100), undefined);
  return sample(200);
}

test("a weak landmark still allows a counted rep but explains the missing form check", () => {
  for (const [id, index, part] of [
    [0, 11, /near shoulder/],
    [1, 27, /near ankle/],
    [6, 23, /near hip/],
    [40, 27, /near ankle.*knee bend/],
    [48, 24, /both hips.*elbow angles/],
  ]) {
    const read = calibratedTracker(id),
      meter = formMeter(id);
    const hint = measurementHint(mechanicsKey(id));
    const reps = [],
      hints = new Set();
    for (const [i, points] of cycleFor(id).entries()) {
      if (i >= 25 && i <= 32) points[index].visibility = 0.79;
      const t = i * 50;
      const frame = read(points, t, 640, 480);
      const observed = hint.read(frame, points, 640, 480, t);
      if (observed) hints.add(observed);
      if (i === 33) assert.equal(observed, undefined);
      const { metrics } = meter.frame(points, frame, t, 480);
      if (frame.rep) reps.push(metrics);
    }
    assert.equal(reps.length, 1, String(id));
    assert.ok(reps[0]);
    assert.equal(reps[0].biomechanics, undefined);
    assert.equal(hints.size, 1);
    assert.match([...hints][0], part);
  }
});

test("a front press needs both arms and hips, while a hinge uses only the tracked side", () => {
  for (const [joint, part] of [
    [11, "shoulders"],
    [13, "elbows"],
    [15, "wrists"],
    [23, "hips"],
  ]) {
    for (const side of [0, 1]) {
      const points = poseFor(48, 0);
      points[joint + side].x = 641;
      assert.match(tip("press", points), new RegExp("both " + part));
      points[24].visibility = 0.79;
      if (joint !== 23)
        assert.equal(tip("press", points), "Show both arms and hips");
    }
  }
  const points = poseFor(40, 0, { side: 1 });
  points[28].visibility = 0.8;
  assert.equal(tip("hinge", points, 12), undefined);
  points[28].y = 481;
  assert.match(tip("hinge", points, 12), /near ankle/);
  points[28] = undefined;
  assert.match(tip("hinge", points, 12), /near ankle/);
  assert.equal(tip(undefined, points, 12), undefined);
  assert.equal(tip("hinge", points, 23), undefined);
});

test("a flicker, lost frame, setup prompt or gesture cannot carry a stale hint into a set", () => {
  const points = poseFor(40, 0);
  points[27].visibility = 0.75;
  const hint = measurementHint("hinge");
  const read = (t, status = "ready") =>
    hint.read({ ...ready, status }, points, 640, 480, t);
  assert.equal(read(0), undefined);
  assert.equal(read(100), undefined);
  assert.equal(read(300), undefined);
  assert.equal(read(400), undefined);
  assert.equal(read(500, "ankle"), undefined);
  assert.equal(read(600), undefined);
  assert.equal(read(700), undefined);
  hint.reset();
  assert.equal(read(800), undefined);
  assert.equal(read(900), undefined);
  assert.match(read(1000), /ankle/);
  points[27].visibility = 1;
  assert.equal(read(1050), undefined);
});
