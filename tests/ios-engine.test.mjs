import assert from "node:assert/strict";
import test from "node:test";
import * as engine from "../ios/engine/index.ts";
import { calibratedTracker } from "../src/calibration.ts";
import { languages } from "../src/domain.ts";
import { evidencePrompts } from "../src/evidenceVoice.ts";
import {
  cueExample,
  cueExampleFrame,
  exampleFrames,
} from "../src/repExample.ts";
import { trainerCopy } from "../src/trainerCopy.ts";
import { cycleFor } from "./profile-poses.mjs";

const ids = [0, 1, 6, 40, 48];

// Translate the existing fixed-length synthetic cycles into a portrait
// capture. Angles should stay identical regardless of pixel aspect ratio.
function portrait(points) {
  return points.map(({ x, y, visibility }) => ({
    x: (x + 40) / 720,
    y: (y + 400) / 1280,
    visibility,
  }));
}

function run(points, width = 720, height = 1280) {
  return points.map((p, i) => engine.frame(p, i * 50, width, height));
}

const results = (frames) => frames.flatMap((f) => (f.rep ? [f.rep] : []));

test("iPhone calibration, angles and timings on both sides of all five profiles", () => {
  for (const id of ids) {
    for (const side of [0, 1]) {
      const points = cycleFor(id, { side });
      engine.reset(id, "en-IN");
      const frames = run(points.map(portrait));
      assert.equal(frames.findIndex((f) => f.ready) * 50, 200);
      // Browser preview still requires its existing longer setup hold.
      const web = calibratedTracker(id, false);
      assert.equal(
        points.findIndex(
          (p, i) => web(p, i * 50, 640, 480).status === "ready",
        ) * 50,
        450,
      );
      assert.deepEqual(
        [...new Set(frames.map((f) => f.phase).filter(Boolean))].sort(),
        ["hold", "lift", "lower", "ready"],
      );
      assert.equal(frames.at(-1).count, 1);
      assert.ok(frames.every((f) => !("points" in f)));
      const [rep] = results(frames);
      assert.ok(rep.score >= 90 && rep.score <= 100);
      assert.ok(rep.lift >= 0.5 && rep.lower >= 0.5 && rep.hold > 0);

      engine.reset(id, "en-IN");
      const landscape = run(
        points.map((row) =>
          row.map(({ x, y, visibility }) => ({
            x: x / 640,
            y: y / 480,
            visibility,
          })),
        ),
        640,
        480,
      );
      // A translated half-degree can round either way after conversion.
      for (const [i, { angle }] of frames.entries()) {
        const other = landscape[i].angle;
        assert.ok(angle === other || Math.abs(angle - other) <= 1);
      }
      assert.deepEqual(results(frames), results(landscape));
    }
  }
});

test("every iPhone guide depicts a countable cycle of the selected movement", () => {
  for (const id of ids) {
    engine.reset(id, "en-IN");
    const poses = Array.from({ length: 93 }, (_, i) =>
      engine.pose(id, Math.max(0, Math.min(1, (i - 14) / 68))),
    );
    for (const points of poses) {
      assert.equal(points.length, 33);
      assert.ok(
        points.every(({ x, y }) => x >= 0 && x <= 1 && y >= 0 && y <= 1),
      );
    }
    assert.equal(run(poses, 460, 320).at(-1).count, 1);
  }
  assert.throws(() => engine.reset(5, "en-IN"), RangeError);
  assert.deepEqual(engine.pose(5, 0), []);
});

test("the iPhone illustration uses the web measurements and exact retained moments", () => {
  engine.reset(1, "te-IN");
  const web = cueExample();
  const frames = Array.from({ length: exampleFrames }, (_, i) =>
    engine.demo(i),
  );
  assert.equal(frames.length, 279);
  const reps = results(frames);
  assert.equal(reps.length, 3);
  assert.equal(reps[0].cue, undefined);
  assert.equal(reps[0].evidence, undefined);
  assert.deepEqual(
    reps.map((r) => r.change),
    [undefined, "repeated", "improved"],
  );
  for (const [i, rep] of reps.entries()) {
    const m = web[i].metrics;
    assert.equal(rep.number, i + 1);
    assert.equal(rep.score, m.score);
    assert.equal(rep.lift, m.liftMs / 1000);
    assert.equal(rep.lower, m.lowerMs / 1000);
    if (i === 0) continue;
    assert.match(rep.cue, /[\u0c00-\u0c7f]/u);
    assert.match(rep.why, /[\u0c00-\u0c7f]/u);
    assert.equal(rep.before, web[i - 1].metrics.biomechanics.degrees);
    assert.equal(rep.after, m.biomechanics.degrees);
    assert.equal(rep.evidence.length, 33);
    const moment = m.replay.frames.find((f) =>
      [11, 13, 15, 23, 25, 27].every(
        (j) =>
          f.points[j].x / 460 === rep.evidence[j].x &&
          f.points[j].y / 320 === rep.evidence[j].y,
      ),
    );
    assert.ok(moment);
    if (i === 1) {
      const { startMs, endMs } = m.biomechanics.window;
      assert.ok(startMs <= moment.ms && moment.ms <= endMs);
    }
  }
  // The demo must never count as a user's first three reps.
  assert.equal(engine.frame([], 12000, 720, 1280).count, 0);
  assert.throws(() => engine.demo(279), RangeError);
});

