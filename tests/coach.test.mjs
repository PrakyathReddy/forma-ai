import assert from "node:assert/strict";
import test from "node:test";
import { coachInput, completion, coachReply } from "../coach.mjs";
import { initial } from "../src/domain.ts";
import { buildBackup, durationSeconds } from "../src/backup.ts";

const request = {
  text: "I got home late and everyone is asleep.",
  lang: "en-IN",
  plan: initial,
};
const limits = { quiet: true, standing: true, seconds: 180, avoid: [2, 4] };
const backup = {
  limits,
  cue: "Late nights",
  plan: buildBackup(initial, limits),
};
const context = {
  mode: "comeback",
  backup,
  daysAway: 5,
  wins: 2,
  last: { reps: 7, complete: false, backup: true },
};
const coach = (answer, change = {}) =>
  coachReply(
    coachInput({ ...request, ...change }),
    JSON.stringify({ reply: "Go at your own pace.", ...answer }),
  );

test("only selected comeback facts enter the conversation", () => {
  const body = {
    ...request,
    lang: "te-IN",
    plan: { ...initial, privateData: "local" },
    context: {
      ...context,
      backup: { ...backup, id: "local" },
      last: { ...context.last, date: 111 },
      history: [1, 2, 3],
    },
  };
  const prompt = completion(coachInput(body));
  const data = JSON.parse(prompt.messages[1].content);
  assert.deepEqual(data.context, context);
  assert.deepEqual(data.plan, initial);
  assert.match(prompt.messages[0].content, /తెలుగు/u);
  assert.equal(prompt.model, "sarvam-105b-conversations");
  assert.equal(prompt.response_format.type, "json_object");
  assert.equal(coachInput(request).context.mode, "studio");
});

test("malformed history, cue or limits do not enter a coach request", () => {
  for (const bad of [
    { mode: "anonymous" },
    { daysAway: -1 },
    { wins: 3.1 },
    { last: { reps: 1 } },
    { backup: { ...backup, cue: "x".repeat(101) } },
    { backup: { ...backup, plan: null } },
    { backup: { ...backup, limits: { ...limits, avoid: [7] } } },
  ])
    assert.equal(
      coachInput({ ...request, context: { ...context, ...bad } }),
      null,
    );
  for (const bad of [
    { plan: false },
    { lang: ["hi-IN"] },
    { text: " " },
    { summary: "unstructured" },
  ])
    assert.equal(coachInput({ ...request, ...bad }), null);
});

test("Sarvam interprets the obstacle. The local planner owns totals and movement choice", () => {
  const reply = coach({
    kind: "backup",
    reply: "Complete 900 reps.",
    plan: initial,
    limits: { quiet: true, seconds: 90 },
    cue: " Late shift ",
  });
  const expected = { quiet: true, standing: false, seconds: 90, avoid: [] };
  assert.deepEqual(reply.plan, buildBackup(initial, expected));
  assert.deepEqual(reply.limits, expected);
  assert.equal(reply.cue, "Late shift");
  assert.doesNotMatch(reply.reply, /900/);
  assert.equal(
    coach({ kind: "backup" }, { context: { mode: "backup" } }).limits.seconds,
    300,
  );
});

test("a follow-up shortening the budget preserves prior constraints and cue", () => {
  const before = structuredClone(context);
  const result = coach(
    { kind: "backup", limits: { seconds: 30, quiet: false, avoid: [] } },
    { context, text: "Actually only thirty seconds" },
  );
  assert.deepEqual(result.limits, { ...limits, seconds: 30 });
  assert.equal(result.cue, backup.cue);
  assert.deepEqual(result.plan, buildBackup(backup.plan, result.limits));
  assert.deepEqual(context, before);
  const updated = coach(
    {
      kind: "backup",
      release: { standing: true, avoid: [4] },
      limits: { avoid: [1] },
    },
    { context },
  );
  assert.deepEqual(updated.limits, {
    ...limits,
    standing: false,
    avoid: [2, 1],
  });
});

