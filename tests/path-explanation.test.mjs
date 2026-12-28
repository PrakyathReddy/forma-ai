import assert from "node:assert/strict";
import test from "node:test";
import { curlId, languages, pulldownId, rowId } from "../src/domain.ts";
import { priority } from "../src/formMetrics.ts";
import { liftCue } from "../src/liftCues.ts";
import { pathExplanation } from "../src/pathExplanation.ts";

const baseline = {
  start: 160,
  turn: 70,
  finish: 160,
  path: 180,
  lowerMs: 900,
  liftMs: 900,
};
const examples = [
  [curlId, { drift: 18 }, "elbow", /upper arm.*torso/],
  [rowId, { drift: 18 }, "torso", /torso angle/],
  [1, { finish: 140, path: 160 }, "return", /angle.*finish.*start/],
  [1, { path: 200 }, "smooth", /direction/],
  [1, { lowerMs: 400 }, "lower", /Lowering.*less time.*lifting/],
  [pulldownId, { lowerMs: 400 }, "slowReturn", /return.*less time.*pull/],
];

test("each measured path correction names the actual observation", () => {
  for (const [id, delta, key, observation] of examples) {
    const selected = priority(id, { ...baseline, ...delta });
    assert.equal(selected, key);
    assert.match(pathExplanation("en-IN", selected), observation);
  }
});

test("all languages offer a distinct, brief explanation with no figures or thresholds", () => {
  for (const lang of Object.keys(languages)) {
    const seen = new Set();
    for (const [, , key] of examples) {
      const line = pathExplanation(lang, key);
      assert.match(line, /^[^.!?।°%\p{N}]{8,100}[.।]$/u, lang);
      assert.notEqual(line, liftCue(lang, key));
      if (lang !== "en-IN")
        assert.notEqual(line, pathExplanation("en-IN", key));
      seen.add(line);
    }
    assert.equal(seen.size, examples.length);
  }
});
