import assert from "node:assert/strict";
import test from "node:test";
import { runCheckIn } from "../src/checkIn.ts";
import { initial, languages } from "../src/domain.ts";
import { summarizeMotion } from "../src/motion.ts";
import { prompts } from "../src/voicePrompts.ts";
import { startWorkout } from "../src/workout.ts";

test("one clear recovery cancels the cue and two fresh deviations rearm it", () => {
  const normal = { rangeDeg: 100, durationMs: 1000 };
  for (const [cue, changed] of [
    ["range", { ...normal, rangeDeg: 70 }],
    ["pace", { ...normal, durationMs: 1600 }],
  ]) {
    const samples = [normal, normal, normal];
    const observed = [changed, changed, normal, changed, changed].map((rep) => {
      samples.push(rep);
      return summarizeMotion(samples).cue;
    });
    assert.deepEqual(observed, [null, cue, null, null, cue]);
  }
});

test("only a matching, completed movement question can hand off to the mic", async (t) => {
  globalThis.document = { hidden: false };
  t.after(() => {
    delete globalThis.document;
  });
  const work = startWorkout(initial);
  async function firstPhase(lang, reason, spokenQuestion) {
    const job = new AbortController();
    const phases = [];
    // Abort at the first transition, before any API or device access.
    await assert.rejects(
      runCheckIn(work, { lang, reason, spokenQuestion }, job.signal, (turn) => {
        phases.push(turn.phase);
        job.abort();
      }),
      { name: "AbortError" },
    );
    assert.equal(phases.length, 1);
    return phases[0];
  }
  for (const lang of Object.keys(languages)) {
    const words = prompts(lang);
    for (const reason of ["pace", "range"]) {
      const question = words.question(reason, work);
      assert.equal(await firstPhase(lang, reason, question), "opening");
      assert.equal(await firstPhase(lang, reason, undefined), "speaking");
      assert.equal(
        await firstPhase(lang, reason, question.slice(0, -1)),
        "speaking",
      );
    }
    const manual = words.question("manual", work);
    assert.equal(await firstPhase(lang, "manual", manual), "speaking");
  }
});
