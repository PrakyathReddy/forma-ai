import assert from "node:assert/strict";
import test from "node:test";
import { calibratedTracker } from "../src/calibration.ts";
import { phaseMeter } from "../src/repPhases.ts";
import { replayBuffer, sameView } from "../src/repReplay.ts";
import { studyPose } from "../src/kinematics.ts";
import { angle } from "../src/tracker.ts";

const point = (x, y) => ({ x, y, visibility: 0.95 });
// Match the synthetic 640 x 480 camera used by liftCamera.mjs.
function curl(degrees, joint = 11) {
  const points = Array.from({ length: 33 }, () => ({
    x: 0,
    y: 0,
    visibility: 0,
  }));
  for (const [i, y] of [
    [0, 0.15],
    [joint, 0.25],
    [joint + 2, 0.42],
    [joint + 12, 0.5],
    [joint + 14, 0.7],
    [joint + 16, 0.88],
    [joint + 18, 0.916],
  ])
    points[i] = point(320, y * 480);
  const theta = (degrees * Math.PI) / 180;
  points[joint + 4] = point(
    320 + 76.8 * Math.sin(theta),
    201.6 - 76.8 * Math.cos(theta),
  );
  return points;
}
function recordedCurl(lower) {
  const camera = calibratedTracker(6),
    meter = phaseMeter(6),
    buffer = replayBuffer(6);
  for (let elapsed = -640; elapsed < 1840 + lower + 490; elapsed += 64) {
    const v = Math.max(
      0,
      Math.min(1, elapsed / 1280, (1840 + lower - elapsed) / lower),
    );
    const points = curl(111 + 59 * Math.cos(Math.PI * v));
    const now = elapsed + 1000;
    const r = camera(points, now, 640, 480);
    if (r.status !== "ready") continue;
    const { split } = meter(
      r.measuredDeg,
      now,
      r.rep,
      undefined,
      r.counterReady,
    );
    const clip = buffer.frame(
      points,
      r.joint,
      r.angleDeg,
      r.counterReady,
      now,
      r.rep,
    );
    if (!r.rep) {
      assert.equal(clip, undefined);
      continue;
    }
    assert.equal(clip.frames[0].ms, 0);
    assert.equal(
      clip.frames.at(-1).ms,
      split.liftMs + split.holdMs + split.lowerMs,
    );
    assert.equal(clip.frames.at(-1).ms, r.sample.durationMs);
    assert.ok(clip.frames[0].degrees <= 154);
    assert.ok(clip.frames.at(-1).degrees > 154);
    return clip;
  }
  assert.fail("The synthetic curl should have a confirmed return");
}

test("quick and slow curl replays match measured phase boundaries before debounce", () => {
  const fast = recordedCurl(560),
    slow = recordedCurl(1920);
  assert.ok(sameView(fast, slow, 6));
  assert.ok(slow.frames.length > fast.frames.length);
});

test("only reliable visible body points are copied, excluding even visible face and foot data", () => {
  const { frame } = replayBuffer(6);
  const input = curl(170);
  input[11].z = -4;
  input[12] = { ...point(13, 15), visibility: 0.69 };
  input[14] = point(NaN, 14);
  input[16] = { ...point(30, 30), visibility: 1.2 };
  input[24] = point(12, -1);
  input[26] = { x: 50, y: 80 };
  frame(input, 11, 170, true, 10, false);
  frame(input, 11, 145, false, 100, false);
  input[11].x = 380;
  for (const [ms, d] of [
    [200, 110],
    [300, 79],
    [400, 96],
    [500, 139],
  ])
    frame(curl(d), 11, d, false, ms, false);
  const clip = frame(curl(161), 11, 161, true, 600, true);
  const first = clip.frames[0];
  assert.deepEqual(
    Object.keys(first.points).map(Number),
    [11, 13, 15, 23, 25, 27],
  );
  assert.deepEqual(first.points[11], { x: 320, y: 120 });
  assert.deepEqual(Object.keys(first).sort(), ["degrees", "ms", "points"]);
  assert.equal(clip.frames.at(-1).ms, 500);
  assert.equal(frame(input, 11, 170, true, 700, true), undefined);
});

