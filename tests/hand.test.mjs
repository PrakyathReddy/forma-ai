import test from "node:test";
import assert from "node:assert/strict";
import { handTracker } from "../src/hand.ts";
import { handTestId, validPlan, languages } from "../src/domain.ts";
import { startWorkout, record, totalReps, recover } from "../src/workout.ts";
import { proposeVoiceFinish } from "../src/voicePlan.ts";
import { prompts } from "../src/voicePrompts.ts";

const palm = { categoryName: "Open_Palm", score: 0.9 };
const fist = { categoryName: "Closed_Fist", score: 0.9 };
const other = { categoryName: "None", score: 0.95 };
function camera() {
  const frame = handTracker();
  let t = 0;
  const send = (pose, dt = 100, side = "Left") => frame(pose, side, (t += dt));
  const hold = (pose, frames = 4) =>
    Array.from({ length: frames }, () => send(pose));
  return { send, hold };
}

test("only a stable palm, fist and reopened palm count, including consecutive cycles", () => {
  const { hold, send } = camera();
  assert.deepEqual(send(fist), { rep: false, step: "open" });
  assert.equal(send(palm).step, "open");
  assert.equal(send(palm).step, "close");
  assert.equal(send(fist).step, "close");
  assert.equal(send(fist).step, "reopen");
  const frames = [
    ...hold(fist, 20),
    ...hold(palm, 50),
    ...hold(fist),
    ...hold(palm, 20),
  ];
  assert.deepEqual(
    frames.filter((f) => f.rep),
    [
      { rep: true, step: "close", durationMs: 2300 },
      { rep: true, step: "close", durationMs: 500 },
    ],
  );
  assert.ok(frames.every((f) => f.rep === (f.durationMs !== undefined)));
});

test("a steady open palm at the observed 0.60 confidence completes a cycle", () => {
  const { hold } = camera();
  const open = { ...palm, score: 0.6 };
  hold(open);
  hold(fist);
  hold(other, 1);
  assert.equal(hold(open).filter((f) => f.rep).length, 1);
});

test("ambiguous transitions keep a step but interrupt a pending hold", () => {
  const { hold, send } = camera();
  hold(palm);
  send(fist);
  send(other);
  assert.equal(send(fist).step, "close");
  send({ ...fist, score: 0.4 });
  assert.equal(send(fist).step, "close");
  assert.equal(send(fist).step, "reopen");
  assert.equal(send(palm).rep, false);
  assert.equal(send({ ...palm, score: NaN }).rep, false);
  assert.equal(send(palm).rep, false);
  assert.equal(send(palm, 20).rep, false);
  assert.equal(send(palm, 50).rep, true);
});

test("loss, hand changes, long ambiguity and stalled frames discard partial cycles", () => {
  for (const interrupt of [
    ({ send }) => send(undefined),
    ({ send }) => send(palm, 100, "Right"),
    ({ hold }) => hold(other, 5).at(-1),
    ({ send }) => send(palm, 501),
    ({ send }) => send(palm, 0),
    ({ send }) => send(palm, -10),
  ]) {
    const c = camera();
    c.hold(palm);
    c.hold(fist);
    assert.deepEqual(interrupt(c), { rep: false, step: "open" });
    assert.ok(c.hold(palm).every((f) => !f.rep));
    c.hold(fist);
    assert.equal(c.hold(palm).filter((f) => f.rep).length, 1);
  }
});

test("practice remains outside the workout catalog and a voice change can only offer the remaining hand rep", () => {
  const plan = {
    title: "Hand test",
    rounds: 1,
    items: [{ id: handTestId, reps: 3 }],
  };
  assert.equal(validPlan(plan), false);
  const work = record(record(startWorkout(plan), "camera"), "camera");
  assert.equal(recover(work, []), null);
  const next = proposeVoiceFinish(
    work,
    { ...work.limits, seconds: 60 },
    60000,
    2000,
    10,
    undefined,
  );
  assert.deepEqual(next.plan.items, [{ id: handTestId, reps: 1 }]);
  assert.equal(totalReps(next), 2);
  for (const lang of Object.keys(languages)) {
    const words = prompts(lang);
    assert.doesNotMatch(
      words.question("ready", work) + words.review(next),
      /undefined|squats/,
    );
  }
  assert.match(prompts("en-IN").review(next), /one hand squeeze/);
});

test("unknown handedness cannot complete a squeeze", () => {
  for (const side of ["", "Unknown", undefined]) {
    let ms = 0;
    const read = handTracker();
    const hold = (gesture, hand) =>
      [1, 2, 3].map(() => read(gesture, hand, (ms += 100)));
    hold(palm, "Right");
    hold(fist, "Right");
    assert.ok(hold(palm, side).every((r) => !r.rep));
    assert.ok(hold(palm, "Right").every((r) => !r.rep));
  }
});

test("squeeze timing questions cannot swallow a time limit, correction or stop", async () => {
  const { handTimingQuestion } = await import("../src/trainer.ts");
  for (const text of [
    "Coach, how long did that take?",
    "ఎంత time పట్టింది?",
    "कितना समय लगा?",
  ])
    assert.ok(handTimingQuestion(text));
  for (const text of [
    "How long did that take? Stop.",
    "How fast was that? I have 20 seconds",
    "How long do I have?",
    "What was my time? Actually, pause.",
  ])
    assert.ok(!handTimingQuestion(text));
});

test("only a measured hand duration supplies a timing answer in each coaching language", async () => {
  const { handAnswer } = await import("../src/handFeedback.ts");
  for (const lang of Object.keys(languages)) {
    for (const missing of [[], [NaN], [0], [1200, Infinity]])
      assert.equal(handAnswer(lang, missing), undefined);
    const answer = handAnswer(lang, [740, 1290]);
    assert.match(answer, /1\.3/);
    assert.doesNotMatch(answer, /0\.7|undefined|%/);
  }
});

import { handRecap, handSummary } from "../src/handFeedback.ts";
import { handFraming } from "../src/hand.ts";

test("framing distinguishes missing, small, clipped and usable hands", () => {
  const points = Array.from({ length: 21 }, (_, i) => ({
    x: 0.35 + i * 0.01,
    y: 0.4,
  }));
  assert.equal(handFraming(), "Show one whole hand");
  assert.equal(handFraming(points), undefined);
  assert.match(handFraming(points.map((p) => ({ ...p, x: 0.4 }))), /closer/);
  points[0].y = -0.1;
  assert.match(handFraming(points), /center/);
});
test("practice recaps use only measured complete sets, in the chosen language", () => {
  const readings = [1300, 1100, 1000, 900, 700];
  assert.deepEqual(handSummary(readings, 5), {
    average: "1.0",
    fastest: "0.7",
    slowest: "1.3",
    insight: "Your last rep was 0.6 seconds quicker than your first.",
  });
  assert.match(handSummary([400, 450, 410], 3).insight, /tenth/);
  assert.match(handSummary([400, 800, 400], 3).insight, /0.4 seconds apart/);
  for (const lang of Object.keys(languages)) {
    assert.match(handRecap(lang, readings, 5), /1\.0/);
  }
  for (const bad of [[], [100], [NaN, 800], [Infinity, 500], [0, 500]])
    assert.equal(handRecap("en-IN", bad, 2), undefined);
});
