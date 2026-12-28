import assert from "node:assert/strict";
import test from "node:test";
import { poseOverlay } from "../src/poseOverlay.ts";

const reading = {
  status: "ready",
  joint: 23,
  angleDeg: 86,
  rep: false,
  progress: 1,
};
function limb(x = 180, first = 23) {
  const p = [];
  p[first] = { x, y: 95, visibility: 1 };
  p[first + 2] = { x, y: 180, visibility: 1 };
  p[first + 4] = { x: x + 75, y: 180, visibility: 1 };
  return p;
}
function canvas(width = 360, height = 360) {
  const ops = [];
  const ctx = { canvas: { width, height } };
  for (const name of [
    "save",
    "restore",
    "beginPath",
    "roundRect",
    "translate",
    "scale",
    "moveTo",
    "lineTo",
    "arc",
    "fill",
    "fillText",
  ]) {
    ctx[name] = (...args) => {
      assert.ok(args.every((n) => typeof n !== "number" || Number.isFinite(n)));
      ops.push([name, ...args]);
    };
  }
  ctx.stroke = () => ops.push(["stroke", ctx.strokeStyle]);
  return {
    ctx,
    ops,
    all: (name) => ops.filter(([op]) => op === name).map(([, ...args]) => args),
  };
}

test("the arc and unmirrored label use the exact measured limb and supplied degrees", () => {
  for (const [id, first] of [
    [0, 24],
    [1, 11],
    [6, 12],
    [7, 11],
    [8, 12],
  ]) {
    for (const [width, height, flip] of [
      [360, 360, true],
      [1280, 720, false],
    ]) {
      const { ctx, ops, all } = canvas(width, height);
      const p = limb(15, first);
      const initial = structuredClone(p);
      poseOverlay()(ctx, p, id, { ...reading, joint: first }, 0, flip);
      assert.deepEqual(p, initial);
      assert.deepEqual(all("scale"), flip ? [[-1, 1]] : []);
      assert.equal(all("fillText")[0][0], "86°");
      const [x, y, r, from, to] = all("arc").at(-1);
      assert.deepEqual([x, y], [15, 180]);
      assert.ok(
        r > 0 && Math.abs(Math.abs(to - from) - (86 * Math.PI) / 180) < 1e-6,
      );
      const [[cx, cy]] = all("translate"),
        [[, , w, h]] = all("roundRect");
      assert.ok(
        cx - w / 2 >= 0 &&
          cx + w / 2 <= width &&
          cy - h / 2 >= 0 &&
          cy + h / 2 <= height,
      );
      assert.deepEqual(ops.at(0), ["save"]);
      assert.deepEqual(ops.at(-1), ["restore"]);
    }
  }
});

test("a degree tag moves away from the face and hides when both sides are occupied", () => {
  const draw = poseOverlay();
  const { ctx, all } = canvas();
  const p = limb();
  p[0] = { x: 113, y: 180, visibility: 1 };
  draw(ctx, p, 0, reading, 0, false);
  assert.ok(all("translate")[0][0] > 180);
  p[8] = { x: 247, y: 180, visibility: 1 };
  draw(ctx, p, 0, reading, 55, false);
  assert.equal(all("fillText").length, 1);
});

test("invalid and stale measurements cannot produce angle labels", () => {
  const draw = poseOverlay();
  const { ctx, all } = canvas();
  let t = 0;
  for (const partial of [
    { angleDeg: NaN },
    { joint: 11 },
    { angleDeg: -1 },
    { angleDeg: 182 },
    { status: "start" },
    { status: "empty" },
  ])
    draw(ctx, limb(), 0, { ...reading, ...partial }, (t += 55), true);
  for (const bad of [
    { x: NaN },
    { x: 420 },
    { visibility: 0.65 },
    { visibility: 0 },
  ]) {
    const p = limb();
    Object.assign(p[27], bad);
    draw(ctx, p, 0, reading, (t += 55), true);
  }
  for (const id of [2, 3, 4, 5])
    draw(ctx, limb(), id, reading, (t += 55), true);
  assert.equal(all("fillText").length, 0);
});

test("motion fades locally and clears across loss, large jumps, gaps and reduced motion", (t) => {
  const original = globalThis.matchMedia;
  const preference = { matches: false };
  globalThis.matchMedia = () => preference;
  t.after(() => {
    if (original) globalThis.matchMedia = original;
    else delete globalThis.matchMedia;
  });
  const draw = poseOverlay();
  const trace = (time, p) => {
    const { ctx, all } = canvas();
    draw(ctx, p, 0, reading, time, true);
    return all("stroke").some(([color]) =>
      color.startsWith("rgba(211,250,88,0."),
    );
  };
  assert.equal(trace(0, limb()), false);
  assert.equal(trace(60, limb(190)), true);
  assert.equal(trace(120, []), false);
  assert.equal(trace(180, limb()), false);
  assert.equal(trace(240, limb(60)), false);
  assert.equal(trace(900, limb(65)), false);
  preference.matches = true;
  assert.equal(trace(960, limb(70)), false);
});

test("lateral raises use the selected shoulder and never label a hidden elbow", () => {
  const draw = poseOverlay();
  const p = [];
  for (const [i, x, y] of [
    [11, 180, 120],
    [13, 260, 120],
    [15, 320, 120],
    [23, 180, 220],
  ])
    p[i] = { x, y, visibility: 1 };
  const { ctx, all } = canvas();
  const pose = { ...reading, joint: 11, angleDeg: 90 };
  draw(ctx, p, 5, pose, 1, false);
  assert.deepEqual(all("arc").at(-1).slice(0, 2), [180, 120]);
  p[13].visibility = 0.6;
  draw(ctx, p, 5, pose, 60, false);
  assert.equal(all("fillText").length, 1);
});
test("a wrist trail follows the hand on a row and clears when the rep is logged", () => {
  const draw = poseOverlay();
  const p = limb(110, 11);
  const pose = { ...reading, joint: 11 };
  const run = (t, rep = false) => {
    const { ctx, ops } = canvas();
    draw(ctx, p, 7, { ...pose, rep }, t, false);
    return ops.findIndex(
      ([name, color]) =>
        name === "stroke" && color.startsWith("rgba(211,250,88,0."),
    );
  };
  assert.equal(run(0), -1);
  p[15].x += 20;
  assert.ok(run(60) > 0);
  assert.equal(run(120, true), -1);
  assert.equal(run(180), -1);
});
