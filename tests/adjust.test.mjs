import test from "node:test";
import assert from "node:assert/strict";
import { addAdjustment } from "../adjust.mjs";
import { handTestId, handTestName, moves } from "../src/domain.ts";

const prior = { seconds: 300, quiet: false, standing: false, avoid: [] };

async function run(text, intent, body = {}) {
  let route;
  const calls = [];
  const app = {
    post(path, handler) {
      assert.equal(path, "/api/adjust");
      route = handler;
    },
  };
  const client = {
    chat: {
      async completions(input) {
        calls.push(input);
        const content =
          typeof intent === "string" ? intent : JSON.stringify(intent);
        return { choices: [{ message: { content } }] };
      },
    },
  };
  addAdjustment(app, client, {});
  const res = {
    code: 200,
    status(code) {
      this.code = code;
      return this;
    },
    json(data) {
      this.data = data;
    },
  };
  await route(
    { body: { text, lang: "en-IN", currentId: 0, prior, ...body } },
    res,
  );
  return { calls, data: res.data, code: res.code };
}

test("mixed-language changes share only a request and move ID, and never speak generated counts", async () => {
  const text = "ఇంకా 90 seconds మాత్రమే ఉన్నాయి. Jumping వద్దు.";
  const { data, calls } = await run(
    text,
    {
      kind: "adjust",
      limits: { seconds: 540, quiet: true },
      plan: { rounds: 3 },
      reply: "You've completed 17 reps.",
    },
    {
      lang: "te-IN",
      prior: { ...prior, note: "local only" },
      video: "private",
    },
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].model, "sarvam-105b-conversations");
  assert.equal(calls[0].response_format.type, "json_object");
  assert.deepEqual(JSON.parse(calls[0].messages[1].content), {
    request: text,
    currentId: 0,
  });
  assert.equal(data.kind, "adjust");
  assert.equal(data.timed, true);
  assert.deepEqual(data.limits, { ...prior, seconds: 90, avoid: [2] });
  assert.match(data.reply, /\p{Script=Telugu}/u);
  assert.doesNotMatch(data.reply, /17|completed/i);
  assert.ok(!("plan" in data));
});

test("corrections keep restrictions and cannot restart an existing deadline without a time request", async () => {
  const before = { seconds: 90, quiet: true, standing: false, avoid: [2] };
  const { data } = await run(
    "Standing only, skip this exercise.",
    {
      kind: "adjust",
      limits: { seconds: 900, quiet: false },
      release: { quiet: true, avoid: [2] },
    },
    { prior: before, currentId: 4 },
  );
  assert.equal(data.kind, "adjust");
  assert.equal(data.timed, false);
  assert.deepEqual(data.limits, { ...before, standing: true, avoid: [2, 4] });
  const edit = await run(
    "Actually just a minute.",
    { kind: "adjust", limits: { seconds: 60 } },
    { prior: data.limits },
  );
  assert.equal(edit.data.timed, true);
  assert.deepEqual(edit.data.limits, { ...data.limits, seconds: 60 });
});

test("quiet, no jumping and standing are independent limits", async () => {
  const plain = await run("90 seconds left, no jumping", {
    kind: "adjust",
    limits: { quiet: true },
  });
  assert.deepEqual(plain.data.limits, { ...prior, seconds: 90, avoid: [2] });
  const quiet = await run("Keep it quiet. No jumping.", { kind: "adjust" });
  assert.deepEqual(quiet.data.limits, { ...prior, quiet: true, avoid: [2] });
  const pause = await run("Keep quiet, my knee hurts", {});
  assert.equal(pause.data.kind, "stop");
  assert.equal(pause.data.limits.quiet, true);
  const standing = await run("నిలబడి చేసే వ్యాయామాలు, 2 నిమిషాలు", { kind: "adjust" });
  assert.deepEqual(standing.data.limits, {
    ...prior,
    standing: true,
    seconds: 120,
  });
});

