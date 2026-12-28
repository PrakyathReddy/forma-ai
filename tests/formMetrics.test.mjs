import { test } from "node:test";
import assert from "node:assert/strict";
import { calibratedTracker } from "../src/calibration.ts";
import { studyPose } from "../src/kinematics.ts";
import { languages, moves } from "../src/domain.ts";
import { liftCue } from "../src/liftCues.ts";
import {
  controlMetrics,
  priority,
  lastFocus,
  formMeter,
  measuresForm,
} from "../src/formMetrics.ts";

const point = (x, y, visibility = 0.95) => ({ x, y, visibility });
const samples = (angles, lean = []) =>
  angles.map((degrees, i) => ({ degrees, lean: lean[i] }));
const arc = [160, 120, 80, 120, 160];
test("score is explained by angular path, endpoint mismatch and measured drift", () => {
  const clean = controlMetrics(1, samples(arc));
  assert.deepEqual(clean, {
    start: 160,
    turn: 80,
    finish: 160,
    range: 80,
    path: 160,
    drift: undefined,
    score: 100,
  });
  assert.equal(
    controlMetrics(1, samples([160, 120, 121, 120, 80, 120, 160])).score,
    100,
  );
  const short = controlMetrics(1, samples([...arc.slice(0, -1), 140]));
  assert.equal(short.score, 86);
  assert.equal(priority(1, short), "return");
  const extra = controlMetrics(1, samples([160, 120, 130, 80, 120, 160]));
  assert.equal(extra.path, 180);
  assert.equal(priority(1, extra), "smooth");
  const swing = controlMetrics(6, samples(arc, [-10, -10, 0, 10, 10]));
  assert.equal(swing.score, 89);
  assert.equal(priority(6, swing), "elbow");
  assert.equal(priority(7, swing), "torso");
  assert.equal(controlMetrics(8, samples(arc, [0, 0, 31, 0, 0])).score, 100);
});
test("rejects missing or impossible samples and unsupported workouts", () => {
  for (const x of [
    [],
    [170, 70, 170],
    [170, 170, 170, 170, 170],
    [170, 140, NaN, 140, 170],
    [175, 110, -2, 130, 170],
  ])
    assert.equal(controlMetrics(0, samples(x)), undefined);
  assert.equal(controlMetrics(6, samples(arc)), undefined);
  assert.equal(
    controlMetrics(6, samples(arc, [0, 0, 0, 0, Infinity])),
    undefined,
  );
  for (const id of [2, 3, 4, moves.length, -1]) {
    assert.equal(measuresForm(id), false);
    assert.equal(controlMetrics(id, samples(arc)), undefined);
  }
});
test("coaching selects one priority, updates after recovery and distinguishes the pulldown return", () => {
  const r = {
    ...controlMetrics(0, samples(arc)),
    liftMs: 1100,
    lowerMs: 450,
    holdMs: 0,
  };
  assert.equal(priority(6, r), "lower");
  assert.equal(priority(8, r), "slowReturn");
  assert.equal(priority(6, { ...r, drift: 19 }), "elbow");
  for (const lang in languages)
    assert.ok(liftCue(lang, "slowReturn").length > 5);
  const trial = { number: 1, set: 1, id: 6, metrics: { ...r, focus: "lower" } };
  const good = {
    ...trial,
    number: 2,
    metrics: { ...r, focus: "repeat", lowerMs: 900 },
  };
  assert.equal(lastFocus([]), undefined);
  assert.equal(lastFocus([trial, good]).key, "repeat");
  assert.equal(
    lastFocus([trial, good, { ...good, number: 3, metrics: undefined }]).key,
    "view",
  );
});

