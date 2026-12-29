import test from "node:test";
import assert from "node:assert/strict";
import {
  liveQuestion,
  liveAnswer,
  generalConversation,
} from "../src/liveQuestions.ts";
import { voiceCommand } from "../src/voiceIntent.ts";
import { languages, moves } from "../src/domain.ts";
import { startWorkout } from "../src/workout.ts";
import { addAdjustment } from "../adjust.mjs";

test("conversational controls preserve stop priority and require unqualified agreement", () => {
  for (const [text, k] of [
    ["Coach, can we take a quick breather?", "rest"],
    ["Hang on", "pause"],
    ["Let me catch my breath", "rest"],
    ["Go quiet", "mute"],
    ["Let's get back to it", "resume"],
    ["That works for me", "accept"],
    ["Coach, that's enough for today", "stop"],
    ["How many more? Stop now.", "stop"],
  ])
    assert.equal(voiceCommand(text), k, text);
  for (const t of [
    "That sounds good, but skip this",
    "That works for me?",
    "I don't want a break",
    "Maybe let's keep going",
    "Can we go ahead?",
  ])
    assert.ok(!["resume", "accept", "rest"].includes(voiceCommand(t)), t);
});
test("workout phrasing never treats a combined request as a standalone question", () => {
  for (const [q, key] of [
    ["Coach, remind me how many have I done so far?", "completed"],
    ["Can you tell me how many more of these?", "remaining"],
    ["And in total?", "total"],
    ["What comes after this set?", "next"],
    ["Was that any better?", "progress"],
    ["Did that adjustment make any difference?", "progress"],
    ["Can I get a break instead?", undefined],
    ["How many left but no more jumping", undefined],
    ["Am I doing this right?", "form"],
    ["Play that back", "replay"],
    ["Why did you correct me?", "why"],
    ["How many left and stop", undefined],
    ["What did you just say?", "repeatReply"],
    ["What's my target?", "target"],
  ])
    assert.equal(liveQuestion(q), key, q);
  assert.ok(generalConversation("Which muscles do push ups work?"));
  for (const q of [
    "Can you switch these out?",
    "How many have I done?",
    "Do I look okay?",
    "What's coming next?",
    "మరి ఇప్పుడు?",
  ])
    assert.ok(!generalConversation(q));
});
test("answers use the latest local counter, banked work and round boundaries", () => {
  const w = {
    ...startWorkout({
      title: "Test",
      rounds: 2,
      items: [
        { id: 0, reps: 8 },
        { id: 1, reps: 9 },
      ],
    }),
    index: 1,
    banked: 3,
    count: 2,
  };
  const answer = (q) => liveAnswer(q, w, "en-IN");
  assert.match(answer("completed"), /2 of 9/);
  assert.match(answer("total"), /13/);
  assert.ok(answer("next").includes(moves[0].name));
  w.count++;
  assert.match(answer("remaining"), /6 left/);
  w.index = 3;
  assert.match(answer("round"), /2/);
  assert.match(answer("next"), /last set/);
  for (const lang of Object.keys(languages))
    for (const q of [
      "form",
      "remaining",
      "total",
      "completed",
      "round",
      "next",
      "target",
      "current",
    ])
      assert.ok(liveAnswer(q, w, lang));
});
test("server only returns allowlisted lookups, never model counts, timers or plan edits", async () => {
  let turn = { kind: "lookup", query: "completed" };
  let handler;
  addAdjustment(
    {
      post(_, fn) {
        handler = fn;
      },
    },
    {
      chat: {
        async completions() {
          return { choices: [{ message: { content: JSON.stringify(turn) } }] };
        },
      },
    },
    {},
  );
  const ask = (text) =>
    handler(
      {
        body: {
          text,
          lang: "en-IN",
          handsFree: true,
          currentId: 0,
          dialogue: [],
          prior: { seconds: 300, avoid: [], quiet: false, standing: false },
        },
      },
      { json: (data) => data },
    );
  assert.equal((await ask("How far have we gotten?")).query, "completed");
  turn = { kind: "lookup", query: "remaining", count: 99 };
  assert.equal((await ask("How far have we gotten?")).kind, "clarify");
  turn = { kind: "lookup", query: "resume" };
  assert.equal((await ask("How far have we gotten?")).kind, "clarify");
  turn = { kind: "unknown" };
  assert.equal((await ask("How far have we gotten?")).kind, "clarify");
  assert.equal(
    (await ask("Did that adjustment make any difference?")).query,
    "progress",
  );
  assert.equal(
    (await ask("Give me 20 seconds to catch my breath")).breakSeconds,
    20,
  );
  assert.equal(
    (await ask("Give me 90 seconds to catch my breath")).breakSeconds,
    undefined,
  );
});

test("standalone information requests stay streamed while personal measurements and changes are protected", () => {
  for (const line of [
    "Could you explain how balance works?",
    "Tell me about resistance training.",
    "Why would someone train their grip?",
    "Is there a reason for warming up?",
    "Describe the difference between walking and hiking.",
    "Are bands useful for strength training?",
    "How can I warm up before running?",
    "Is a lunge a compound movement?",
  ])
    assert.ok(generalConversation(line), line);
  for (const line of [
    "Can you tell me my remaining reps?",
    "Why was that counted?",
    "Is my technique improving?",
    "Are you counting properly?",
    "How do I look on camera?",
    "What is my next exercise?",
    "Can you skip jumping?",
    "Please describe my form.",
    "Tell me about my last set.",
  ])
    assert.ok(!generalConversation(line), line);
  for (const [line, kind] of [
    ["How many more until we finish the set?", "remaining"],
    ["How many have I already done in this set?", "completed"],
    ["What do you have planned after this?", "next"],
  ])
    assert.equal(liveQuestion(line), kind, line);
});

test("references need an agent explanation and never override workout context", () => {
  for (const q of [
    "Can you give me an example of that?",
    "Explain that in simple terms",
    "How does that work?",
    "Why is that?",
  ]) {
    assert.equal(generalConversation(q), false, q);
    assert.equal(generalConversation(q, true), true, q);
  }
  for (const q of [
    "Help me understand my last rep",
    "Give me an example of that and pause",
    "Why is that not counted?",
    "Help me understand your plan",
    "In simple terms, what is my target?",
    "I am curious about my progress",
  ]) {
    assert.equal(generalConversation(q, true), false, q);
  }
  for (const q of [
    "In plain English, what does cadence mean?",
    "I am curious about rowing",
    "Help me understand how balance works",
    "What is a hinge?",
    "Thank you",
  ])
    assert.ok(generalConversation(q), q);
  for (const q of [
    "Give me a quick update on my rep tally",
    "Where do I stand in this set?",
    "Where does that put me in the current set?",
  ])
    assert.equal(liveQuestion(q), "completed", q);
  assert.equal(
    liveQuestion("Do we move on to something else after this one?"),
    "next",
  );
  assert.equal(
    liveQuestion(
      "Do we move on to something else after this one or can I stop?",
    ),
    undefined,
  );
});