test("common stop, pain and rest requests bypass the planner in all coaching languages", async () => {
  for (const [lang, stop, pain, rest, script] of [
    [
      "en-IN",
      "Please stop.",
      "That hurts, skip this",
      "Rest for 30 seconds",
      /[a-z]/,
    ],
    ["te-IN", "ఆపండి", "మోకాలి నొప్పి, 90 seconds", "విశ్రాంతి", /\p{Script=Telugu}/u],
    ["hi-IN", "रुको", "घुटने में दर्द है", "आराम", /\p{Script=Devanagari}/u],
    ["ta-IN", "நிறுத்து", "வலி", "ஓய்வு", /\p{Script=Tamil}/u],
    ["kn-IN", "ನಿಲ್ಲಿಸಿ", "ನೋವು", "ವಿಶ್ರಾಂತಿ", /\p{Script=Kannada}/u],
    ["bn-IN", "থামুন", "হাঁটুতে ব্যথা", "বিশ্রাম", /\p{Script=Bengali}/u],
    ["mr-IN", "थांबा", "गुडघा दुखत आहे", "विश्रांती", /\p{Script=Devanagari}/u],
    ["gu-IN", "રોકો", "ઘૂંટણ દુખે છે", "આરામ", /\p{Script=Gujarati}/u],
    ["pa-IN", "ਰੁਕੋ", "ਗੋਡੇ ਵਿੱਚ ਦਰਦ", "ਆਰਾਮ", /\p{Script=Gurmukhi}/u],
    ["ml-IN", "നിർത്തൂ", "മുട്ടിൽ വേദന", "വിശ്രമം", /\p{Script=Malayalam}/u],
    ["od-IN", "ରୁହନ୍ତୁ", "ଆଣ୍ଠୁରେ ଯନ୍ତ୍ରଣା", "ବିଶ୍ରାମ", /\p{Script=Oriya}/u],
  ]) {
    for (const text of [stop, pain, rest]) {
      const { calls, data } = await run(text, { kind: "adjust" }, { lang });
      assert.equal(calls.length, 0);
      assert.equal(data.kind, text === rest ? "rest" : "stop");
      assert.equal(data.timed, false);
      assert.deepEqual(data.limits, prior);
      assert.match(data.reply, script);
    }
    const mixed = await run(
      "Okay, " + stop + ", 60 seconds",
      { kind: "adjust", limits: { seconds: 60 } },
      { lang, handsFree: true },
    );
    assert.equal(mixed.calls.length, 0, lang);
    assert.equal(mixed.data.kind, "stop", lang);
    assert.match(mixed.data.reply, script);
  }
});

test("mixed-language budgets count the requested break inside the remaining time", async () => {
  for (const [lang, remaining, rest, skip, tired, minute] of [
    ["bn-IN", "৯০ সেকেন্ড", "১০ সেকেন্ডের বিশ্রাম", "লাফ নয়", "ক্লান্ত", "১ মিনিট"],
    ["mr-IN", "९० सेकंद", "१० सेकंद विश्रांती", "उड्या नको", "दमलो", "१ मिनिट"],
    ["gu-IN", "૯૦ સેકન્ડ", "૧૦ સેકન્ડ આરામ", "કૂદકા નહીં", "થાક", "૧ મિનિટ"],
    ["pa-IN", "੯੦ ਸਕਿੰਟ", "੧੦ ਸਕਿੰਟ ਆਰਾਮ", "ਛਾਲਾਂ ਨਹੀਂ", "ਥੱਕ ਗਿਆ", "੧ ਮਿੰਟ"],
    [
      "ml-IN",
      "൯൦ സെക്കൻഡ്",
      "൧൦ സെക്കൻഡ് വിശ്രമം",
      "ചാട്ടം വേണ്ട",
      "ക്ഷീണം",
      "൧ മിനിറ്റ്",
    ],
    ["od-IN", "୯୦ ସେକେଣ୍ଡ", "୧୦ ସେକେଣ୍ଡ ବିଶ୍ରାମ", "ଡେଇଁବା ନାହିଁ", "ଥକିଗଲି", "୧ ମିନିଟ୍"],
  ]) {
    const options = { lang, handsFree: true };
    const model = {
      kind: "adjust",
      limits: { seconds: 500 },
      breakSeconds: 30,
    };
    const text = [remaining, rest, skip].join(", ");
    const result = await run(text, model, options);
    assert.equal(result.data.kind, "adjust", lang);
    assert.equal(result.data.breakSeconds, 10, lang);
    assert.deepEqual(
      result.data.limits,
      { ...prior, seconds: 90, avoid: [2] },
      lang,
    );
    assert.equal(JSON.parse(result.calls[0].messages[1].content).request, text);
    const pause = await run(rest, model, options);
    assert.equal(pause.calls.length, 0, lang);
    assert.equal(pause.data.kind, "rest", lang);
    assert.equal(pause.data.breakSeconds, 10, lang);
    assert.equal(pause.data.timed, false);
    const typed = await run(rest, model, { lang });
    assert.equal(typed.calls.length, 0, lang);
    assert.equal(typed.data.kind, "rest", lang);
    assert.equal(typed.data.breakSeconds, undefined);
    const short = await run(tired + ", " + minute, model, options);
    assert.equal(short.data.breakSeconds, 10, lang);
    assert.equal(short.data.limits.seconds, 60, lang);
    const long = await run(
      rest.replace(/^[^ ]+ [^ ]+/, minute),
      model,
      options,
    );
    assert.equal(long.data.kind, "rest", lang);
    assert.equal(long.data.breakSeconds, undefined);
    const correction = await run(skip, model, options);
    assert.equal(correction.data.timed, false);
    assert.deepEqual(correction.data.limits, { ...prior, avoid: [2] });
  }
});

