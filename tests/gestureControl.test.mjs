import test from "node:test";
import assert from "node:assert/strict";
import { gestureControl } from "../src/gestureControl.ts";

function hand(name, side = "Left", score = 0.94) {
  return {
    gestures: [[{ categoryName: name, score }]],
    handedness: [[{ categoryName: side }]],
    landmarks: [Array.from({ length: 21 }, () => ({ x: 0.4, y: 0.6 }))],
  };
}
const talk = hand("Victory");
const stop = hand("Thumb_Down", "Right");
const resume = hand("Thumb_Up");
const palm = hand("Open_Palm");
const missing = { gestures: [], handedness: [], landmarks: [] };

for (const [action, sign, ms] of [
  ["talk", talk, 800],
  ["resume", resume, 800],
  ["stop", stop, 550],
]) {
  test(action + " takes a sustained hold and fires once until released", () => {
    const detect = gestureControl();
    for (let t = 0; t < ms; t += 50)
      assert.deepEqual(detect(sign, t), {
        action,
        fire: false,
        latched: false,
      });
    assert.deepEqual(detect(sign, ms), { action, fire: true, latched: true });
    assert.equal(detect(missing, ms + 50), undefined);
    for (let t = ms + 100; t < ms + 1400; t += 100)
      assert.deepEqual(detect(sign, t), { action, fire: false, latched: true });
    detect(palm, ms + 1400);
    detect(palm, ms + 1600);
    for (let t = 0; t < ms; t += 50)
      assert.equal(detect(sign, ms + 1700 + t).fire, false);
    assert.equal(detect(sign, 2 * ms + 1700).fire, true);
  });
}

test("a second hand can signal stop while the first one is still held", () => {
  const both = Object.fromEntries(
    Object.keys(talk).map((k) => [k, [...talk[k], ...stop[k]]]),
  );
  const detect = gestureControl();
  for (let t = 0; t <= 800; t += 100) detect(talk, t);
  for (let t = 900; t < 1450; t += 100)
    assert.equal(detect(both, t).action, "stop");
  assert.deepEqual(detect(both, 1450), {
    action: "stop",
    fire: true,
    latched: true,
  });
});

test("ordinary reps, missing or clipped hands and unreliable detections are neutral", () => {
  const clipped = hand("Victory");
  clipped.landmarks[0][8].x = 1.1;
  const detect = gestureControl();
  for (const frame of [
    palm,
    hand("Closed_Fist"),
    hand("None"),
    missing,
    clipped,
    hand("Thumb_Down", "Left", 0.59),
    hand("Victory", "Left", NaN),
    hand("Thumb_Up", "Left", 1.1),
  ]) {
    for (let t = 0; t <= 1000; t += 100)
      assert.equal(detect(frame, t), undefined);
  }
});

test("a hold cannot span different hands, gestures, camera stalls or reversed time", () => {
  for (const [interrupt, when] of [
    [hand("Victory", "Right"), 700],
    [resume, 700],
    [missing, 700],
    [talk, 1100],
    [talk, 500],
    [talk, NaN],
  ]) {
    const detect = gestureControl();
    for (let t = 0; t <= 600; t += 100) detect(talk, t);
    assert.ok(!detect(interrupt, when)?.fire);
    const t = Number.isFinite(when) ? when : 700;
    assert.equal(detect(talk, t + 100).fire, false);
    assert.equal(detect(talk, t + 300).fire, false);
  }
});
