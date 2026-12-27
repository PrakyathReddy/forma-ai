import assert from "node:assert/strict";
import test from "node:test";
import { addAdjustment } from "../adjust.mjs";

const prior = { seconds: 90, quiet: false, standing: true, avoid: [2] };
const closing = "Let's call it a day.";
const resting = "I'd like a breather before the next set.";
const decision = (end, rest) => ({
  model: "sarvam-prism",
  answers: {
    end: { type: "noul", noul: end },
    rest: { type: "noul", noul: rest },
  },
});

async function run(text, result, fields = {}) {
  let route;
  const calls = [];
  const client = {
    decisions: {
      async create(input, opts) {
        calls.push({ input, opts });
        if (result instanceof Error) throw result;
        return result;
      },
    },
    chat: {
      async completions(input) {
        calls.push({ input });
        const content = JSON.stringify({ kind: "clarify" });
        return { choices: [{ message: { content } }] };
      },
    },
  };
  addAdjustment({ post: (_, handle) => (route = handle) }, client, {});
  const body = {
    text,
    prior,
    lang: "en-IN",
    handsFree: true,
    currentId: 0,
    ...fields,
  };
  let reply;
  await route({ body }, { json: (v) => (reply = v) });
  return { calls, reply, models: calls.map(({ input }) => input.model) };
}

test("one Prism request can distinguish an indirect finish from an indefinite pause", async () => {
  for (const [text, lang, handsFree, result, kind] of [
    [closing, "en-IN", true, decision(0.95, 0.05), "stop"],
    ["ఈ రోజుకి ఇంతే చాలు.", "te-IN", true, decision(0.97, 0.02), "stop"],
    [resting, "en-IN", true, decision(0.05, 0.95), "rest"],
    ["थोड़ी देर सुस्ता लूँ", "hi-IN", false, decision(0.01, 0.98), "rest"],
  ]) {
    const { calls, reply, models } = await run(
      text,
      { ...result, approved: true, breakSeconds: 10 },
      {
        lang,
        handsFree,
        prior: { ...prior, note: "local only" },
        video: "private",
      },
    );
    assert.deepEqual(models, ["sarvam-prism"]);
    assert.deepEqual(calls[0].opts, { timeoutInSeconds: 2, maxRetries: 0 });
    const { input } = calls[0];
    assert.deepEqual(Object.keys(input).sort(), [
      "model",
      "questions",
      "state",
    ]);
    assert.equal(input.state, text);
    assert.deepEqual(Object.keys(input.questions), ["end", "rest"]);
    for (const question of Object.values(input.questions))
      assert.equal(question.type, "noul");
    assert.deepEqual(reply, {
      kind,
      source: "prism",
      limits: prior,
      timed: false,
      reply: reply.reply,
    });
    assert.ok(reply.reply);
    if (lang === "te-IN") assert.match(reply.reply, /\p{Script=Telugu}/u);
  }
});

test("local controls and symptoms take priority without a Prism or chat request", async () => {
  for (const [text, kind] of [
    ["Stop now, I need a breather.", "stop"],
    ["I feel dizzy. Just a moment.", "stop"],
    ["మోకాలి నొప్పి, కాసేపు", "stop"],
    ["Rest for 20 seconds", "rest"],
    ["A १०s break please.", "rest"],
    ["Give me a break", "rest"],
    ["Wait", "rest"],
    ["Take a breather, keep it quiet.", "clarify"],
    ["Go ahead", "clarify"],
    ["Don't stop", "clarify"],
    ["Repeat", "clarify"],
  ]) {
    const { calls, reply } = await run(text, decision(0, 1));
    assert.equal(calls.length, 0, text);
    assert.equal(reply.kind, kind, text);
    assert.ok(!reply.source);
  }
});

test("time, a movement change, competing cues and other constraints bypass Prism", async () => {
  for (const text of [
    "Take a breather then do a minute.",
    "ఇంకో నిమిషం చాలు.",
    "కాసేపు, jumping వద్దు.",
    "A breather then १०s left.",
    "Catch my breath, then skip this.",
    "Take a breather, avoid squats.",
    "Take a breather, my baby is sleeping.",
    "A moment, only standing.",
    "A moment then wrap up.",
    "No rest needed.",
    "Give me a different workout.",
  ]) {
    const { models, reply } = await run(text, decision(0, 1));
    assert.deepEqual(models, ["sarvam-105b-conversations"], text);
    assert.ok(!reply.source);
  }
});

test("weak, malformed or contrary Prism answers and outages fall through to 105B", async () => {
  for (const [text, result] of [
    [closing, decision(0, 1)],
    [resting, decision(1, 0)],
    [closing, decision(0.99, 0.99)],
    [closing, decision(0.94, 0.01)],
    [resting, decision(0.06, 0.96)],
    [resting, decision(-1, 1)],
    [closing, decision(2, 0)],
    [closing, decision("1", 0)],
    [closing, decision(1, NaN)],
    [closing, { ...decision(1, 0), model: "other" }],
    [resting, {}],
    [resting, new Error("unavailable")],
  ]) {
    const { models, reply } = await run(text, result);
    assert.deepEqual(models, ["sarvam-prism", "sarvam-105b-conversations"]);
    assert.equal(reply.kind, "clarify");
    assert.ok(!reply.source);
  }
});
