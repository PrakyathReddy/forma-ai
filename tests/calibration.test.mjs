import test from "node:test";
import assert from "node:assert/strict";
import {
  calibrationGate,
  framing,
  calibrationSpeech,
} from "../src/calibration.ts";
import { languages } from "../src/domain.ts";

const point = (x, y, visibility = 0.95) => ({ x, y, visibility });
function side(s = 0) {
  const p = [];
  for (const [i, x, y] of [
    [11, 0.5, 0.2],
    [13, 0.55, 0.35],
    [15, 0.62, 0.47],
    [23, 0.48, 0.47],
    [25, 0.49, 0.68],
    [27, 0.51, 0.87],
  ])
    p[i + s] = point(x, y);
  return p;
}
function front() {
  const p = side();
  const right = side(1);
  for (let i = 0; i < right.length; i++)
    if (right[i]) p[i] = { ...right[i], x: right[i].x + 0.18 };
  return p;
}

test("framing uses source dimensions, accepts a side view and a horizontal push-up", () => {
  assert.equal(framing(0, side()).status, "ready");
  assert.equal(framing(4, side(1)).status, "ready");
  const horizontal = side().map((p) => point(p.y, p.x));
  assert.equal(framing(1, horizontal).status, "ready");
  for (const id of [2, 3, 5])
    assert.equal(framing(id, front()).status, "ready");
});

test("cropped, tiny, low-confidence, collapsed and one-sided front framing cannot pass", () => {
  const cropped = side();
  cropped[27].y = 0.99;
  assert.equal(framing(0, cropped).status, "back");
  const far = side().map((p) => point(0.5 + p.x * 0.2, 0.4 + p.y * 0.2));
  assert.equal(framing(0, far).status, "closer");
  const missing = side();
  missing[27].visibility = 0.4;
  assert.equal(framing(0, missing).status, "framing");
  const collapsed = side();
  collapsed[25] = collapsed[23];
  assert.equal(framing(0, collapsed).status, "framing");
  assert.equal(framing(2, side()).status, "framing");
  assert.equal(framing(0, []).status, "framing");
});

test("require a continuous same-view interval; gaps, malformed timestamps and move changes reset", () => {
  const gate = calibrationGate();
  const p = side();
  assert.equal(gate.frame(0, p, 0), "hold");
  for (const t of [100, 200, 300, 400, 500])
    assert.equal(gate.frame(0, p, t), "hold");
  assert.equal(gate.frame(0, p, 600), "ready");
  assert.equal(gate.frame(0, [], 650), "framing");
  assert.equal(gate.frame(0, p, 700), "hold");
  assert.equal(gate.frame(0, p, 1500), "hold");
  assert.equal(gate.frame(0, side(1), 1600), "hold");
  assert.equal(gate.frame(0, front(), 1700), "hold");
  for (const t of [1800, 1900, 2000, 2100])
    assert.equal(gate.frame(0, front(), t), "hold");
  assert.equal(gate.frame(0, front(), 2200), "ready");
  assert.equal(gate.frame(4, front(), 2250), "hold");
  assert.equal(gate.frame(4, front(), NaN), "waiting");
  assert.equal(gate.frame(4, front(), 2400), "hold");
});

test("framing hints exist in every supported coaching language and are silent on ready", () => {
  for (const lang of Object.keys(languages)) {
    for (const status of ["framing", "back", "closer"])
      assert.ok(calibrationSpeech(lang, status));
    for (const status of ["waiting", "hold", "ready"])
      assert.equal(calibrationSpeech(lang, status), undefined);
  }
});
