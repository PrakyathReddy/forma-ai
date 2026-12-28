import assert from "node:assert/strict";
import test from "node:test";
import { languages } from "../src/domain.ts";
import { trainerCopy } from "../src/trainerCopy.ts";
import { voiceCommand } from "../src/voiceIntent.ts";
import {
  trainerQuestion,
  replayPhrases,
  replayRequested,
  guidance,
  repAnswer,
  responseToCue,
  trainerComparison,
} from "../src/trainer.ts";
import { calibratedTracker } from "../src/calibration.ts";
import { formMeter } from "../src/formMetrics.ts";
import { appendTrial } from "../src/repInsights.ts";
import { cycleFor } from "./profile-poses.mjs";

const english = trainerCopy("en-IN");
const keys = ["squat", "pushup", "curl", "hinge", "press"];
test("the two suggested questions work after transcription in each coaching language", () => {
  for (const lang of Object.keys(languages)) {
    const c = trainerCopy(lang);
    for (const [q, expected] of [
      [c.formQuestion, "form"],
      [c.countQuestion, "count"],
    ]) {
      assert.equal(voiceCommand(q), null, lang);
      assert.equal(trainerQuestion(q, lang), expected, lang);
      assert.equal(trainerQuestion(q.replace(/\?$/u, ""), lang), expected);
    }
    assert.ok(c.remaining(3).includes("3"));
    for (const key of keys) {
      const parts = [c.noticed[key], c.fix[key], c.better[key]];
      assert.ok(
        parts.every((text) => text.length > 4 && !/[°0-9]/.test(text)),
        lang,
      );
      assert.ok((parts.join(" ") + c.resume).length < 650);
    }
  }
});
test("trainer questions never consume a combined command, plan change or symptom", () => {
  for (const q of [
    "Coach, how’s my form?",
    "How did that look, Forma?",
    "నా ఫార్మ్ ఎలా ఉంది?",
    "form ela undi?",
    "मेरा फॉर्म कैसा था?",
  ]) {
    assert.equal(trainerQuestion(q, "en-IN"), "form");
  }
  assert.equal(trainerQuestion("How many more reps please?", "te-IN"), "count");
  for (const q of [
    "How many left? Stop.",
    "How was that? My knee hurts",
    "pause, how was that",
    "How was that but skip squats",
    "Yes, what should I change?",
    "I have 90 seconds left",
    "yes",
    "no",
    "",
  ]) {
    assert.equal(trainerQuestion(q, "en-IN"), undefined, q);
  }
  assert.equal(voiceCommand("How was that? Stop."), "stop");
  assert.equal(voiceCommand("How was that? My knee hurts"), "stop");
});
function pushups() {
  const tracker = calibratedTracker(1),
    meter = formMeter(1);
  let trials = [],
    t = 0;
  for (const offset of [32, 32, 0, 0]) {
    const cycle = cycleFor(1);
    for (let i = 24; i <= 42; i++) cycle[i][23].y += offset;
    for (const points of cycle) {
      const frame = tracker(points, t, 640, 480);
      const { metrics } = meter.frame(points, frame, t, 480);
      if (frame.rep)
        trials = appendTrial(trials, {
          set: 1,
          number: trials.length + 1,
          id: 1,
          metrics,
        });
      t += 50;
    }
  }
  return trials;
}
test("a request for feedback explains the observation and gives one action, without sending metrics", () => {
  const [a, b, c, d] = pushups();
  const correction = trainerComparison(a, b);
  assert.equal(guidance(a, undefined, "en-IN").kind, "wait");
  assert.equal(guidance(b, correction, "en-IN").line, english.fix.pushup);
  assert.equal(
    repAnswer("en-IN", b, correction),
    english.noticed.pushup + " " + english.fix.pushup,
  );
  const changed = trainerComparison(b, c);
  assert.equal(repAnswer("en-IN", c, changed), english.better.pushup);
  assert.equal(guidance(d, trainerComparison(c, d), "en-IN").kind, "wait");
  assert.equal(repAnswer("en-IN", d), english.steady);
});
test("only a finished, matching cue can earn an acknowledgment on the very next rep", () => {
  const [a, b, c] = pushups(),
    comparison = trainerComparison(b, c);
  assert.equal(
    responseToCue(b, { trial: b, topic: "mechanics" }, comparison),
    "improved",
  );
  assert.equal(responseToCue(b, undefined, comparison), undefined);
  assert.equal(
    responseToCue(b, { trial: b, topic: "path" }, comparison),
    undefined,
  );
  assert.equal(
    responseToCue(b, { trial: a, topic: "mechanics" }, comparison),
    undefined,
  );
  assert.equal(
    responseToCue(b, { trial: b, topic: "mechanics" }, { resolved: "lower" }),
    undefined,
  );
  assert.equal(trainerComparison(b, { ...c, number: 4 }), undefined);
  assert.equal(trainerComparison(b, { ...c, set: 2 }), undefined);
});
test("a lost view, a manual rep, missing joints or low visibility cannot produce a form verdict", () => {
  const [a, b] = pushups();
  const weak = { ...b, metrics: { ...b.metrics, visibility: 79 } };
  const missing = { ...b, metrics: { ...b.metrics, biomechanics: undefined } };
  assert.equal(trainerComparison(a, weak), undefined);
  assert.equal(guidance(weak, undefined, "en-IN").kind, "view");
  for (const t of [weak, missing, undefined, { ...b, metrics: undefined }])
    assert.equal(repAnswer("en-IN", t), english.unseen);
});

