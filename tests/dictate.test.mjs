import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { addDictate, dictatedSet } from "../dictate.mjs";
import { dictateSets } from "../src/dictate.ts";
import { languages } from "../src/domain.ts";

const proposal = { kind: "proposal", kg: 12.5, effort: 8 };
const from = (
  text = "12.5 kg. Effort was 8 out of 10.",
  kg = 12.5,
  effort = 8,
) => ({
  transcript: text,
  text,
  output: { text: JSON.stringify({ kg, effort }) },
});
const set = { id: 6, target: 8, reps: 8, camera: 8 };
test("Dictate accepts completed corrections and bodyweight. Raw stop and skip take priority", () => {
  assert.deepEqual(
    dictatedSet({
      ...from(),
      transcript: "12 kilos. Actually, 12.5. Effort 8.",
    }),
    proposal,
  );
  assert.deepEqual(
    dictatedSet({
      ...from(),
      transcript: "12 kilos. Actually 12.5 kilos. Effort 8.",
    }),
    proposal,
  );
  assert.deepEqual(dictatedSet(from("Bodyweight, RPE 7/10", 0, 7)), {
    kind: "proposal",
    kg: 0,
    effort: 7,
  });
  assert.deepEqual(dictatedSet({ ...from(), transcript: "10 కిలోలు. ఆపండి." }), {
    kind: "stop",
  });
  assert.deepEqual(dictatedSet({ ...from(), transcript: "Stop logging!" }), {
    kind: "stop",
  });
  assert.deepEqual(dictatedSet({ ...from(), transcript: "Skip." }), {
    kind: "skip",
  });
});
test("Dictate rejects wrong units, guesses, malformed or incomplete results", () => {
  for (const row of [
    null,
    {},
    { ...from(), transcript: "" },
    { ...from(), degraded: "timeout" },
    { ...from(), output: { ...from().output, degraded: "timeout" } },
    { ...from(), output: { text: '{"kg":9,"kg":12.5,"effort":8}' } },
    { ...from(), output: { text: '{"kg":12.5,"effort":8,"save":true}' } },
    { ...from(), output: { text: "not json" } },
    from("12.5 kg, effort 8?", 12.5, 8),
    from("12.5 pounds, effort 8"),
    from("12.5 kg each, effort 8"),
    from("12.5 kg, effort 8/12"),
    from("12.5 kg, effort 8.5"),
    from("12.5 kg, effort 8", 12.5, 9),
    from("12.5 kg, effort 8", 12.5, "8"),
    from("12.5 kg, effort 8", null, 8),
    from("12.5 kg, effort 8", 18, 8),
    from("12.5 kg, effort 8", 12.5, null),
    from("1.125 kg, effort 8", 1.125, 8),
    from("12 kg or 12.5 kg, effort 8"),
    from("12.5 kg, effort 8 or 9"),
    { ...from(), transcript: "12.5 kg, effort 5" },
    { ...from(), transcript: "15 kg, effort 8" },
    { ...from(), transcript: "Bodyweight effort 8" },
    { ...from(), transcript: "12.5 kg effort 8.5" },
    { ...from(), transcript: "12.5 kg, RPE was 8.5" },
    { ...from(), transcript: "12.5 effort 8" },
    { ...from(), transcript: "Do not log 12.5 kg effort 8" },
    { ...from(), transcript: "12.5 kg/hand, effort 8" },
    { ...from(), transcript: "12.5 kg per side, effort 8" },
    { ...from(), transcript: "12.5 kg, effort 8/12" },
    from("12.5 kg, 8 reps"),
    from("1001 kg, effort 8", 1001, 8),
    from("12.5 kg, effort 11", 12.5, 11),
    from("12.5 kg, effort 0", 12.5, 0),
    from("-12.5 kg, effort 8"),
    from("12.5 kg, effort -8"),
  ])
    assert.deepEqual(
      dictatedSet(row),
      { kind: "unclear" },
      JSON.stringify(row),
    );
});
test("Only short audio reaches Dictate, and no transcript or upstream fields are returned", async (t) => {
  const app = express(),
    calls = [];
  const opts = { timeoutInSeconds: 10, maxRetries: 0 };
  addDictate(
    app,
    {
      dictate: {
        transcribe: async (req, options) => {
          calls.push({ req, options });
          return from();
        },
      },
    },
    opts,
  );
  app.use((e, _req, res, _next) => res.sendStatus(e.status || 500));
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise((resolve) => server.once("listening", resolve));
  const post = (type, body) =>
    fetch("http://127.0.0.1:" + server.address().port + "/api/dictate", {
      method: "POST",
      headers: { "content-type": type },
      body,
    });
  assert.equal((await post("text/plain", "bad")).status, 400);
  assert.equal((await post("audio/wav", Buffer.alloc(0))).status, 400);
  assert.equal(
    (await post("audio/wav", Buffer.alloc(3 * 1024 ** 2 + 1))).status,
    413,
  );
  const r = await post("audio/webm; codecs=opus", Buffer.from([1, 2]));
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), proposal);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].req.file.type, "audio/webm");
  assert.equal(calls[0].req.language_code, "auto");
  assert.match(calls[0].req.output_rules, /effort/);
  assert.equal(calls[0].options, opts);
});
async function conversation({
  answers = ["yes"],
  drafts = [proposal],
  sets = [set],
  lang = "en-IN",
  abort = false,
  fail = false,
  silent = false,
} = {}) {
  const saves = [],
    spoken = [],
    events = [];
  const controller = new AbortController();
  const outcome = await dictateSets(
    sets,
    lang,
    controller.signal,
    (v) => events.push(v.phase),
    (i, pair) => {
      if (fail) return false;
      saves.push({ i, ...pair });
      return true;
    },
    {
      captureReply: async (signal, open) => {
        open();
        return silent ? null : new Blob(["mic"]);
      },
      listen: async () => {
        if (abort) controller.abort();
        return answers.shift();
      },
      speakAndWait: async (line) => {
        spoken.push(line);
      },
      propose: async () => drafts.shift(),
    },
  );
  return { saves, spoken, events, outcome };
}
test("Confirmed corrections affect only the intended set. Existing and skipped rows stay intact", async () => {
  const result = await conversation({
    sets: [{ ...set, kg: 3 }, set, set, set],
    drafts: [
      { kind: "skip" },
      { ...proposal, kg: 12 },
      proposal,
      { kind: "stop" },
    ],
    answers: ["No, actually 12.5 kilos effort 8", "yes"],
  });
  assert.deepEqual(result.saves, [{ i: 2, kg: 12.5, effort: 8 }]);
  assert.match(result.spoken[0], /Set 2/);
  assert.match(result.spoken[2], /12 kilograms/);
  assert.match(result.spoken[3], /12.5 kilograms/);
  assert.match(result.spoken[4], /^Saved. Set 4/);
  assert.deepEqual(result.events.slice(0, 4), [
    "speaking",
    "opening",
    "listening",
    "checking",
  ]);
});
test("Confirmation is a separate exact response. Silence, stale consent and interruption fail closed", async () => {
  for (const answer of [
    "no",
    "stop",
    "yes?",
    "maybe",
    "not now",
    "అవును కానీ ఆపండి",
    "mute",
    "pause",
    "yes, but change that",
  ]) {
    const r = await conversation({
      answers: [answer, "yes"],
      drafts: [proposal, { kind: "unclear" }],
    });
    assert.deepEqual(r.saves, []);
  }
  assert.deepEqual((await conversation({ silent: true })).saves, []);
  assert.deepEqual(
    (await conversation({ drafts: [{ kind: "unclear" }, { kind: "unclear" }] }))
      .saves,
    [],
  );
  assert.match((await conversation({ fail: true })).outcome, /Couldn’t save/);
  await assert.rejects(conversation({ abort: true }), { name: "AbortError" });
});
test("Every coaching locale reads both proposed values before accepting", async () => {
  for (const lang of Object.keys(languages)) {
    const r = await conversation({
      lang,
      answers: [lang === "te-IN" ? "అవును" : "yes"],
    });
    assert.match(r.spoken[1], /12\.5.*8/);
    assert.deepEqual(r.saves, [{ i: 0, kg: 12.5, effort: 8 }]);
  }
});
