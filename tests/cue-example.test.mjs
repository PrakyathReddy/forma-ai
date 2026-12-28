import assert from "node:assert/strict";
import test from "node:test";
import { cueExample } from "../src/repExample.ts";
import { comparable } from "../src/repView.ts";
import { evidenceFor, reliableClock } from "../src/replayAlignment.ts";
import { trainerComparison } from "../src/trainer.ts";

test("the synthetic push-up preview earns a measured cue, its replay and a comparable follow-up", () => {
  const trials = cueExample();
  assert.equal(trials.length, 3);
  for (const [i, trial] of trials.entries()) {
    assert.equal(trial.id, 1);
    assert.equal(trial.number, i + 1);
    assert.equal(trial.set, 1);
    assert.ok(reliableClock(trial.metrics));
    assert.equal(trial.metrics.cm, undefined);
    if (i) assert.ok(comparable(trials[i - 1], trial));
  }
  const [first, cue, next] = trials;
  assert.equal(first.confirmedAt, undefined);
  const correction = trainerComparison(first, cue).mechanics;
  assert.equal(correction.state, "repeated");
  assert.equal(correction.key, "pushup");
  assert.equal(correction.previousDegrees, correction.degrees);
  assert.equal(cue.confirmedAt, correction.degrees);
  const proof = evidenceFor(cue.id, cue.metrics);
  assert.ok(cue.metrics.replay.frames.includes(proof.frame));
  assert.ok(proof.startMs <= proof.frame.ms && proof.frame.ms <= proof.endMs);
  assert.equal(proof.degrees, cue.confirmedAt);
  const result = trainerComparison(cue, next).mechanics;
  assert.equal(result.state, "improved");
  assert.equal(result.previousDegrees, cue.confirmedAt);
  assert.equal(result.degrees, 0);
  assert.equal(next.reference.first, 1);
});
