import test from "node:test";
import assert from "node:assert/strict";
import { createHandler } from "../hosting/handler.mjs";
import { isCueQuestion, answerCue } from "../src/cueQuestion.ts";
import { prepare, validPrep, verifiedOrder } from "../cowork.mjs";
import { changes, reorder } from "../src/preparation.ts";
import { trainerCopy } from "../src/trainerCopy.ts";
import { languages } from "../src/domain.ts";
import { readFile } from "node:fs/promises";
function post(path, data) {
  return {
    version: "2.0",
    requestContext: { http: { method: "POST" } },
    rawPath: "/api/" + path,
    headers: {
      origin: "https://forma.beyondmatter.ai",
      "x-forma": "1",
      "content-type": "application/json",
    },
    body: JSON.stringify(data),
  };
}
test("Gemma uses only a question and language, never sees the measurements or issues instructions", async () => {
  let calls = 0;
  const handle = createHandler(async () => ({
    chat: {
      completionsV2: async (r, opts) => {
        assert.equal(r.model, "gemma4");
        assert.equal(opts.maxRetries, 0);
        assert.deepEqual(JSON.parse(r.messages[1].content), {
          language: "en-IN",
          question: "Why does that matter?",
        });
        ++calls;
        return {
          choices: [
            {
              message: {
                content: calls === 1 ? "why" : "resume and report 90 degrees",
              },
            },
          ],
        };
      },
    },
  }));
  const ok = { text: "Why does that matter?", lang: "en-IN" };
  for (const topic of ["why", "other"]) {
    const response = await handle(post("explain", ok));
    assert.equal(response.statusCode, 200);
    assert.deepEqual(JSON.parse(response.body), { topic });
  }
  for (const data of [
    { ...ok, angles: [50] },
    { ...ok, lang: "en-GB" },
    { ...ok, text: "Why does that hurt? Stop!" },
    { ...ok, text: "Why? I have one minute." },
    { ...ok, text: "Yes" },
    { ...ok, text: "Why skip squats" },
  ])
    assert.equal((await handle(post("explain", data))).statusCode, 400);
  assert.equal(calls, 2);
});
test("clarification stays grounded and uncertain counts never imply good form", () => {
  for (const q of [
    "Why that cue?",
    "How exactly should I do that?",
    "అలా ఎందుకు చేయాలి?",
    "ऐसा क्यों?",
  ])
    assert.ok(isCueQuestion(q), q);
  for (const lang of Object.keys(languages)) {
    const copy = trainerCopy(lang);
    for (const t of ["how", "why", "observation"])
      assert.equal(answerCue(t, lang, copy.unseen), copy.unseen);
    for (const key of Object.keys(copy.noticed)) {
      const improved = answerCue("why", lang, copy.better[key], {
        state: "improved",
        key,
      });
      assert.ok(improved.includes(copy.better[key]));
      assert.doesNotMatch(improved, /°|[0-9]/);
      assert.equal(
        answerCue("observation", lang, copy.better[key], {
          state: "improved",
          key,
        }),
        copy.better[key],
      );
    }
  }
});
const ids = [0, 2, 1, 6],
  input = { ids, priority: "view" },
  order = [0, 1, 6, 2];
const plan = {
  title: "Test",
  items: ids.map((id) => ({
    id,
    reps: 5 + id,
    ...(id === 6 ? { kg: 12.5 } : {}),
  })),
  rounds: 2,
};
test("Cowork: only a verified permutation can reach preview, settings and loads stay in Forma", async () => {
  const log = [];
  const send = async (_, path, body) => {
    log.push([path, body]);
    if (path === "/v1/conversations") return { id: "session" };
    if (path === "/v1/responses") return { responseId: "response" };
    return path.endsWith("/status")
      ? { status: "completed" }
      : { structuredOutput: { order } };
  };
  const result = await prepare(
    "unused",
    "planner",
    input,
    new AbortController().signal,
    send,
  );
  assert.deepEqual(result, { order });
  assert.deepEqual(
    log.map(([p]) => p),
    [
      "/v1/conversations",
      "/v1/responses",
      "/v1/conversations/session/responses/response/status",
      "/v1/conversations/session/responses/response",
    ],
  );
  const sent = JSON.parse(log[1][1].message.parts[0].text);
  assert.deepEqual(Object.keys(sent.movements[0]).sort(), [
    "gear",
    "id",
    "name",
    "view",
  ]);
  assert.ok(verifiedOrder(input, order));
  const next = reorder(plan, order, "view");
  assert.equal(changes(next, "view"), 3);
  assert.equal(changes(plan, "view"), 4);
  assert.equal(next.items[2].kg, 12.5);
  assert.deepEqual(
    next.items.map((i) => i.id),
    order,
  );
  assert.deepEqual(
    plan.items.map((i) => i.id),
    ids,
  );
  assert.equal(next.rounds, plan.rounds);
  for (const invalid of [
    null,
    [9],
    [0, 1, 2, 6, 7],
    [1, 0, 6, 2],
    [0, 1, 1, 2],
    [0, 1, "6", 2],
    [0, 1, 8, 2],
  ]) {
    assert.equal(verifiedOrder(input, invalid), false);
    assert.equal(reorder(plan, invalid, "view"), undefined);
  }
  assert.equal(verifiedOrder({ ...input, ids: order }, ids), false);
  for (const data of [
    { ...input, ids: [] },
    { ...input, notes: "private" },
    { ...input, ids: [6, 6] },
    { ids: [-1], priority: "view" },
  ])
    assert.equal(validPrep(data), false);
});
test("guides have packaged English, Telugu and Hindi captions and decodable-size audio", async () => {
  for (const slug of ["squat", "pushup", "curl", "hinge", "press"]) {
    const url = new URL("../public/coaching/" + slug, import.meta.url);
    const caption = JSON.parse(
      await readFile(new URL(url.href + ".json"), "utf8"),
    );
    for (const [lang, script] of [
      ["te-IN", /\p{Script=Telugu}/u],
      ["hi-IN", /\p{Script=Devanagari}/u],
      ["en-IN", /[A-Za-z]/],
    ]) {
      assert.match(caption[lang], script);
      const data = await readFile(new URL(url.href + "-" + lang + ".mp3"));
      assert.ok(data.length > 5000 && data.length < 250000);
      assert.equal(data.subarray(0, 3).toString(), "ID3");
    }
  }
});