function guide(id, fraction) {
  const pose = studyPose(id, fraction);
  const points = Array.from({ length: 33 }, () => point(0, 0, 0));
  for (const side of [0, 1]) {
    const chain = [...pose.arms[1 - side], ...pose.legs[1 - side]];
    for (const [i, [x, y]] of chain.entries())
      points[11 + side + [0, 2, 4, 12, 14, 16][i]] = point(x, y);
  }
  return points;
}
for (const id of [0, 1, 5, 6, 7, 8]) {
  test(
    moves[id].name +
      " guide passes through the calibrated counter, timer and score",
    () => {
      const track = calibratedTracker(id),
        meter = formMeter(id);
      const detected = [];
      for (let i = -15; i <= 135; i++) {
        const pts = guide(id, Math.min(1, Math.max(0, i / 120)));
        const t = 33 * (i + 15);
        const reading = track(pts, t, 460, 320);
        const result = meter.frame(pts, reading, t, 320);
        if (!reading.rep) assert.equal(result.metrics, undefined);
        else detected.push([reading, result.metrics]);
      }
      assert.equal(detected.length, 1);
      const [[reading, r]] = detected;
      assert.ok(r && r.score > 0 && r.score <= 100);
      assert.equal(r.cm, undefined);
      assert.ok(r.liftMs > 150 && r.lowerMs > 150);
      if (reading.sample)
        assert.equal(
          r.liftMs + r.holdMs + r.lowerMs,
          reading.sample.durationMs,
        );
    },
  );
}

test("threshold rounding never prematurely starts or ends a curl", () => {
  const track = calibratedTracker(6),
    meter = formMeter(6);
  const angles = [
    ...Array(9).fill(154.4),
    148,
    136,
    122,
    112,
    107.7,
    107.7,
    107.7,
    112,
    124,
    138,
    149,
    ...Array(5).fill(154.4),
  ];
  const hits = [];
  for (const [i, deg] of angles.entries()) {
    const theta = (deg * Math.PI) / 180;
    const pts = guide(6, 0);
    for (const j of [12, 14, 16, 24]) pts[j].visibility = 0;
    pts[11] = point(220, 80);
    pts[13] = point(220, 140);
    pts[23] = point(220, 198);
    pts[15] = point(220 + 60 * Math.sin(theta), 140 - 60 * Math.cos(theta));
    const reading = track(pts, 67 * i, 460, 320);
    const result = meter.frame(pts, reading, 67 * i, 320);
    if (reading.rep) hits.push(result.metrics);
  }
  assert.equal(hits.length, 1);
  assert.equal(hits[0].turn, 108);
  assert.equal(hits[0].finish, 154);
});
test("raises choose a visible shoulder, elbow and hip together", () => {
  const pts = guide(5, 0.5);
  pts[11].visibility = 0.99;
  pts[13].visibility = 0.6;
  const meter = formMeter(5);
  assert.ok(meter.frame(pts, { status: "ready", rep: false }, 0, 320).plot);
  pts[13].visibility = 0.99;
  pts[14].visibility = 0.1;
  assert.equal(
    meter.frame(pts, { status: "ready", rep: false }, 65, 320).plot,
    undefined,
  );
});

test("straightening early during a pulldown does not end the timer", () => {
  const meter = formMeter(8);
  const angles = [
    170, 150, 129, 101, 90, 90, 90, 97, 117, 132, 156, 157, 158, 159, 160, 162,
    170, 170,
  ];
  const readings = angles.map((measuredDeg, i) =>
    meter.frame(
      guide(8, 0.4),
      {
        status: "ready",
        joint: 11,
        measuredDeg,
        counterReady: i === 0 || i >= 16,
        rep: i === 17,
      },
      i * 75,
      320,
    ),
  );
  assert.equal(readings[14].plot.phase, "lower");
  const m = readings[17].metrics;
  assert.equal(m.liftMs + m.lowerMs + m.holdMs, 15 * 75);
});

test("a hidden hip, gap, loss of landmarks or switched side prevents a score", () => {
  for (const issue of ["none", "hip", "time", "landmarks", "side", "view"]) {
    let t = 0;
    const meter = formMeter(6);
    const list = [165, 147, 125, 110, 95, 95, 95, 110, 125, 147, 165, 165].map(
      (measuredDeg, i) => {
        const p = guide(6, 0.5);
        t += 100;
        const reading = {
          measuredDeg,
          joint: 11,
          rep: i === 11,
          status: "ready",
        };
        if (i === 5) {
          if (issue === "hip") p[23].visibility = 0;
          if (issue === "time") t += 200;
          if (issue === "landmarks") p.pop();
          if (issue === "side") reading.joint = 12;
          if (issue === "view") reading.status = "empty";
        }
        return meter.frame(p, reading, t, 320);
      },
    );
    assert.equal(!!list.at(-1).metrics, issue === "none", issue);
  }
});