test("non-adjustment intents, impossible times and invalid model constraints cannot apply a plan", async () => {
  for (const kind of ["stop", "rest", "clarify"]) {
    const { data } = await run("Not today", {
      kind,
      limits: { seconds: 90 },
      reply: "100 reps, now.",
    });
    assert.equal(data.kind, kind);
    assert.deepEqual(data.limits, prior);
    assert.equal(data.timed, false);
    assert.doesNotMatch(data.reply, /100/);
  }
  for (const [text, limits] of [
    ["10s", {}],
    ["16 minutes", {}],
    ["skip this", { avoid: [99] }],
    ["shorter", { seconds: 120 }],
  ]) {
    const { data } = await run(text, { kind: "adjust", limits });
    assert.equal(data.kind, "clarify");
    assert.equal(data.timed, false);
  }
  for (const bad of [
    "no json",
    { kind: "unknown" },
    { kind: "adjust", limits: "none" },
  ])
    assert.equal((await run("Adjust", bad)).code, 502);
});

test("the hand test is available only for practice voice requests", async () => {
  const body = { currentId: handTestId };
  const intent = { kind: "adjust", limits: { seconds: 60 } };
  const regular = await run("60 seconds", intent, body);
  assert.equal(regular.code, 400);
  assert.equal(regular.calls.length, 0);
  const practice = await run("60 seconds", intent, {
    ...body,
    handsFree: true,
  });
  assert.equal(practice.data.kind, "adjust");
  assert.equal(practice.data.limits.seconds, 60);
  assert.ok(practice.calls[0].messages[0].content.includes(handTestName));
});

test("equipment exclusions survive a missed constraint during a set", async () => {
  const { data } = await run(
    "Only 90 seconds left, no equipment.",
    { kind: "adjust", limits: {} },
    { currentId: 7 },
  );
  assert.equal(data.kind, "adjust");
  const avoid = moves.flatMap((m, id) => (m.equipment ? [id] : []));
  assert.ok(avoid.length > 2);
  assert.deepEqual(data.limits, { ...prior, seconds: 90, avoid });
});

test("invalid inputs are rejected locally", async () => {
  for (const body of [
    { currentId: handTestId + 1 },
    { lang: "invalid" },
    { text: " " },
    { prior: { ...prior, seconds: -2 } },
  ]) {
    const { code, calls } = await run("60s", {}, body);
    assert.equal(code, 400);
    assert.equal(calls.length, 0);
  }
});

test("hands-free Telugu-English fatigue and time produce a bounded suggestion only", async () => {
  const text = "కొంచెం tired గా ఉంది. ఇంకో minute మాత్రమే ఉంది.";
  const { data, calls } = await run(
    text,
    {
      kind: "adjust",
      limits: { seconds: 60 },
      approved: true,
      plan: {},
      reply: "Done!",
    },
    { handsFree: true, lang: "te-IN" },
  );
  assert.equal(calls.length, 1);
  assert.deepEqual(JSON.parse(calls[0].messages[1].content), {
    request: text,
    currentId: 0,
  });
  assert.equal(calls[0].model, "sarvam-105b-conversations");
  assert.equal(data.kind, "adjust");
  assert.deepEqual(data.limits, { ...prior, seconds: 60 });
  assert.equal(data.timed, true);
  assert.equal(data.breakSeconds, 10);
  assert.ok(!("approved" in data || "plan" in data));
  assert.notEqual(data.reply, "Done!");
  const plain = await run(text, {
    kind: "adjust",
    limits: { seconds: 60 },
    breakSeconds: 10,
  });
  assert.ok(!("breakSeconds" in plain.data));
});