test("pause, loss or invalid landmarks discard the partial rep but keep completed work", () => {
  const points = cycleFor(6).map(portrait);
  for (const interrupt of [
    "pause",
    "empty",
    "out of frame",
    "not finite",
    "stale",
    "resolution",
  ]) {
    engine.reset(6, "en-IN");
    const frames = [...points, ...points, ...points].map((row, i) => {
      let t = i * 50,
        width = 720;
      if (i === points.length + 30) {
        if (interrupt === "pause") engine.pause();
        if (interrupt === "empty") row = [];
        if (interrupt === "stale") t -= 50;
        if (interrupt === "resolution") width = 900;
        if (["out of frame", "not finite"].includes(interrupt)) {
          row = row.slice();
          row[13] = { ...row[13], x: interrupt === "not finite" ? NaN : 1.1 };
        }
      }
      return engine.frame(row, t, width, 1280);
    });
    assert.equal(frames[points.length + 30].ready, false, interrupt);
    assert.equal(frames[2 * points.length - 1].count, 1, interrupt);
    assert.deepEqual(
      results(frames).map((r) => r.number),
      [1, 2],
      interrupt,
    );
  }
});

test("a loss of view separates the cue and its follow-up, even when both reps count", () => {
  for (const pause of [true, false]) {
    engine.reset(1, "en-IN");
    const frames = Array.from({ length: exampleFrames }, (_, i) => {
      let points = cueExampleFrame(i).map(({ x, y, visibility }) => ({
        x: x / 460,
        y: y / 320,
        visibility,
      }));
      if (i === 185) {
        if (pause) engine.pause();
        else points = [];
      }
      return engine.frame(points, i * 40, 460, 320);
    });
    const reps = results(frames);
    assert.equal(reps.length, 3);
    assert.equal(reps[1].change, "repeated");
    assert.equal(reps[2].change, undefined);
    assert.equal(reps[2].evidence, undefined);
  }
});

test("a count with low landmark confidence has no score or improvement claim", () => {
  engine.reset(6, "en-IN");
  const cycle = cycleFor(6).map(portrait);
  cycle[30][13].visibility = 0.73;
  const [rep] = results(run(cycle));
  assert.equal(rep.number, 1);
  assert.equal(rep.score, undefined);
  assert.equal(rep.change, undefined);
  assert.equal(rep.evidence, undefined);
  assert.ok(rep.cue);
});

test("local iPhone commands honor stop priority and shared language copy", () => {
  for (const lang of Object.keys(languages)) {
    engine.reset(1, lang);
    const copy = trainerCopy(lang),
      evidence = evidencePrompts(lang);
    assert.equal(engine.command(copy.formQuestion), "form");
    assert.equal(engine.command(copy.countQuestion), "count");
    assert.equal(engine.command(evidence.why), "why");
    assert.equal(engine.command(evidence.progress), "progress");
    assert.equal(engine.prompt("remaining", 3), copy.remaining(3));
    assert.equal(engine.prompt("unseen"), copy.unseen);
    assert.equal(engine.prompt("resume"), copy.resume);
    assert.ok(engine.prompt("begin"));
    assert.ok(engine.prompt("complete", 3).includes("3"));
    assert.ok(engine.frame([], 0, 720, 1280).spokenHint);
  }
  assert.equal(engine.command("మొదలుపెట్టు"), "resume");
  assert.equal(engine.command("నొప్పిగా ఉంది"), "stop");
  assert.equal(engine.command("How was that? Stop please."), "stop");
  assert.equal(engine.command("Do not start"), "uncertain");
  assert.equal(engine.command("stop listening"), "mute");
  assert.equal(engine.command("show me that rep"), "replay");
  assert.equal(engine.command("change the workout"), "unknown");
});

