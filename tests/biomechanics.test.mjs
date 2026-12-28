import test from "node:test";
import assert from "node:assert/strict";
import { mechanicsFeedback, mechanicsKey } from "../src/biomechanics.ts";
import { calibratedTracker } from "../src/calibration.ts";
import { formMeter } from "../src/formMetrics.ts";
import { profiles } from "../src/movementProfiles.ts";
import { appendTrial } from "../src/repInsights.ts";
import { cycleFor } from "./profile-poses.mjs";

// Synthetic 640 × 480 landmark sequences, through the live tracker, phase
// meter, replay, and comparison paths. No video or assumed user history.
const scenarios = [
  { id: 0, key: "squat", secondary: 11 },
  { id: 1, key: "pushup", secondary: 27 },
  { id: 6, key: "curl", secondary: 23 },
  { id: 40, key: "hinge", secondary: 27 },
  { id: 48, key: "press", secondary: 24 },
];

function run(
  id,
  cycles,
  { step = 50, view = () => true, delay = () => 0 } = {},
) {
  const tracker = calibratedTracker(id),
    meter = formMeter(id);
  let t = 0,
    trials = [];
  for (const cycle of cycles) {
    for (const [i, points] of cycle.entries()) {
      t += delay(i);
      const reading = tracker(points, t, 640, 480);
      const { metrics } = meter.frame(
        points,
        reading,
        t,
        480,
        undefined,
        view(i),
      );
      if (reading.rep)
        trials = appendTrial(trials, {
          id,
          set: 1,
          number: trials.length + 1,
          metrics,
        });
      t += step;
    }
  }
  return trials;
}

function rotate(a, b, degrees) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const rad = (degrees * Math.PI) / 180;
  b.x = a.x + dx * Math.cos(rad) - dy * Math.sin(rad);
  b.y = a.y + dx * Math.sin(rad) + dy * Math.cos(rad);
}

// Introduce one controlled change, keeping the primary joint excursion.
function changed(id, side = 0) {
  const frames = cycleFor(id, { side });
  const sign = side ? -1 : 1;
  for (const [i, p] of frames.entries()) {
    if (id === 0 && i >= 44 && i <= 50)
      rotate(p[23 + side], p[11 + side], sign * 30);
    if (id === 1 && i >= 24 && i <= 42) p[23 + side].y += 32;
    if (id === 6 && i >= 22 && i <= 42)
      for (const j of [13, 15]) rotate(p[11 + side], p[j + side], sign * -18);
    // Change knee bend while keeping the ankle planted and hip angle intact.
    if (id === 40 && i >= 24 && i <= 42)
      for (const j of [23, 11]) rotate(p[25 + side], p[j + side], -sign * 24);
  }
  if (id === 48) {
    // Three-frame lag on one side. Work backward to keep source frames intact.
    for (let i = 34; i >= 18; i--)
      for (const j of [14, 16]) frames[i][j] = frames[i - 3][j];
  }
  return frames;
}

test("new checks only run on the five chosen exercise profiles", () => {
  assert.deepEqual(
    profiles.flatMap((_, id) => (mechanicsKey(id) ? [id] : [])),
    scenarios.map((s) => s.id),
  );
  assert.equal(mechanicsKey(-1), undefined);
  const [variant] = run(19, [cycleFor(19)]);
  assert.equal(variant.metrics.biomechanics, undefined);
  assert.ok(variant.metrics.observation);
});

for (const { id, key, secondary } of scenarios) {
  test(
    key +
      " needs repeat evidence before a cue and full movement to credit a change",
    () => {
      for (const side of [0, 1]) {
        const clean = cycleFor(id, { side }),
          off = changed(id, side);
        const [a, b, c, d, e] = run(id, [clean, off, off, clean, clean]);
        assert.equal(b.metrics.biomechanics.key, key);
        assert.equal(b.metrics.biomechanics.visibility, 96);
        assert.equal(mechanicsFeedback(undefined, b), undefined);
        assert.equal(mechanicsFeedback(a, b), undefined);
        const cue = mechanicsFeedback(b, c);
        assert.equal(cue?.state, "repeated");
        assert.equal(cue.key, key);
        assert.equal(cue.degrees, cue.previousDegrees);
        assert.ok(cue.degrees > a.metrics.biomechanics.degrees);
        if (key === "curl") assert.equal(cue.degrees, 18);
        if (key === "pushup") assert.equal(cue.degrees, 24);
        const result = mechanicsFeedback(c, d);
        assert.equal(result?.state, "improved");
        assert.equal(result.degrees, a.metrics.biomechanics.degrees);
        assert.equal(mechanicsFeedback(d, e), undefined);
        const shorter = {
          ...d,
          metrics: { ...d.metrics, range: d.metrics.range * 0.7 },
        };
        assert.equal(mechanicsFeedback(c, shorter), undefined);
      }
    },
  );

  test(
    key + " withholds coaching if an auxiliary joint was briefly hard to see",
    () => {
      const unclear = changed(id);
      unclear[31][secondary].visibility = 0.79;
      const [a, b, c] = run(id, [changed(id), unclear, changed(id)]);
      assert.ok(b.metrics);
      assert.equal(b.metrics.biomechanics, undefined);
      assert.equal(mechanicsFeedback(a, b), undefined);
      assert.equal(mechanicsFeedback(b, c), undefined);
    },
  );
}