test("hands-free stop, mute and explicit approval never go to the planner", async () => {
  for (const [text, kind] of [
    ["yes, stop", "stop"],
    ["సరే, మోకాలి నొప్పి", "stop"],
    ["Okay.", "clarify"],
    ["సరే", "clarify"],
    ["No.", "clarify"],
    ["yes no", "clarify"],
    ["Stop listening", "clarify"],
    ["wait", "rest"],
  ]) {
    const { data, calls } = await run(
      text,
      { kind: "adjust", limits: { seconds: 60 } },
      { handsFree: true },
    );
    assert.equal(calls.length, 0, text);
    assert.equal(data.kind, kind, text);
    assert.equal(data.timed, false);
    if (text === "Stop listening") assert.ok(data.limits.quiet);
  }
  assert.equal((await run("yes", {}, { handsFree: "true" })).code, 400);
});

test("a break fits inside the budget and never restarts a deadline by itself", async () => {
  const opts = {
    handsFree: true,
    prior: { ...prior, seconds: 90, avoid: [2] },
  };
  const { data } = await run(
    "Just one 10-second break and 1 minute left. Standing only.",
    { kind: "adjust", limits: { seconds: 10 }, breakSeconds: 30 },
    opts,
  );
  assert.equal(data.kind, "adjust");
  assert.equal(data.breakSeconds, 10);
  assert.deepEqual(data.limits, { ...opts.prior, seconds: 60, standing: true });
  const correction = await run(
    "No rest, skip this",
    { kind: "adjust", limits: { seconds: 900 }, breakSeconds: 12 },
    opts,
  );
  assert.equal(correction.data.breakSeconds, 0);
  assert.equal(correction.data.timed, false);
  assert.deepEqual(correction.data.limits, { ...opts.prior, avoid: [2, 0] });
  const explicit = await run(
    "10 seconds of rest, no floor",
    { kind: "adjust", limits: { seconds: 10 } },
    opts,
  );
  assert.equal(explicit.data.breakSeconds, 10);
  assert.equal(explicit.data.timed, false);
  assert.equal(explicit.data.limits.seconds, 90);
  const pause = await run("Rest for 20 seconds", {}, opts);
  assert.equal(pause.data.kind, "rest");
  assert.equal(pause.data.breakSeconds, 20);
  assert.equal(pause.calls.length, 0);
  const te = await run("12 సెకన్లు బ్రేక్.", {}, opts);
  assert.equal(te.data.kind, "rest");
  assert.equal(te.data.breakSeconds, 12);
  assert.equal(te.calls.length, 0);
  const long = await run("rest for 60 seconds", {}, opts);
  assert.equal(long.data.kind, "rest");
  assert.equal(long.data.breakSeconds, undefined);
  for (const breakSeconds of [-1, 32, 1.5, "30"]) {
    const bad = await run(
      "take a little break and skip this",
      { kind: "adjust", breakSeconds },
      opts,
    );
    assert.ok(["clarify", "rest"].includes(bad.data.kind));
    assert.equal(bad.data.breakSeconds, undefined);
  }
});

test("unsupported timers cannot start a countdown or erase a correction", async () => {
  const options = { handsFree: true };
  const rest = await run(
    "Give me a moment.",
    { kind: "rest", breakSeconds: 10 },
    options,
  );
  assert.equal(rest.data.kind, "rest");
  assert.equal(rest.data.breakSeconds, undefined);
  const correction = await run(
    "No jumping.",
    { kind: "adjust", breakSeconds: 0 },
    options,
  );
  assert.equal(correction.data.breakSeconds, undefined);
  const partial = await run(
    "Tired, just a minute left.",
    { kind: "adjust" },
    options,
  );
  assert.equal(partial.data.kind, "clarify");
});

test("skip a variant, a whole family or all equipment while keeping prior exclusions", async () => {
  const assumed = { kind: "adjust", limits: {} };
  const bySlug = (slug) => moves.findIndex((m) => m.slug === slug);
  const currentId = bySlug("barbell-overhead-press");
  const opts = { currentId, handsFree: true };
  const first = await run("Skip this one", assumed, opts);
  assert.deepEqual(first.data.limits.avoid, [currentId]);
  const family = await run(
    "No squats",
    { kind: "adjust", limits: { avoid: [0] } },
    { ...opts, prior: first.data.limits },
  );
  assert.deepEqual(family.data.limits.avoid, [
    currentId,
    ...moves.flatMap((m, id) => (m.family === "squat" ? [id] : [])),
  ]);
  const one = await run("Stop doing dumbbell front squat tempo", assumed, opts);
  assert.deepEqual(one.data.limits.avoid, [
    bySlug("dumbbell-front-squat-tempo"),
  ]);
  const pause = await run("Skip pause squats", assumed, opts);
  assert.deepEqual(pause.data.limits.avoid, [bySlug("pause-squat")]);
  const noGear = await run("పరికరాలు లేకుండా", assumed, opts);
  assert.deepEqual(
    noGear.data.limits.avoid,
    moves.flatMap((m, id) => (m.equipment ? [id] : [])),
  );
  const completed = await run(
    "Stop doing barbell overhead press and end the workout",
    assumed,
    opts,
  );
  assert.equal(completed.data.kind, "stop");
  assert.equal(completed.calls.length, 0);
});

