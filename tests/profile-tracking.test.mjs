import assert from "node:assert/strict";
import test from "node:test";
import { calibratedTracker } from "../src/calibration.ts";
import { moves, pulldownId } from "../src/domain.ts";
import { formMeter } from "../src/formMetrics.ts";
import { createScaleGuard } from "../src/heightCheck.ts";
import { familyOf, scored } from "../src/movementProfiles.ts";
import { phase } from "../src/tracker.ts";
import { cycleFor, poseFor } from "./profile-poses.mjs";

const strength = moves.flatMap((_, i) => (scored(i) ? [i] : []));
const beta = strength.filter((i) => i > pulldownId);
const exemplar = (family) => beta.find((i) => familyOf(i) === family);
const representatives = [...new Set(beta.map(familyOf))].map(exemplar);
const repeat = (p, n = 12) => Array(n).fill(p);

function run(id, poses, { dt = 50, glitchAt, skip = 0, counting = true } = {}) {
  const tracker = calibratedTracker(id, counting);
  const meter = formMeter(id);
  const frames = [];
  for (const [i, p] of poses.entries()) {
    const time = i * dt + (i >= glitchAt ? skip : 0);
    const r = tracker(p, time, 640, 480);
    const { metrics } = meter.frame(p, r, time, 480);
    if (metrics) assert.equal(r.rep, true, "never score an uncounted rep");
    frames.push({ ...r, metrics });
  }
  return frames;
}
const reps = (frames) => frames.filter((frame) => frame.rep);
const none = (id, poses, why, opts = {}) =>
  assert.equal(
    reps(run(id, poses, opts)).length,
    0,
    moves[id].name + " " + why,
  );

test("all 50 strength profiles arm in the indicated view, count, and resolve complete cycles", () => {
  // Excursion is known from the independent fixture's link rotations.
  const expected = {
    squat: 88,
    pushup: 92,
    raise: 80,
    curl: 113,
    row: 101,
    pulldown: 111,
    hinge: 76,
    press: 91,
  };
  assert.equal(strength.length, 50);
  assert.equal(representatives.length, 8);
  for (const id of strength) {
    const name = moves[id].name;
    assert.equal(phase(id, poseFor(id, 0)), "ready", name);
    assert.equal(phase(id, poseFor(id, 1)), "effort", name);
    const setup = run(id, cycleFor(id), { counting: false });
    assert.equal(setup[11].status, "ready", name);
    assert.equal(reps(setup).length, 0, name);
    for (const side of [0, 1]) {
      const cycle = cycleFor(id, { side });
      const hits = reps(run(id, [...cycle, ...cycle]));
      assert.equal(hits.length, 2, name);
      for (const hit of hits) {
        const m = hit.metrics;
        assert.ok(m, name);
        assert.equal(
          hit.sample?.rangeDeg,
          expected[familyOf(id)],
          name + " full excursion",
        );
        assert.ok(m.range > 35 && m.range < 140, name);
        assert.ok(m.liftMs > 100 && m.lowerMs > 100 && m.holdMs > 0, name);
        assert.ok(m.score >= 0 && m.score <= 100, name);
        if (moves[id].view === "Side")
          assert.equal(m.side, side === 0 ? "left" : "right", name);
      }
    }
  }
});

test("partial, interrupted or switched cycles cannot award a strength rep", () => {
  for (const id of strength) {
    const cycle = cycleFor(id);
    none(id, cycleFor(id, { depth: 0.25 }), "incomplete");
    none(id, cycle.slice(32), "mid-rep start");
    none(id, cycle.slice(0, 41), "no return");
    none(id, cycle.with(33, []), "occlusion");
    none(id, cycle, "clock gap", { glitchAt: 34, skip: 600 });
    none(id, cycle, "duplicate timestamp", { glitchAt: 34, skip: -50 });
    if (moves[id].view === "Side")
      none(
        id,
        [...cycle.slice(0, 34), ...cycleFor(id, { side: 1 }).slice(34)],
        "side swap",
      );
    assert.equal(
      reps(run(id, [...cycle.with(33, []), ...cycle])).length,
      1,
      "recover " + moves[id].name,
    );
  }
});

