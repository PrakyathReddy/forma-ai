import assert from "node:assert/strict";
import test from "node:test";
import { createHandler } from "../hosting/handler.mjs";
import { languages, moves } from "../src/domain.ts";
import { dayOf } from "../src/memory.ts";
import { progressDays } from "../src/progress.ts";
import {
  reviewOptions,
  reviewText,
  validWeekly,
  weeklyInput,
} from "../src/weekly.ts";

const stamp = (offset) => new Date(2026, 11, 25 + offset, 12).getTime();
const log = (offset, reps, id, complete = true) => ({
  sessionId: "private-" + id,
  date: stamp(offset),
  title: "Private note",
  reps,
  complete,
  sets: 1,
  seconds: 40,
  camera: reps,
  exerciseReps: { [0]: reps },
  training: [
    {
      id: 0,
      camera: reps,
      reps,
      target: reps,
      kg: 42,
      effort: 6,
      form: { score: 99 },
    },
  ],
});
const makeInput = (logs, lang = "en-IN") =>
  weeklyInput(progressDays(logs, dayOf(stamp(0)), 14, stamp(0)), lang);
const data = makeInput([log(0, 8, 1), log(-6, 4, 2, false), log(-7, 5, 3)]);
const good = { primary: 2, supporting: 0 };

async function review(input, output = good, translate) {
  const calls = [];
  const handle = createHandler(async () => ({
    chat: {
      async completions(params) {
        calls.push(params);
        return {
          choices: [
            {
              message: {
                content:
                  typeof output === "string" ? output : JSON.stringify(output),
              },
            },
          ],
        };
      },
    },
    text: {
      async translate(params) {
        calls.push(params);
        return { translated_text: translate?.(params.input) };
      },
    },
  }));
  const response = await handle({
    version: "2.0",
    rawPath: "/api/coach",
    requestContext: { http: { method: "POST" } },
    headers: {
      "x-forma": "1",
      origin: "https://forma.beyondmatter.ai",
      "content-type": "application/json",
    },
    body: JSON.stringify(input),
  });
  assert.equal(response.headers["cache-control"], "no-store");
  return {
    status: response.statusCode,
    body: JSON.parse(response.body),
    calls,
  };
}

test("weekly reviews use two adjacent calendar weeks through today and count partial work once", () => {
  const input = makeInput([
    log(-6, 4, 2, false),
    log(-7, 5, 3),
    log(-6, 4, 2, false),
    log(0, 8, 1),
    log(-14, 1, 4),
    log(1, 2, 5),
    { ...log(0, 2, 6), date: stamp(0) + 1 },
  ]);
  assert.deepEqual(input, data);
  assert.deepEqual(input.current, {
    days: 2,
    sessions: 2,
    complete: 1,
    reps: 12,
  });
  assert.deepEqual(input.previous, {
    days: 1,
    sessions: 1,
    complete: 1,
    reps: 5,
  });
  assert.equal(input.exerciseReps[0], 12);
  assert.equal(validWeekly(input), true);
  assert.doesNotMatch(
    JSON.stringify(input),
    /private|training|form|kg|score|effort|date|camera|title|sessionId/i,
  );
});

test("empty weeks, out-of-range totals and unapproved fields never enter the model", async () => {
  for (const change of [
    makeInput([]),
    { lang: "other" },
    { lang: ["en-IN"] },
    { notes: "private" },
    { previous: null },
    { current: { ...data.current, kg: 35 } },
    { current: { ...data.current, complete: 3 } },
    { current: { ...data.current, days: 3 } },
    { current: { ...data.current, reps: 1 } },
    { current: { ...data.current, days: 0 } },
    { previous: { ...data.previous, reps: 0.1 } },
    { exerciseReps: [] },
    { exerciseReps: [13, ...data.exerciseReps.slice(1)] },
    { exerciseReps: [12, 1, ...data.exerciseReps.slice(2)] },
    { exerciseReps: [null, ...data.exerciseReps.slice(1)] },
  ]) {
    const result = await review({ ...data, ...change });
    assert.equal(result.status, 400);
    assert.equal(result.calls.length, 0);
  }
});

test("incomplete breakdowns never produce a strongest movement or a false variety count", () => {
  const first = makeInput([
    log(0, 8, 1),
    { ...log(-3, 7, 2), exerciseReps: undefined },
  ]);
  assert.equal(validWeekly(first), true);
  const facts = reviewOptions(first)
    .map((o) => o.fact)
    .join(" ");
  assert.ok(!facts.includes(moves[0].name));
  assert.doesNotMatch(facts, /covered|0 reps/);
  assert.match(facts, /no logged sessions/);
});

test("only available evidence is selectable and no generated prose or plan can leak into the review", async () => {
  const response = await review(data, {
    ...good,
    reply: "invented 999kg",
    plan: {},
    note: "private",
  });
  assert.equal(response.status, 200);
  assert.equal(response.calls.length, 1);
  assert.equal(response.calls[0].model, "sarvam-105b-conversations");
  assert.doesNotMatch(
    JSON.stringify(response.calls),
    /private|sessionId|score|effort\":|kg|date|training|camera/i,
  );
  assert.equal(response.body.reply, reviewText(data, 2, 0));
  assert.match(response.body.reply, /12 reps/);
  assert.match(response.body.reply, /1 session was logged as partial/);
  assert.doesNotMatch(
    JSON.stringify(response.body),
    /invented|999|private|plan"/,
  );
  for (const invalid of [
    null,
    {},
    "Bad reply",
    { ...good, primary: 2.1 },
    { ...good, primary: "2" },
    { ...good, primary: 0 },
    { ...good, supporting: 55 },
  ]) {
    const result = await review(data, invalid);
    assert.equal(result.status, 502);
    assert.equal(result.body.reply, undefined);
  }
});

test("weekly translations check all native scripts and counts, reverting to checked English on error", async () => {
  for (const lang of Object.keys(languages).filter((l) => l !== "en-IN")) {
    const { status, body, calls } = await review(
      { ...data, lang },
      good,
      () => languages[lang] + " 12 2 1",
    );
    assert.equal(status, 200);
    assert.equal(calls[1].target_language_code, lang);
    assert.equal(body.lang, lang);
  }
  const native = await review(
    { ...data, lang: "te-IN" },
    good,
    () => "వ్యాయామం ౧౨ ౨ ౧",
  );
  assert.equal(native.body.lang, "te-IN");
  for (const render of [
    () => "తెలుగు 1 2 12",
    () => "తెలుగు 12 2 1 ౩",
    () => "English 12 2 1",
    () => {
      throw Error("private");
    },
  ]) {
    const { body, status } = await review(
      { ...data, lang: "te-IN" },
      good,
      render,
    );
    assert.equal(status, 200);
    assert.equal(body.lang, "en-IN");
    assert.equal(body.reply, reviewText(data, 2, 0));
  }
});

test("Mayura receives explicit exercise terms and a known mistranslation never becomes audio", async () => {
  const { body, calls } = await review(
    { ...data, lang: "te-IN" },
    good,
    () => "ప్రతినిధుల సంఖ్య 12 2 1",
  );
  assert.match(calls[1].input, /exercise repetitions/);
  assert.doesNotMatch(calls[1].input, /\breps?\b/i);
  assert.equal(body.lang, "en-IN");
});
