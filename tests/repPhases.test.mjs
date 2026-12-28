import assert from "node:assert/strict";
import test from "node:test";
import { handTestId } from "../src/domain.ts";
import { phaseMeter } from "../src/repPhases.ts";

// Angle streams with deliberately unequal phase lengths and an extra ready
// frame after the return, as when the external counter confirms a rep.
const bend = [170, 150, 122, 95, 95, 95, 105, 119, 140, 163, 170];
const raise = [10, 36, 60, 82, 82, 82, 73, 51, 40, 21, 12];
const positions = [0, 20, 40, 60, 60, 60, 49, 30, 10, 0, 0];

function trace(id, angles = bend, { y = [], times = [], rep = true } = {}) {
  const meter = phaseMeter(id);
  const frames = angles.map((angle, i) =>
    meter(angle, times[i] ?? 100 * i, rep && i === angles.length - 1, y[i]),
  );
  assert.ok(frames.slice(0, -1).every((x) => x.split === undefined));
  return { meter, frames, split: frames.at(-1).split };
}

for (const [id, move] of [
  [0, "squat"],
  [1, "push-up"],
  [5, "lateral raise"],
  [6, "curl"],
  [7, "row"],
  [8, "pulldown"],
]) {
  test(
    move + " resolves both directions and times a sustained turn once",
    () => {
      const down = id === 0 || id === 1;
      const y = positions.map((p) => 200 + (down || id === 8 ? p : -p));
      const { frames, split, meter } = trace(id, id === 5 ? raise : bend, {
        y,
      });
      assert.equal(frames[0].phase, "ready");
      assert.equal(frames[1].phase, down ? "lower" : "lift");
      assert.equal(frames[4].phase, down ? "lower" : "lift");
      assert.equal(frames[5].phase, "hold");
      assert.equal(frames[6].phase, down ? "lift" : "lower");
      assert.equal(frames[9].phase, "ready");
      assert.deepEqual(split, {
        liftMs: down ? 400 : 200,
        holdMs: 200,
        lowerMs: down ? 200 : 400,
        travelPx: 60,
      });
      assert.deepEqual(meter(anglesReady(id), 1100, true), { phase: "ready" });
    },
  );
}

function anglesReady(id) {
  return id === 5 ? 10 : 170;
}

test("durations use observed frame times and exclude initial rest and confirmation latency", () => {
  const times = [
    1000, 1150, 1192, 1301, 1425, 1572, 1602, 1619, 1690, 1790, 2000,
  ];
  const { split } = trace(6, bend, { times });
  assert.deepEqual(split, { liftMs: 151, holdMs: 271, lowerMs: 218 });
  const immediate = trace(6, bend.slice(0, -1), { times });
  assert.deepEqual(immediate.split, split);
});

test("slow continuous direction changes and a short turn have no resolved hold", () => {
  const slow = [
    170, 150, 130, 112, 102, 99, 98, 97, 98, 99, 103, 119, 133, 159,
  ];
  assert.deepEqual(trace(0, slow).split, {
    lowerMs: 600,
    holdMs: 0,
    liftMs: 600,
  });
  const short = trace(0, bend, { times: bend.map((_, i) => i * 50) });
  assert.deepEqual(short.split, { lowerMs: 100, holdMs: 0, liftMs: 300 });
  assert.ok(!short.frames.some((f) => f.phase === "hold"));
});

test("rounded measurements on a slow, smooth reversal do not invent a hold", () => {
  const angles = Array.from({ length: 211 }, (_, i) =>
    Math.round(174 - 95 * Math.sin((Math.PI * i) / 210) ** 2),
  );
  const { split, frames } = trace(6, angles, {
    times: angles.map((_, i) => (i * 1000) / 30),
  });
  assert.ok(!frames.some((f) => f.phase === "hold"));
  // A subsequent ready frame would ordinarily carry the confirmation.
  assert.equal(split, undefined);
  const end = angles.findIndex((a, i) => i > 105 && a > 154);
  const cycle = angles.slice(0, end + 2);
  const timed = trace(6, cycle, {
    times: cycle.map((_, i) => (i * 1000) / 30),
  });
  assert.equal(timed.split.holdMs, 0);
});

test("only a plateau at the turn counts as a hold, even with small sensor jitter", () => {
  const angles = [
    170, 150, 130, 130, 130, 130, 119, 105, 90, 91, 89, 90, 118, 144, 162,
  ];
  const { split, frames } = trace(0, angles);
  assert.deepEqual(split, { lowerMs: 700, holdMs: 300, liftMs: 300 });
  assert.equal(frames[5].phase, "lower");
  assert.equal(frames[11].phase, "hold");
});

test("an unconfirmed cycle cannot supply a later rep or a second split", () => {
  const { meter, split } = trace(6, bend, { rep: false });
  assert.equal(split, undefined);
  for (let now = 1100; now <= 1500; now += 100)
    assert.equal(meter(170, now, now === 1500).split, undefined);
  const next = bend.map((a, i) =>
    meter(a, 1600 + i * 100, i === bend.length - 1),
  );
  assert.deepEqual(next.at(-1).split, {
    liftMs: 200,
    holdMs: 200,
    lowerMs: 400,
  });
});

test("bad angles, non-monotone clocks and dropped frames invalidate partial cycles", () => {
  for (const invalid of [NaN, Infinity, -1, 181])
    assert.equal(trace(0, bend.with(5, invalid)).split, undefined);
  for (const dt of [NaN, -5, 0, 300, 600]) {
    const times = bend.map((_, i) =>
      i < 5 ? i * 100 : 400 + dt + (i - 5) * 100,
    );
    assert.equal(trace(0, bend, { times }).split, undefined);
  }
  const { meter } = trace(6, bend, { rep: false });
  assert.equal(meter(170, 1700, true).split, undefined);
});

test("withhold timing for sparse, interrupted, partial or unsupported motion", () => {
  for (const cycle of [
    [170, 90, 90, 90, 170],
    [170, 150, 90, 120, 165],
    [170, 150, 145, 135, 140, 150, 170],
    [170, 150, 145, 135, 62, 140, 150, 170],
    [170, 150, 130, 95, 120, 90, 120, 145, 170],
    [170, 150, 130, 95, 110, 133, 146],
    [170, 150, 130, ...Array(155).fill(90), 110, 145, 170],
    bend.slice(1),
  ])
    assert.equal(trace(0, cycle).split, undefined);
  for (const id of [2, 3, 4, handTestId, handTestId + 1, -1]) {
    const { frames } = trace(id);
    assert.ok(frames.every((f) => f.phase === "ready" && !f.split));
  }
});

test("robust travel ignores an isolated pixel spike and drops unstable projections only", () => {
  assert.equal(
    trace(0, bend, { y: positions.with(4, 700) }).split.travelPx,
    60,
  );
  for (const y of [
    [],
    positions.with(2, NaN),
    positions.with(9, 100),
    positions.map((n) => -n),
    positions.map((n) => n / 10),
    [0, 1, 55, 20, 80, 20, 80, 10, 50, 0, 0],
  ]) {
    const { split } = trace(0, bend, { y });
    assert.deepEqual(split, { liftMs: 400, holdMs: 200, lowerMs: 200 });
  }
});