test("no workout on rest, uncertainty or impossible constraints", () => {
  for (const kind of ["rest", "clarify"]) {
    const reply = coach({ kind, plan: initial }, { context });
    assert.equal(reply.kind, kind);
    assert.equal(reply.plan, null);
    assert.equal(reply.limits.quiet, true);
  }
  for (const bad of [
    { seconds: 10 },
    { seconds: 901 },
    { avoid: [0, 1, 2, 3, 4, 5] },
    { avoid: [-2] },
  ]) {
    const result = coach({ kind: "backup", limits: bad });
    assert.equal(result.kind, "clarify");
    assert.equal(result.plan, null);
  }
});

test("normal plans, questions, recaps and malformed output", () => {
  const normal = coach(
    { kind: "normal", plan: initial, targetMinutes: 5 },
    { text: "Give me a five-minute workout." },
  );
  assert.equal(normal.kind, "normal");
  assert.ok(durationSeconds(normal.plan) <= 300);
  assert.equal(coach({ kind: "normal" }).plan, null);
  assert.equal(coach({ kind: "normal", plan: false }), null);
  assert.equal(coach({ kind: "unknown" }), null);
  assert.equal(coachReply(coachInput(request), "not JSON"), null);

  const summary = {
    title: "Short session",
    seconds: 30,
    sets: 1,
    reps: 6,
    complete: true,
    backup: true,
  };
  const input = coachInput({
    ...request,
    summary: JSON.stringify({ ...summary, memoryId: "local" }),
    context,
  });
  assert.deepEqual(input.completedSession, summary);
  assert.equal(input.context, undefined);
  const recap = coachReply(
    input,
    JSON.stringify({
      kind: "normal",
      plan: initial,
      reply: "You finished 6 reps.",
    }),
  );
  assert.equal(recap.plan, null);
  assert.match(recap.reply, /6 reps/);
});

test("ordinary standing plan removes floor and jumping moves before time fitting", () => {
  const result = coach(
    {
      kind: "normal",
      targetMinutes: 5,
      plan: initial,
      limits: { seconds: null, standing: null, avoid: null },
    },
    { lang: "te-IN", text: "Give me a 5 minute standing workout, no jumping." },
  );
  assert.equal(result.kind, "normal");
  assert.deepEqual(
    result.plan.items.map((x) => x.id),
    [0, 4],
  );
  assert.ok(durationSeconds(result.plan) <= 300);
});

test("only a verified repeat can be announced as a previous success", () => {
  const output = {
    kind: "backup",
    reply: "మునుపటి విజయాలు ఉన్నాయి.",
    limits: { quiet: true },
  };
  const first = coach(output, {
    lang: "te-IN",
    context: { mode: "backup", wins: 0 },
  });
  assert.doesNotMatch(first.reply, /విజయాలు|గతంలో/);
  assert.match(first.reply, /శబ్దం/);
  const resumed = coach(output, { context });
  assert.match(resumed.reply, /Welcome back/);
  assert.match(resumed.reply, /completed this routine 2 times/);
  const changed = coach({ ...output, limits: { seconds: 20 } }, { context });
  assert.doesNotMatch(changed.reply, /completed/);
  assert.match(changed.reply, /About 20 seconds/);
  for (const lang of ["te-IN", "en-IN", "hi-IN", "ta-IN", "kn-IN"]) {
    const translated = coach(
      { ...output, cue: "Different cue" },
      { lang, context },
    );
    assert.ok(translated.reply.trim().length);
    assert.notEqual(translated.reply, output.reply);
    assert.doesNotMatch(translated.reply, /undefined/);
  }
});

test("return check-in respects prior reps and the approved cue even with a rewritten model label", () => {
  const output = coach(
    { kind: "backup", cue: "New label" },
    { context, text: "Help me ease back in." },
  );
  assert.equal(output.cue, backup.cue);
  assert.match(output.reply, /7 reps are saved/);
  assert.match(output.reply, /completed this routine 2 times/);
  assert.doesNotMatch(output.reply, /missed/);
});
