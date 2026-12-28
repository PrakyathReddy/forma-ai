import assert from "node:assert/strict";
import test from "node:test";
import {
  coachInput,
  completion,
  coachReply,
  excludeMovements,
  explicitConstraints,
} from "../coach.mjs";
import { initial, languages, moves } from "../src/domain.ts";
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
    { backup: { ...backup, limits: { ...limits, avoid: [moves.length] } } },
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
  for (const lang of Object.keys(languages)) {
    const translated = coach(
      { ...output, cue: "Different cue" },
      { lang, context },
    );
    assert.ok(translated.reply.trim().length);
    assert.notEqual(translated.reply, output.reply);
    assert.doesNotMatch(translated.reply, /undefined/);
    const duration = durationSeconds(backup.plan);
    assert.deepEqual(translated.reply.match(/\d+/g).map(Number), [
      context.last.reps,
      Math.floor(duration / 60),
      duration % 60,
      context.wins,
    ]);
  }
});

test("a user's coaching language is independent of the language of the request", () => {
  for (const [lang, script] of [
    ["en-IN", /[a-z]/],
    ["te-IN", /\p{Script=Telugu}/u],
    ["hi-IN", /\p{Script=Devanagari}/u],
    ["ta-IN", /\p{Script=Tamil}/u],
    ["kn-IN", /\p{Script=Kannada}/u],
    ["bn-IN", /\p{Script=Bengali}/u],
    ["mr-IN", /\p{Script=Devanagari}/u],
    ["gu-IN", /\p{Script=Gujarati}/u],
    ["ml-IN", /\p{Script=Malayalam}/u],
    ["pa-IN", /\p{Script=Gurmukhi}/u],
    ["od-IN", /\p{Script=Oriya}/u],
  ]) {
    const input = { lang, text: "Give me 90 seconds, no jumping." };
    const prompt = completion(coachInput({ ...request, ...input }));
    assert.ok(prompt.messages[0].content.includes(languages[lang]));
    const plan = coach(
      { kind: "normal", plan: initial, targetMinutes: 5 },
      input,
    );
    assert.match(plan.reply, script, lang);
    assert.ok(durationSeconds(plan.plan) <= 90);
    assert.ok(plan.plan.items.every((i) => i.id !== 2));
    const short = coach(
      { kind: "backup" },
      { ...input, text: "Only 9 seconds" },
    );
    assert.equal(short.kind, "clarify", lang);
    assert.equal(short.plan, null);
    assert.match(short.reply, script, lang);
  }
});

test("explicit seconds take precedence over a fractional minute estimate", () => {
  const answer = { kind: "normal", plan: initial, targetMinutes: 1.5 };
  for (const [lang, text, seconds] of [
    ["en-IN", "Give me 90 seconds, no jumping.", 90],
    ["mr-IN", "९० सेकंद, उड्या नको.", 90],
    ["bn-IN", "৩০ সেকেন্ড, লাফ নয়।", 30],
  ]) {
    const result = coach(
      { ...answer, targetMinutes: seconds / 60 },
      { lang, text },
    );
    assert.equal(result.kind, "normal", text);
    assert.ok(durationSeconds(result.plan) <= seconds, text);
    assert.ok(
      result.plan.items.every((i) => i.id !== 2),
      text,
    );
  }
  for (const text of ["Only 9 seconds", "Give me a workout"]) {
    assert.equal(coach(answer, { text }).kind, "clarify", text);
  }
});

test("explicit constraints in regional languages survive an incomplete interpretation", () => {
  const expected = { seconds: 90, quiet: true, standing: true, avoid: [2] };
  for (const text of [
    "৯০ সেকেন্ড, চুপচাপ, দাঁড়িয়ে, লাফ নয়।",
    "९० सेकंद, आवाज न करता, उभे राहून, उड्या नको.",
    "૯૦ સેકન્ડ, અવાજ ન થાય, ઊભા રહીને, કૂદકા નહીં.",
    "੯੦ ਸਕਿੰਟ, ਚੁੱਪ, ਖੜ੍ਹੇ ਹੋ ਕੇ, ਛਾਲਾਂ ਨਹੀਂ।",
    "൯൦ സെക്കൻഡ്, ശബ്ദമില്ലാതെ, നിന്നുകൊണ്ട്, ചാട്ടം വേണ്ട.",
    "୯୦ ସେକେଣ୍ଡ, ନୀରବରେ, ଠିଆ ହୋଇ, ଡେଇଁବା ନାହିଁ।",
  ]) {
    const result = coach(
      { kind: "backup", limits: { seconds: 300 } },
      { text },
    );
    assert.deepEqual(result.limits, expected, text);
    assert.deepEqual(result.plan, buildBackup(initial, expected));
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

test("new strength equipment remains opt-in, explicit restrictions cover all variations, and kg stays local", () => {
  const weighted = moves.findIndex(
    (m) => m.slug === "kettlebell-romanian-deadlift",
  );
  const push = moves.findIndex((m) => m.slug === "diamond-push-ups");
  const plan = {
    title: "Custom",
    rounds: 1,
    items: [
      { id: weighted, reps: 8, kg: 12.25 },
      { id: push, reps: 9 },
    ],
  };
  const prompt = completion(coachInput({ ...request, plan }));
  const messages = JSON.stringify(prompt.messages);
  assert.ok(messages.includes(moves[weighted].name));
  assert.ok(!messages.includes("12.25"));
  const generated = coach(
    { kind: "normal", plan },
    { text: "Make a new workout" },
  );
  assert.deepEqual(generated.plan.items, [{ id: push, reps: 9 }]);
  const bodyweight = coach(
    { kind: "backup", limits: { noEquipment: true } },
    { plan, text: "Shorten my workout" },
  );
  assert.deepEqual(bodyweight.plan.items, [{ id: push, reps: 9 }]);
  const filtered = coach({ kind: "backup" }, { plan, text: "no push ups" });
  assert.deepEqual(filtered.plan.items, [{ id: weighted, reps: 8 }]);
  assert.equal(
    coach({ kind: "normal", plan }, { text: "standing only" }).kind,
    "clarify",
  );
});

test("explicit gear, family and individual variant exclusions are distinct even if omitted by the model", () => {
  const find = (slug) => moves.findIndex((m) => m.slug === slug);
  const ids = [
    "dumbbell-squat",
    "band-curl",
    "lat-pulldown",
    "band-seated-pulldown",
  ].map(find);
  const plan = {
    title: "Mixed equipment",
    rounds: 1,
    items: ids.map((id) => ({ id, reps: 4 })),
  };
  const backup = (text) =>
    coach({ kind: "backup" }, { plan, text }).plan.items.map((x) => x.id);
  assert.deepEqual(backup("no machines"), [ids[0], ids[1], ids[3]]);
  assert.deepEqual(backup("no dumbbells"), ids.slice(1));
  assert.deepEqual(backup("no more squats"), ids.slice(1));
  assert.deepEqual(backup("no band curls"), [ids[0], ids[2], ids[3]]);
  assert.deepEqual(backup("no bands"), [ids[0], ids[2]]);
  const changes = {};
  excludeMovements("no Romanian deadlifts", changes);
  assert.deepEqual(
    changes.avoid,
    moves.flatMap((m, i) => (m.slug.includes("romanian-deadlift") ? [i] : [])),
  );
  const rows = {};
  excludeMovements("no barbell rows", rows);
  assert.deepEqual(
    rows.avoid,
    moves.flatMap((m, i) =>
      m.gear === "Barbell" && m.family === "row" ? [i] : [],
    ),
  );
  assert.equal(explicitConstraints("no more weights").noEquipment, true);
});