function checkIn(interruption = "none", start = 186) {
  const pose = (i) =>
    cueExampleFrame(i).map(({ x, y, visibility }) => ({
      x: x / 460,
      y: y / 320,
      visibility,
    }));
  let t = 0;
  engine.reset(1, "en-IN");
  const frames = Array.from({ length: exampleFrames }, (_, i) => {
    if (i === start) {
      engine.beginQuestion();
      const n =
        interruption === "timeout"
          ? 1501
          : interruption === "unobserved"
            ? 0
            : 50;
      for (let j = 0; j < n; j++) {
        const points = pose(i);
        if (j === 12) {
          if (interruption === "pause") engine.pause();
          if (interruption === "gap") t += 210; // exactly 250 ms between frames
          if (interruption === "drift") points[27].x += 0.1;
          if (interruption === "confidence") points[23].visibility = 0.79;
        }
        // Gesturing can hide the wrist. Keep checking the torso and foot.
        points[15].visibility = 0;
        engine.duringQuestion(points, t, 460, 320);
        t += 40;
      }
    }
    const points = pose(i);
    if (
      (interruption === "before" && i === start - 1) ||
      (interruption === "after" && i === start + 4)
    )
      points[27].visibility = 0.75;
    const frame = engine.frame(points, t, 460, 320);
    t += 40;
    return frame;
  });
  return { frames, reps: results(frames) };
}

test("a continuously visible question preserves a confirmed cue through a fresh neutral", () => {
  const { frames, reps } = checkIn();
  assert.equal(frames[185].count, 2);
  assert.equal(frames[186].ready, false);
  assert.equal(frames[198].ready, true);
  assert.deepEqual(
    reps.map((r) => r.change),
    [undefined, "repeated", "improved"],
  );
  assert.equal(reps[2].before, 24);
  assert.equal(reps[2].after, 0);
  assert.equal(reps[2].evidence.length, 33);
});

test("the question transfer fails closed on a broken view, missing timing, pause or unconfirmed cue", () => {
  for (const failure of [
    "before",
    "confidence",
    "drift",
    "after",
    "gap",
    "timeout",
    "pause",
    "unobserved",
  ]) {
    const { reps } = checkIn(failure);
    assert.equal(reps.length, 3, failure);
    assert.equal(reps[1].change, "repeated", failure);
    assert.equal(reps[2].change, undefined, failure);
    assert.equal(reps[2].evidence, undefined, failure);
  }
  const { reps } = checkIn("none", 93);
  assert.equal(reps.length, 3);
  assert.ok(reps.every((r) => r.change === undefined));
});

test("a voice question cannot finish a partial rep or count movement in the reply window", () => {
  engine.reset(6, "en-IN");
  const points = cycleFor(6).map(portrait);
  let t = 0;
  for (const p of points.slice(0, 35)) engine.frame(p, (t += 50), 720, 1280);
  engine.beginQuestion();
  for (const p of points) engine.duringQuestion(p, (t += 50), 720, 1280);
  const resumed = [...points.slice(35), ...points].map((p) =>
    engine.frame(p, (t += 50), 720, 1280),
  );
  assert.equal(resumed[0].count, 0);
  assert.equal(resumed[36].count, 0);
  assert.deepEqual(
    results(resumed).map((r) => r.number),
    [1],
  );
});

test("custom test sets measure every rep from one through thirty on all five movements", () => {
  for (const id of ids) {
    engine.reset(id, "en-IN");
    let observed = 0;
    for (let i = 0; i < 93 * 30; i++) {
      const reading = engine.simulation(i);
      assert.equal(reading.points.length, 33);
      assert.equal(reading.ready, i >= 5);
      if (reading.rep) {
        const rep = reading.rep;
        observed++;
        assert.equal(rep.number, observed);
        assert.ok(rep.score >= 0 && rep.score <= 100);
        assert.ok(rep.lift > 0 && rep.hold >= 0 && rep.lower > 0);
        if (id !== 1 || observed > 3) {
          assert.equal(rep.change, undefined);
          assert.equal(rep.cue, undefined);
        }
      }
      assert.equal(reading.count, observed);
      if (i % 93 === 92) assert.equal(observed, (i + 1) / 93);
    }
  }
});

test("the custom push-up set retains the original three-rep cue demo", () => {
  engine.reset(1, "te-IN");
  const original = Array.from({ length: exampleFrames }, (_, i) =>
    engine.demo(i),
  );
  for (const [i, reading] of original.entries())
    assert.deepEqual(engine.simulation(i), reading);
  for (let i = 0; i < 93; i++)
    assert.deepEqual(
      engine.simulation(exampleFrames + i).points,
      original[exampleFrames - 93 + i].points,
    );
});

