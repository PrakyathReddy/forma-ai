import { test } from "node:test";
import assert from "node:assert/strict";
import { moves, pulldownId } from "../src/domain.ts";
import { readFileSync } from "node:fs";
import {
  compareReps,
  scoreReplay,
  validateClips,
  summarizeClips,
  returnTiming,
} from "./score-movement.mjs";

const fixture = (file) =>
  JSON.parse(readFileSync(new URL("./fixtures/" + file, import.meta.url), "utf8"));

test("beta replays use eight original recordings, independently of the 43-clip totals", () => {
  const replay = fixture("variants.json");
  const ids = new Set(replay.clips.map(c => c.id));
  const labels = fixture("movement.json").filter(c => ids.has(c.id));
  const {total, controls} = scoreReplay(labels, replay);
  assert.equal(controls.clips, 4);
  assert.equal(total.clips, 8);
  assert.equal(total.expected, 17);
  assert.equal(total.matched, 15);
  assert.equal(total.missed, 2);
  assert.equal(total.extra, 0);
  for (const c of replay.clips) {
    const id = moves.findIndex(m => m.slug === c.profile);
    assert.ok(id > pulldownId);
    assert.equal(moves[id].family, c.move);
    assert.equal(c.formScored, c.times.length);
  }
});

test("published replays match the documented counts and exact recordings", () => {
  const labels = fixture("movement.json");
  const observations = fixture("observations.json");
  const { total, positive, controls } = scoreReplay(labels, observations);
  assert.equal(total.clips, 43);
  assert.equal(positive.clips, 39);
  assert.equal(controls.clips, 4);
  assert.equal(controls.extra, 0);
  assert.equal(total.expected, 150);
  assert.equal(total.counted, 118);
  assert.equal(total.matched, 117);
  assert.equal(total.missed, 33);
  assert.equal(total.extra, 1);
  assert.equal(positive.exactCounts, 23);
  assert.equal(positive.exactEvents, 22);
  const current = scoreReplay(labels, fixture("calibrated.json"));
  assert.equal(current.total.clips, 43);
  assert.equal(current.total.matched, 117);
  assert.equal(current.total.missed, 33);
  assert.equal(current.total.extra, 0);
  assert.equal(current.total.unavailable, 788);
  assert.equal(current.controls.extra, 0);
  assert.deepEqual(current.timing.all, {
    firstExpected: 39, firstMatched: 24, neverReady: 2, matched: 117,
    medianErrorMs: 70, p90ErrorMs: 200,
  });
  assert.equal(current.timing.squat.firstMatched, 6);
  assert.equal(current.timing.pushup.firstMatched, 8);
  assert.equal(current.timing.knee.medianErrorMs, null);
  for (const clip of current.clips) {
    const original = observations.clips.find((item) => item.id === clip.id);
    const extras = compareReps(clip.returns, original.times).extra;
    assert.deepEqual(clip.times, original.times.filter((t) => !extras.includes(t)), clip.id);
  }
  const { clips } = observations;
  const check = (clips) => scoreReplay(labels, { ...observations, clips });
  assert.throws(() => check(clips.slice(1)));
  assert.throws(() => check([clips[1], ...clips.slice(1)]), /Missing observation/);
  assert.throws(
    () => check([{ ...clips[0], sha256: "changed" }, ...clips.slice(1)]),
    /video changed/,
  );
});

test("first-rep recall and timing exclude empty controls, extras and missing returns", () => {
  function example(returns, times) {
    return {returns, times, ...compareReps(returns,times)};
  }
  assert.deepEqual(returnTiming([
    example([], [0.4]),
    example([1, 3], [0.1, 3.2]),
    example([2], [1.9]),
  ]), {
    firstExpected: 2, firstMatched: 1, neverReady: 0, matched: 2,
    medianErrorMs: 150, p90ErrorMs: 200,
  });
});

test("a duplicate cannot compensate for a miss, even with the same total", () => {
  const returns = [1, 3, 6],
    times = [1.2, 1.5, 6.6];
  const result = compareReps(returns, times);
  assert.deepEqual(result, { matched: 2, missed: [3], extra: [1.5] });
  const sum = summarizeClips([
    { returns, times, ...result, frames: 99, missing: 3 },
  ]);
  assert.equal(sum.exactCounts, 1);
  assert.equal(sum.exactEvents, 0);
});
test("controls, dropped tracking, ties and adjacent rep windows", () => {
  assert.deepEqual(compareReps([], [1]).extra, [1]);
  assert.deepEqual(compareReps([2, 3], []).missed, [2, 3]);
  assert.equal(compareReps([1, 1.7], [1.5, 2.1]).matched, 2);
  assert.equal(compareReps([1], [1.601]).matched, 0);
  assert.throws(() => compareReps([2, 1], [1]));
});
test("benchmark validation rejects reused sources and invalid annotation windows", () => {
  const clip = {
    id: "a",
    move: "squat",
    file: "a.mp4",
    source: "https://example.org/a",
    start: 4,
    end: 9,
    returns: [1, 3],
  };
  validateClips([clip]);
  assert.throws(() =>
    validateClips([clip, { ...clip, id: "b", file: "b.mp4" }]),
  );
  for (const c of [
    { returns: [6] },
    { returns: [0, 0] },
    { file: "../bad.mp4" },
    { move: "invalid" },
  ])
    assert.throws(() => validateClips([{ ...clip, ...c }]));
});

test("first-rep and additional recording results are reproducible with the original labels", () => {
  const labels = fixture("movement.json");
  const updated = scoreReplay(labels, fixture("first-rep.json"));
  assert.equal(updated.total.matched, 126);
  assert.equal(updated.timing.all.firstMatched, 31);
  assert.equal(updated.total.extra, 0);
  const more = fixture("holdout.json");
  assert.equal(new Set([...labels, ...more].map((c) => c.sha256)).size, 52);
  for (const [file, matches, first, extra] of [
    ["holdout-before", 11, 3, 1],
    ["holdout-after", 14, 4, 1],
    ["holdout-retest", 14, 4, 0],
  ]) {
    const report = scoreReplay(more, fixture(file + ".json"));
    assert.equal(report.total.matched, matches);
    assert.equal(report.timing.all.firstMatched, first);
    assert.equal(report.total.extra, extra);
    assert.equal(report.controls.extra, 0);
  }
});
