import test from "node:test";
import assert from "node:assert/strict";
import { handTestId, initial, languages } from "../src/domain.ts";
import { prompts } from "../src/voicePrompts.ts";
import { adjustedFinish, record, startWorkout } from "../src/workout.ts";

test("hand prompts speak the actual count before and after changing the target", () => {
  const start = startWorkout({
    title: "Hand test",
    rounds: 1,
    items: [{ id: handTestId, reps: 3 }],
  });
  const one = record(start, "camera");
  const two = record(one, "camera");
  const shorter = adjustedFinish(
    one,
    [{ id: handTestId, reps: 1 }],
    one.limits,
  );
  for (const lang of Object.keys(languages)) {
    const { question } = prompts(lang);
    for (const [reason, work, counts] of [
      ["handStart", start, [3]],
      ["handContinue", one, [1, 2]],
      ["handContinue", two, [2, 1]],
      ["handContinue", shorter, [1, 1]],
      ["handAgain", record(shorter, "camera"), [2]],
      ["handAgain", record(two, "camera"), [3]],
    ]) {
      const line = question(reason, work);
      assert.deepEqual(line.match(/\d+/g)?.map(Number), counts, line);
      assert.doesNotMatch(line, /undefined|squats/);
    }
  }
});

test("the post-rest prompt asks for readiness for the actual next exercise", () => {
  const next = { ...record(startWorkout(initial), "all"), rest: 0 };
  for (const lang of Object.keys(languages)) {
    const { question } = prompts(lang);
    const line = question("afterRest", next);
    const ready = question("ready", next);
    assert.ok(line.endsWith(ready) && line.length > ready.length, line);
    assert.doesNotMatch(line, /undefined/);
  }
});