test("conversation keeps context short, answers cannot approve changes or rewrite prior limits", async () => {
  const dialogue = [["Why is the sky blue?", "Light scatters."]];
  const { calls, data } = await run(
    "Can you explain that?",
    {
      kind: "answer",
      reply: "Shorter wavelengths scatter more.",
      limits: { seconds: 20 },
      action: "resume",
    },
    { handsFree: true, dialogue },
  );
  assert.deepEqual(data, {
    kind: "answer",
    reply: "Shorter wavelengths scatter more.",
    limits: prior,
    timed: false,
  });
  assert.deepEqual(JSON.parse(calls[0].messages[1].content).recent, dialogue);
  const observation = await run(
    "How was my last squat?",
    { kind: "observation", reply: "Invented form score" },
    { handsFree: true, dialogue: [] },
  );
  assert.equal(observation.data.reply, "");
  const stop = await run(
    "Stop.",
    { kind: "answer", reply: "Proceed" },
    { handsFree: true, dialogue },
  );
  assert.equal(stop.data.kind, "stop");
  assert.equal(stop.calls.length, 0);
});

test("unclear speech asks for a repeat in every language without imposing a time limit", async () => {
  const { languages } = await import("../src/domain.ts");
  const { prompts } = await import("../src/voicePrompts.ts");
  for (const lang of Object.keys(languages)) {
    const { data, calls } = await run(
      "Can you ...",
      { kind: "clarify" },
      {
        lang,
        handsFree: true,
        dialogue: [],
        currentId: handTestId,
      },
    );
    assert.equal(data.kind, "clarify");
    assert.equal(data.timed, false);
    assert.equal(data.reply, prompts(lang).clarify);
    assert.doesNotMatch(
      data.reply,
      /time|minutes|సమయం|समय|நேரம்|ಸಮಯ|সময়|वेळ|સમય|ਸਮਾਂ|സമയം|ସମୟ/iu,
    );
    assert.match(calls.at(-1).messages[0].content, /Never ask how much time/);
  }
});

test("hand practice answers actual setup and placement questions before the planner", async () => {
  const body = { currentId: handTestId, handsFree: true, dialogue: [] };
  for (const text of [
    "Okay, can we get started?",
    "What do I do next?",
    "Sorry, I forgot. What should I do now?",
    "How do I do this?",
  ]) {
    const { data, calls } = await run(text, {}, body);
    assert.equal(calls.length, 0);
    assert.equal(data.kind, "answer");
    assert.match(data.reply, /open palm.*loose fist.*open your hand again/);
  }
  for (const text of [
    "Should I keep my thumb outside the fist or like inside the fist, which is better?",
    "Where do I put my thumb?",
    "Inside or outside?",
  ]) {
    const { data, calls } = await run(text, {}, body);
    assert.equal(calls.length, 0);
    assert.match(data.reply, /thumb outside/);
  }
  assert.equal((await run("Stop, my thumb hurts", {}, body)).data.kind, "stop");
  assert.equal(
    (
      await run(
        "Where should I put my thumb?",
        { kind: "answer", reply: "Which grip?" },
        { ...body, currentId: 0 },
      )
    ).data.reply,
    "Which grip?",
  );
  const { data } = await run(
    "బొటనవేలు ఎక్కడ ఉంచాలి?",
    {},
    { ...body, lang: "te-IN" },
  );
  assert.match(data.reply, /బయట/);
});

test("the planner cannot leak an exercise ID or reverse the hand cue", async () => {
  const body = { currentId: handTestId, handsFree: true, dialogue: [] };
  for (const reply of [
    "Keep your thumb wrapped inside the fist for a safer, stronger grip.",
    "Let's keep going with exercise 53.",
    "Try exercise #" + handTestId,
  ]) {
    const { data } = await run(
      "Can you elaborate?",
      { kind: "answer", reply },
      body,
    );
    assert.match(data.reply, /loose fist/);
    assert.doesNotMatch(data.reply, /inside|exercise|stronger/);
  }
});