test("simulation boundaries cannot leak a count into another set or camera", () => {
  for (const i of [-1, 0.5, 93 * 30, NaN, Infinity, "0", undefined])
    assert.throws(() => engine.simulation(i), RangeError);
  for (const id of ids) {
    engine.reset(id, "en-IN");
    // Starting at the last frame alone is insufficient to log a rep.
    assert.equal(engine.simulation(92).count, 0);
    const runSet = () =>
      Array.from({ length: 93 }, (_, i) => engine.simulation(i));
    const first = runSet();
    assert.equal(first.at(-1).count, 1);
    assert.deepEqual(runSet(), first);
    const live = first.map(({ points }, i) =>
      engine.frame(points, 4000 + i * 40, 460, 320),
    );
    assert.equal(live[0].count, 0);
    assert.equal(live.at(-1).count, 1);
    assert.deepEqual(results(live), results(first));
    assert.equal(engine.simulation(0).count, 0);
  }
});

function showcase(holdTicks, gap = false) {
  engine.reset(1, "en-IN");
  let tick = 0;
  return Array.from({ length: exampleFrames }, (_, i) => {
    if (i === 186) {
      engine.beginQuestion();
      for (let j = 0; j < holdTicks; j++) {
        if (gap && j === 50) tick += 6;
        engine.showcaseHold(tick++);
      }
    }
    return engine.showcaseFrame(i, tick++);
  });
}

test("the showcase keeps the cue across a stable conversation and measures the next rep", () => {
  const reference = checkIn().reps;
  for (const seconds of [15, 20, 25]) {
    const frames = showcase(seconds * 25);
    assert.equal(frames[185].count, 2);
    assert.equal(frames[186].ready, false);
    assert.equal(frames[198].ready, true);
    assert.ok(frames.every((f) => f.points.length === 33));
    const reps = results(frames);
    assert.deepEqual(reps, reference);
    assert.equal(engine.command("అలా ఎందుకు చెప్పావు?"), "why");
    assert.match(reps[1].why, /shoulder, hip and ankle/);
    assert.equal(reps[1].change, "repeated");
    assert.deepEqual([reps[1].before, reps[1].after], [24, 24]);
    assert.equal(engine.command("ఈసారి better గా ఉందా?"), "progress");
    assert.equal(reps[2].change, "improved");
    assert.deepEqual([reps[2].before, reps[2].after], [24, 0]);
    assert.equal(engine.frame([], 0, 720, 1280).count, 0);
  }
});

test("a missing or interrupted hold cannot generate a showcase comparison", () => {
  for (const frames of [showcase(0), showcase(500, true), showcase(1501)]) {
    const reps = results(frames);
    assert.equal(reps.length, 3);
    assert.equal(reps[2].change, undefined);
    assert.equal(reps[2].evidence, undefined);
  }
  assert.equal(engine.showcaseFrame(0, 0).count, 0);
  for (const invalid of [-1, 1.1, NaN, Infinity, "0"]) {
    assert.throws(() => engine.showcaseFrame(1, invalid), RangeError);
    assert.throws(() => engine.showcaseHold(invalid), RangeError);
  }
  engine.reset(6, "en-IN");
  assert.throws(() => engine.showcaseFrame(0, 0), RangeError);
  assert.throws(() => engine.showcaseHold(0), RangeError);
});

test("the showcase uses the spoken time limit and banks completed reps after explicit approval", () => {
  const offer = { target: 3, banked: 2, remaining: 1, accepted: false };
  assert.deepEqual(engine.showcaseFinish(8, 2, 20, 0, ""), offer);
  for (const reply of ["సరే.", "Yes."]) {
    assert.deepEqual(engine.showcaseFinish(8, 2, 20, 16000, reply), {
      ...offer,
      accepted: true,
    });
    assert.equal(engine.showcaseFinish(8, 2, 20, 16001, reply), null);
  }
  // Different budgets must change the offer. An expired proposal must
  // never be silently shrunk to a size the athlete didn't approve.
  assert.deepEqual(engine.showcaseFinish(8, 2, 25, 0, ""), {
    ...offer,
    remaining: 2,
    target: 4,
  });
  assert.equal(engine.showcaseFinish(8, 2, 25, 18000, "Yes."), null);
  for (const reply of [
    "Yes?",
    "no",
    "yes, stop",
    "సరే కానీ ఆపు",
    "resume",
    " ",
    null,
  ]) {
    assert.equal(engine.showcaseFinish(8, 2, 20, 5000, reply), null);
  }
  for (const args of [
    [8, 8, 20, 0],
    [31, 2, 20, 0],
    [8, -1, 20, 0],
    [8, 2, 18, 0],
    [8, 2, 20, -1],
    [8, 2, 20, NaN],
  ]) {
    assert.equal(engine.showcaseFinish(...args, "Yes."), null);
  }
});