test("a confirmed rep never picks up frames across interruptions or a change of limb", () => {
  for (const fault of [
    "reset",
    "lost",
    "switch",
    "stale",
    "gap",
    "bad angle",
    "late confirmation",
    "partial",
  ]) {
    const { frame, reset } = replayBuffer(6);
    if (fault !== "partial") frame(curl(170), 11, 170, true, 0, false);
    for (let i = 1; i <= 4; i++) {
      const angle = 162 - i * 22;
      frame(curl(angle), 11, angle, false, i * 75, false);
    }
    if (fault === "reset") reset();
    if (fault === "lost") frame([], 11, 81, false, 333, false);
    if (fault === "switch") frame(curl(81, 12), 12, 81, false, 333, false);
    if (fault === "stale") frame(curl(81), 11, 81, false, 300, false);
    if (fault === "bad angle") frame(curl(81), 11, NaN, false, 333, false);
    const t = fault === "gap" ? 800 : 375;
    frame(curl(98), 11, 98, false, t, false);
    frame(curl(126), 11, 126, false, t + 75, false);
    frame(curl(158), 11, 158, true, t + 150, false);
    if (fault === "late confirmation")
      for (let i = 1; i <= 6; i++)
        frame(curl(168), 11, 168, true, t + 150 + i * 75, false);
    assert.equal(
      frame(
        curl(172),
        11,
        172,
        true,
        t + (fault === "late confirmation" ? 675 : 225),
        true,
      ),
      undefined,
      fault,
    );
  }
});

test("a high frame rate or prolonged hold cannot expand memory or lose the endpoint", () => {
  for (const duration of [251, 560, 14999, 15000, 15001]) {
    const { frame } = replayBuffer(6);
    frame(curl(165), 11, 165, true, 0, false);
    const p = curl(95);
    for (let ms = 0; ms < duration; ms += 5)
      frame(p, 11, 95, false, 100 + ms, false);
    const clip = frame(curl(166), 11, 166, true, 100 + duration, true);
    if (duration > 15000) {
      assert.equal(clip, undefined);
      continue;
    }
    const { frames } = clip;
    assert.ok(frames.length <= 360);
    assert.equal(frames[0].ms, 0);
    assert.equal(frames.at(-1).ms, duration);
    for (let i = 1; i < frames.length; i++)
      assert.ok(frames[i].ms - frames[i - 1].ms >= 41);
  }
});

function adjust(clip, fn) {
  const next = structuredClone(clip);
  for (const frame of next.frames)
    for (const p of Object.values(frame.points)) fn(p);
  return next;
}

test("comparison accepts a modest translation and rejects incompatible views", () => {
  const a = recordedCurl(1920);
  const moved = adjust(a, (p) => {
    p.x += 12;
    p.y -= 8;
  });
  assert.ok(sameView(a, moved, 6));
  const hidden = structuredClone(a);
  delete hidden.frames[0].points[13];
  for (const bad of [
    { ...a, joint: 12 },
    { ...a, frames: [] },
    hidden,
    adjust(a, (p) => {
      p.y += 110;
    }),
    adjust(a, (p) => {
      p.x = 640 - p.x;
    }),
    adjust(a, (p) => {
      p.x = 320 + (p.x - 320) * 1.4;
      p.y = 120 + (p.y - 120) * 1.4;
    }),
    adjust(a, (p) => {
      const x = p.x;
      p.x = 320 + p.y - 120;
      p.y = 120 - (x - 320);
    }),
    adjust(a, (p) => {
      p.y = 120 + (p.y - 120) * 0.01;
    }),
  ]) {
    assert.equal(sameView(a, bad, 6), false);
    assert.equal(sameView(bad, a, 6), false);
  }
  assert.equal(sameView(a, a, 2), false);
});

test("squats and equipment lifts compare their own near-side references", () => {
  for (const id of [0, 1, 5, 6, 7, 8]) {
    const camera = calibratedTracker(id),
      buffer = replayBuffer(id);
    let result;
    for (let i = -5; i < 70; i++) {
      const { arms, legs } = studyPose(id, Math.max(0, Math.min(i / 60, 1)));
      const pts = Array.from({ length: 33 }, () => ({
        x: 0,
        y: 0,
        visibility: 0,
      }));
      for (const s of id === 5 ? [0, 1] : [1])
        for (const [k, [x, y]] of [...arms[s], ...legs[s]].entries())
          pts[11 + (1 - s) + [0, 2, 4, 12, 14, 16][k]] = point(x, y);
      const now = (i + 6) * 65;
      const r = camera(pts, now, 460, 320);
      if (r.status !== "ready") continue;
      const degrees =
        id === 5 ? Math.round(angle(pts[23], pts[11], pts[13])) : r.angleDeg;
      const clip = buffer.frame(
        pts,
        r.joint ?? 11,
        degrees,
        r.counterReady,
        now,
        r.rep,
      );
      if (clip) result = clip;
    }
    assert.ok(result, "Expected guide to yield a replay for movement " + id);
    assert.ok(
      sameView(result, result, id),
      "Expected same view for movement " + id,
    );
  }
});
