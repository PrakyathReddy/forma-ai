import test from "node:test";
import assert from "node:assert/strict";
import { calibratedTracker } from "../src/calibration.ts";
import { languages, moves } from "../src/domain.ts";
import { framingSpeech } from "../src/framingCopy.ts";
import { poseFor, cycleFor } from "./profile-poses.mjs";

const id = (slug) => moves.findIndex((m) => m.slug === slug);
const squat = id("bodyweight-squat");
const pushup = id("push-up");
const curl = id("dumbbell-curl");
const hinge = id("barbell-romanian-deadlift");
const press = id("barbell-overhead-press");
const translate = (p, dx, dy) =>
  p.map((v) => ({
    ...v,
    x: v.x + dx,
    y: v.y + dy,
  }));
function camera(move, counting = false) {
  const tracker = calibratedTracker(move, counting);
  let now = -50;
  return (p) => tracker(p, (now += 50), 640, 480).status;
}

test("an isolated lost joint gets a specific cue without borrowing the far limb", () => {
  for (const [move, joint, expected] of [
    [squat, 23, "hip"],
    [squat, 25, "knee"],
    [squat, 27, "ankle"],
    [pushup, 11, "shoulder"],
    [pushup, 13, "elbow"],
    [pushup, 15, "wrist"],
    [curl, 15, "wrist"],
    [hinge, 11, "shoulder"],
    [hinge, 27, "ankle"],
    [press, 14, "elbow"],
    [press, 15, "wrist"],
    [press, 24, "hip"],
  ]) {
    const p = poseFor(move, 0);
    const read = camera(move);
    for (const failure of [{ visibility: 0.69 }, { y: -1 }, { x: NaN }]) {
      assert.equal(read(p.with(joint, { ...p[joint], ...failure })), expected);
    }
    for (let k = 0; k < 9; k++) assert.equal(read(p), "steady");
    assert.equal(read(p), "ready");
  }
  const q = poseFor(squat, 0);
  q[28] = { ...q[27] };
  q[27].visibility = 0;
  assert.equal(camera(squat)(q), "ankle");
  q[25].visibility = 0;
  assert.equal(camera(squat)(q), "legs");
});

test("guide uses the visible vertical edge, respects opposing edges and reserves reach before launch", () => {
  const p = poseFor(squat, 0);
  assert.equal(camera(squat)(translate(p, 0, 52)), "tiltDown");
  assert.equal(camera(curl)(translate(poseFor(curl, 0), 0, -100)), "tiltUp");
  const close = p.map((q) => ({ ...q, y: (q.y - 224) * 2.32 + 10 }));
  assert.equal(camera(squat)(close), "back");
  for (const move of [squat, pushup, curl, hinge]) {
    for (const side of [0, 1]) {
      const pose = poseFor(move, 0, { side });
      const pivot = (move === squat ? 23 : move === hinge ? 11 : 13) + side;
      const nearEdge = translate(pose, (side ? 45 : 595) - pose[pivot].x, 0);
      const read = camera(move);
      assert.equal(read(nearEdge), "center", moves[move].name);
      for (let i = 0; i < 10; i++) read(pose);
      assert.equal(read(pose), "ready");
    }
  }
  // The average length would fit, but one wrist would leave the image.
  const front = poseFor(press, 0);
  front[16].y -= 49;
  assert.equal(camera(press)(front), "back");
  assert.match(framingSpeech("en-IN", press, "back"), /overhead/);
});

test("a fixed primary joint alone cannot unlock hands-free setup", () => {
  for (const [move, joint] of [
    [squat, 27],
    [pushup, 15],
    [curl, 15],
    [hinge, 27],
    [press, 16],
  ]) {
    const p = poseFor(move, 0);
    const read = camera(move);
    const jitter = p.with(joint, { ...p[joint], x: p[joint].x + 28 });
    for (let i = 0; i < 25; i++)
      assert.notEqual(read(i % 2 ? p : jitter), "ready", moves[move].name);
    for (let i = 0; i < 9; i++) assert.notEqual(read(p), "ready");
    assert.equal(read(p), "ready");
  }
});

test("a short projected torso while standing keeps the squat lock, a sustained turn does not", () => {
  const read = camera(squat, true);
  function oblique(factor, width) {
    const p = poseFor(squat, 0);
    for (const k of ["x", "y"])
      p[11][k] = p[23][k] + (p[11][k] - p[23][k]) * factor;
    p[12] = { ...p[11], x: p[11].x - 61 * width };
    p[24] = { ...p[23], x: p[23].x - 38 * width };
    return p;
  }
  const clear = oblique(1, 1),
    shorter = oblique(0.75, 1),
    rotated = oblique(1, 1.8);
  for (let i = 0; i < 10; i++) read(clear);
  for (let i = 0; i < 13; i++) assert.equal(read(shorter), "ready");
  for (let i = 0; i < 12; i++) read(rotated);
  assert.equal(read(rotated), "side");
  assert.equal(
    camera(squat)(shorter),
    "side",
    "never assume a view without a reference",
  );
});

test("position guidance is brief and localized in all supported languages", () => {
  const issues = [
    "tiltUp",
    "tiltDown",
    "shoulder",
    "elbow",
    "wrist",
    "hip",
    "knee",
    "ankle",
    "back",
  ];
  for (const lang of Object.keys(languages)) {
    const lines = issues.map((cue) => framingSpeech(lang, press, cue));
    assert.equal(new Set(lines).size, issues.length);
    for (const line of lines) {
      assert.ok(line.trim() && line.length <= 100, line);
      if (lang !== "en-IN") assert.doesNotMatch(line, /[a-z]/i);
    }
  }
});

test("a projected landmark outside the image invalidates a live rep, even at high confidence", () => {
  for (const [move, joint] of [
    [squat, 27],
    [pushup, 15],
    [curl, 15],
    [hinge, 27],
    [press, 16],
  ]) {
    const tracker = calibratedTracker(move);
    const cycle = cycleFor(move);
    const cut = cycle.map((p, i) =>
      i === 34 ? p.with(joint, { ...p[joint], y: 485, visibility: 1 }) : p,
    );
    const frames = [...cut, ...cycle].map((p, i) =>
      tracker(p, 50 * i, 640, 480),
    );
    assert.notEqual(frames[34].status, "ready", moves[move].name);
    assert.equal(
      frames.slice(0, cycle.length).filter((r) => r.rep).length,
      0,
      moves[move].name,
    );
    assert.equal(
      frames.slice(cycle.length).filter((r) => r.rep).length,
      1,
      moves[move].name,
    );
  }
});
