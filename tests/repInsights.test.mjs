import assert from "node:assert/strict";
import { test } from "node:test";
import { repExample } from "../src/repExample.ts";
import {
  appendTrial,
  compareReps,
  duration,
  firstPhase,
} from "../src/repInsights.ts";
import { changeCue } from "../src/changeCopy.ts";
import { languages, moves } from "../src/domain.ts";

for (const id of [0, 1, 5, 6, 7, 8])
  test(
    moves[id].name + " illustration uses two complete, comparable paths",
    () => {
      const pair = repExample(id);
      assert.equal(pair.length, 2);
      const cmp = compareReps(...pair);
      assert.ok(cmp && cmp.before !== cmp.after);
      for (const { metrics: r } of pair) {
        assert.equal(r.replay.frames.at(-1).ms, duration(r));
        assert.ok(firstPhase(id, r) > 0);
        assert.equal(r.cm, undefined);
      }
    },
  );
test("only acknowledge a change for a comparable next rep that addresses the cue", () => {
  const [a, b] = repExample(6);
  assert.equal(compareReps(a, b).resolved, "lower");
  for (const changed of [
    { focus: "elbow" },
    { lowerMs: a.metrics.lowerMs + 110 },
    { range: a.metrics.range * 0.75 },
  ]) {
    assert.equal(
      compareReps(a, { ...b, metrics: { ...b.metrics, ...changed } })?.resolved,
      undefined,
    );
  }
  for (const changed of [
    { id: 7 },
    { number: 4 },
    { set: 2 },
    { metrics: undefined },
    { metrics: { ...b.metrics, segment: Symbol() } },
    { metrics: { ...b.metrics, segment: undefined } },
    { metrics: { ...b.metrics, replay: undefined } },
  ]) {
    assert.equal(compareReps(a, { ...b, ...changed }), undefined);
  }
  assert.equal(compareReps(undefined, b), undefined);
  assert.equal(compareReps(a, undefined), undefined);
});
test("positive observations have measured evidence and one localized sentence", () => {
  const [a, b] = repExample(6);
  for (const key of [
    "lower",
    "slowReturn",
    "elbow",
    "torso",
    "return",
    "smooth",
  ]) {
    const prior = {
      ...a,
      metrics: {
        ...a.metrics,
        focus: key,
        drift: 22,
        finish: a.metrics.start - 18,
        path: a.metrics.path + 35,
      },
    };
    const now = { ...b, metrics: { ...b.metrics, drift: 2 } };
    const cmp = compareReps(prior, now);
    assert.equal(cmp.resolved, key);
    for (const lang of Object.keys(languages)) {
      const cue = changeCue(lang, key);
      assert.ok(cue.length > 5 && cue.length <= 120);
      if (lang !== "en-IN") assert.notEqual(cue, changeCue("en-IN", key));
    }
  }
});
test("sparse counts do not displace replay capacity or bridge interrupted runs", () => {
  const [a, b] = repExample(6);
  let rows = [];
  for (let i = 0; i < 90; i++)
    rows = appendTrial(rows, {
      ...(i % 3 ? b : a),
      metrics: i % 3 ? b.metrics : undefined,
      number: i + 1,
    });
  assert.equal(rows.length, 90);
  assert.equal(rows.filter((t) => t.metrics).length, 60);
  assert.equal(rows.filter((t) => t.metrics?.replay).length, 8);
  assert.equal(rows[1].metrics.replay, undefined);
  assert.equal(rows[1].metrics.segment, undefined);
  assert.equal(rows[1].metrics.score, b.metrics.score);
  assert.ok(b.metrics.replay);
  assert.equal(compareReps(rows[86], rows[88]), undefined);
});