test("a late speech response cannot start a stale correction or abort a newer voice turn", async (t) => {
  const { speakAndWait, quiet } = await import("../src/voice.ts");
  const calls = [],
    scheduled = new Map();
  const before = Object.getOwnPropertyDescriptors(globalThis);
  t.after(() => {
    quiet();
    for (const key of ["window", "fetch", "location"]) {
      if (before[key]) Object.defineProperty(globalThis, key, before[key]);
      else delete globalThis[key];
    }
  });
  globalThis.window = {
    setTimeout: (fn, ms) => {
      scheduled.set(fn, ms);
      return fn;
    },
    clearTimeout: (fn) => scheduled.delete(fn),
  };
  globalThis.location = { protocol: "http:" };
  globalThis.fetch = (_url, { signal }) =>
    new Promise((_resolve, reject) => {
      calls.push(signal);
      signal.addEventListener("abort", () => reject(signal.reason), {
        once: true,
      });
    });
  const first = new AbortController();
  const cue = speakAndWait("First cue", "en-IN", first.signal, 2400);
  const expiry = [...scheduled].find(([, ms]) => ms === 2400)[0];
  await new Promise((resolve) => setImmediate(resolve));
  expiry();
  await assert.rejects(cue, { name: "AbortError" });
  assert.ok(calls[0].aborted);
  assert.equal(first.signal.aborted, false);
  assert.equal(scheduled.size, 0);
  const second = new AbortController();
  const question = speakAndWait("Ready?", "en-IN", second.signal);
  await new Promise((resolve) => setImmediate(resolve));
  first.abort();
  expiry();
  assert.equal(calls[1].aborted, false);
  second.abort();
  await assert.rejects(question, { name: "AbortError" });
  assert.equal(scheduled.size, 0);
});

test("replay requires a direct request, across the eleven spoken languages", () => {
  for (const lang of Object.keys(languages)) {
    const [q, ack] = replayPhrases[lang];
    assert.ok(ack);
    assert.ok(replayRequested(q));
    assert.equal(voiceCommand(q), null);
  }
  for (const q of [
    "Show me that rep and stop",
    "Don't replay my rep",
    "How many reps?",
    "yes",
    "show me that rep, but skip the rest",
    "repeat",
  ])
    assert.equal(replayRequested(q), false, q);
  assert.ok(replayRequested("Hey Forma, show me that rep please!"));
  assert.equal(voiceCommand("Show me that rep and stop."), "stop");
});
