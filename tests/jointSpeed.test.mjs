import test from "node:test";
import assert from "node:assert/strict";
import { jointSpeed } from "../src/jointSpeed.ts";
import { formMeter } from "../src/formMetrics.ts";

test("known angular ramps at 15, 24, 30 and 60 fps, with irregular timestamps", () => {
  for (const fps of [15, 24, 30, 60])
    for (const rate of [-180, -90, 0, 45, 120, 240]) {
      const meter = jointSpeed();
      let n = 0;
      for (let i = 0; i <= fps / 2; i++) {
        const t = (i * 1000) / fps + Math.sin(i) * 3;
        const value = meter.read(
          100 * (rate <= 0) + 20 * (rate > 0) + (rate * t) / 1000,
          t,
        );
        if (value !== undefined) {
          assert.equal(value, Math.abs(rate));
          n++;
        }
      }
      assert.ok(n >= 4);
    }
});
test("one bad joint location suppresses the current speed and does not corrupt the next fit", () => {
  const m = jointSpeed();
  for (let i = 0; i < 6; i++) m.read(90 + 4 * i, 40 * i);
  assert.equal(m.read(60, 240), undefined);
  assert.equal(m.read(118, 280), 100);
  for (const t of [420, 420, 300, NaN]) assert.equal(m.read(120, t), undefined);
});
function arm(angle, length = 80, visibility = 0.97) {
  const p = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
  p[11] = { x: 140, y: 50, visibility };
  p[13] = { x: 140, y: 130, visibility };
  p[15] = {
    x: 140 + length * Math.sin((angle * Math.PI) / 180),
    y: 130 - length * Math.cos((angle * Math.PI) / 180),
    visibility,
  };
  p[23] = { x: 140, y: 230, visibility };
  return p;
}
const angles = [170, 150, 129, 101, 90, 90, 90, 97, 117, 132, 150, 170, 170];
function rep(meter, offset, ratio) {
  return angles.map((measuredDeg, i) =>
    meter.frame(
      arm(measuredDeg, i === 5 ? 80 * ratio : 80),
      {
        status: "ready",
        counterReady: i === 0 || i >= 11,
        joint: 11,
        rep: i === 12,
        measuredDeg,
      },
      offset + i * 75,
      320,
    ),
  );
}
for (const id of [6, 7, 8])
  test(
    "pulling profile " +
      id +
      " rejects a high-confidence projection collapse and recovers on a clean rep",
    () => {
      const m = formMeter(id);
      assert.ok(rep(m, 0, 1).at(-1).metrics);
      const bad = rep(m, 975, 0.35);
      assert.ok(bad[5].projectionLost);
      assert.equal(bad[5].plot, undefined);
      assert.ok(bad[9].projectionLost);
      assert.equal(bad.at(-1).metrics, undefined);
      assert.ok(rep(m, 1950, 1).at(-1).metrics);
    },
  );
test("same-side reliable samples are needed after lost visibility or a viewpoint change", () => {
  const m = formMeter(6);
  function read(i, v = 0.97, comparable = true) {
    const measuredDeg = 160 - i * 4;
    return m.frame(
      arm(measuredDeg, 80, v),
      { status: "ready", joint: 11, rep: false, measuredDeg },
      40 * i,
      320,
      undefined,
      comparable,
    ).plot?.speed;
  }
  for (let i = 0; i < 5; i++) read(i);
  assert.equal(read(5), 100);
  assert.equal(read(6, 0.72), undefined);
  assert.equal(read(7), undefined);
  assert.equal(read(8, 0.97, false), undefined);
  assert.equal(read(9), undefined);
});