test("every new profile rejects the seven mismatched family projections", () => {
  for (const id of beta) {
    for (const other of representatives) {
      if (familyOf(id) !== familyOf(other))
        none(id, cycleFor(other), "wrong family " + familyOf(other));
    }
  }
});

test("new profiles require transit, visible anchors, and fresh frames throughout each rep", () => {
  const anchors = {
    squat: [11, 23, 25, 27],
    pushup: [11, 13, 15, 23, 27],
    hinge: [11, 23, 25, 27],
    curl: [11, 13, 15, 23],
    row: [11, 13, 15, 23, 25],
    pulldown: [11, 13, 15, 23, 25],
    press: [11, 12, 13, 14, 15, 16, 23, 24],
    raise: [11, 12, 13, 14, 15, 16, 23, 24],
  };
  for (const id of representatives) {
    const cycle = cycleFor(id);
    const start = repeat(cycle[0]),
      turn = repeat(cycle[32]);
    none(id, [...start, ...turn, ...start], "endpoint jumps");
    none(
      id,
      [...start, ...turn, ...cycle.slice(33)],
      "missing outbound transit",
    );
    none(id, [...cycle.slice(0, 34), ...start], "missing return transit");
    none(id, cycle, "lost turn", { glitchAt: 34, skip: 220 });
    for (const i of anchors[familyOf(id)]) {
      for (const patch of [
        { visibility: 0.69 },
        { visibility: 1.3 },
        { y: NaN },
        { x: 688 },
      ]) {
        const p = cycle[33];
        none(
          id,
          cycle.with(33, p.with(i, { ...p[i], ...patch })),
          "lost required point " + i,
        );
      }
    }
  }
});

test("new profiles resolve variable sample rates, distance and a small tracking tremor", () => {
  for (const id of representatives) {
    for (const fps of [10, 15, 30, 60]) {
      const cycle = cycleFor(id);
      const stream = Array.from({ length: Math.ceil(3.6 * fps) }, (_, i) => {
        const p = cycle[Math.floor((i * 20) / fps)];
        return p.map(({ x, y, visibility }, j) => ({
          x: 320 + 0.75 * (x - 320) + 0.5 * Math.sin(6 * i + j),
          y: 240 + 0.75 * (y - 240) + 0.5 * Math.cos(3 * i + j),
          visibility,
        }));
      });
      const hits = reps(run(id, stream, { dt: 1000 / fps }));
      const name = moves[id].name + " at " + fps + " fps";
      assert.equal(hits.length, 1, name);
      assert.ok(hits[0].metrics, name);
    }
  }
});

test("height scale is same-side specific and requires both arms on front profiles", () => {
  for (const id of representatives) {
    const pose = poseFor(id, 0);
    const guard = createScaleGuard(id);
    guard.capture(pose, 480);
    const tracker = calibratedTracker(id);
    let status;
    for (let t = 0; t <= 550; t += 50)
      status = guard.check(pose, tracker(pose, t, 640, 480), 480, t);
    assert.equal(status, "ok", moves[id].name);
    const other =
      moves[id].view === "Front"
        ? pose.with(14, { ...pose[14], visibility: 0 })
        : poseFor(id, 0, { side: 1 });
    assert.equal(
      guard.check(other, tracker(pose, 600, 640, 480), 480, 600),
      "uncertain",
    );
  }
});

test("front presses and raises need bilateral movement and enough space for the reach", () => {
  for (const id of [exemplar("press"), exemplar("raise")]) {
    const start = poseFor(id, 0);
    const cycle = cycleFor(id);
    none(
      id,
      cycle.map((p) => p.with(14, start[14]).with(16, start[16])),
      "stationary second arm",
    );
    none(
      id,
      cycle.map((p, i) => {
        const arm = i >= 26 && i <= 42 ? cycle[32] : start;
        return p.with(14, arm[14]).with(16, arm[16]);
      }),
      "second arm jumps between endpoints",
    );
    const pose = start.map((p) => ({ ...p, y: p.y - 70 }));
    const last = run(id, repeat(pose), { counting: false }).at(-1);
    assert.equal(last.status, familyOf(id) === "press" ? "back" : "ready");
  }
});