test("brief spikes and slow frames cannot manufacture a sustained change", () => {
  const frames = cycleFor(1);
  frames[28][23].y += 32;
  frames[29][23].y += 32;
  const [a, b] = run(1, [frames, frames]);
  assert.equal(a.metrics.biomechanics.degrees, 0);
  assert.equal(mechanicsFeedback(a, b), undefined);
  const [stall] = run(1, [changed(1)], { delay: (i) => (i === 33 ? 125 : 0) });
  assert.equal(stall.metrics.biomechanics, undefined);
  const [lost] = run(1, [changed(1)], { view: (i) => i !== 33 });
  assert.equal(lost.metrics.biomechanics, undefined);
});

test("camera motion, collapsed landmarks, and opposite changes suppress feedback", () => {
  const zoom = changed(1);
  for (const p of zoom[32]) {
    p.x *= 0.68;
    p.y *= 0.68;
  }
  const collapsed = changed(1);
  collapsed[32][27] = collapsed[32][23];
  for (const sequence of [zoom, collapsed]) {
    const [rep] = run(1, [sequence]);
    assert.equal(rep.metrics.biomechanics, undefined);
  }
  const opposite = cycleFor(1);
  for (let i = 24; i <= 42; i++) opposite[i][23].y -= 32;
  const [a, b] = run(1, [changed(1), opposite]);
  assert.ok(b.metrics.biomechanics.degrees >= 20);
  assert.equal(mechanicsFeedback(a, b), undefined);
});

test("comparison requires an uninterrupted, matched pair of camera reps", () => {
  const [a, b] = run(1, [changed(1), changed(1)]);
  const m = b.metrics;
  for (const patch of [
    { id: 6 },
    { set: 2 },
    { number: 3 },
    { metrics: undefined },
    ...[
      { side: "right" },
      { segment: Symbol() },
      { replay: undefined },
      { visibility: 79 },
      { fullRange: m.fullRange * 0.6 },
      { biomechanics: { ...m.biomechanics, visibility: 79 } },
      { biomechanics: { ...m.biomechanics, degrees: NaN } },
    ].map((values) => ({ metrics: { ...m, ...values } })),
  ])
    assert.equal(mechanicsFeedback(a, { ...b, ...patch }), undefined);
});

function pushupOffset(px) {
  const frames = cycleFor(1);
  for (let i = 24; i <= 42; i++) frames[i][23].y += px;
  return frames;
}

test("a sustained reduction above the noise floor stays quiet until two fresh regressions", () => {
  const rows = run(1, [32, 32, 20, 20, 32, 20, 32, 32].map(pushupOffset));
  assert.deepEqual(
    rows.map((t) => t.metrics.biomechanics.degrees),
    [24, 24, 15, 15, 24, 15, 24, 24],
  );
  assert.deepEqual(
    rows.map((row, i) => mechanicsFeedback(rows[i - 1], row)?.state),
    [
      undefined,
      "repeated",
      "improved",
      undefined,
      undefined,
      undefined,
      undefined,
      "repeated",
    ],
  );
});

test("a single outlier cannot manufacture progress or silence an ongoing correction", () => {
  const rows = run(1, [32, 0, 20, 32, 20, 20].map(pushupOffset));
  assert.equal(mechanicsFeedback(rows[0], rows[1]), undefined);
  assert.equal(rows[3].confirmedAt, 15);
  assert.equal(mechanicsFeedback(rows[3], rows[4])?.state, "repeated");
  assert.equal(mechanicsFeedback(rows[4], rows[5])?.state, "repeated");
});

test("an interrupted comparison clears the quieter baseline", () => {
  const hidden = pushupOffset(20);
  hidden[28][27].visibility = 0.78;
  const rows = run(1, [
    pushupOffset(32),
    pushupOffset(32),
    pushupOffset(20),
    hidden,
    pushupOffset(20),
    pushupOffset(20),
  ]);
  assert.equal(rows[2].settledAt, 15);
  assert.equal(rows[3].settledAt, undefined);
  assert.equal(mechanicsFeedback(rows[3], rows[4]), undefined);
  assert.equal(mechanicsFeedback(rows[4], rows[5])?.state, "repeated");
});

test("an arm rotating in projection does not invalidate a stable push-up body line", () => {
  const frames = changed(1);
  for (let i = 24; i <= 42; i++) {
    const shoulder = frames[i][11],
      elbow = frames[i][13];
    // Change projected upper arm length without changing its direction.
    shoulder.x = elbow.x + (shoulder.x - elbow.x) * 0.7;
    shoulder.y = elbow.y + (shoulder.y - elbow.y) * 0.7;
  }
  // Translate the rest of the body with the shoulder, then pin the ankle.
  const baseline = changed(1);
  for (let i = 24; i <= 42; i++) {
    frames[i][23].x += (frames[i][11].x - baseline[i][11].x) * 0.6;
    frames[i][23].y += (frames[i][11].y - baseline[i][11].y) * 0.6;
  }
  const [rep] = run(1, [frames]);
  assert.ok(rep.metrics.biomechanics);
});

test("a panning or zooming camera cannot produce a body-line verdict", () => {
  for (const kind of ["pan", "zoom"]) {
    const frames = changed(1);
    for (let i = 24; i <= 42; i++) {
      for (const p of frames[i]) {
        if (kind === "pan") p.x += 50;
        else {
          p.x *= 0.77;
          p.y *= 0.77;
        }
      }
    }
    const [rep] = run(1, [frames]);
    assert.ok(rep.metrics);
    assert.equal(rep.metrics.biomechanics, undefined);
  }
});
