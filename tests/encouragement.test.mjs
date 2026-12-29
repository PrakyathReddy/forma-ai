import assert from "node:assert/strict";
import test from "node:test";
import { createHandler } from "../hosting/handler.mjs";

async function generate(output, options = {}) {
  const handle = createHandler(async () => ({
    chat: {
      async completions(request) {
        assert.equal(request.model, "sarvam-105b-conversations");
        assert.ok(!JSON.stringify(request).includes("private"));
        return { choices: [{ message: { content: JSON.stringify(output) } }] };
      },
    },
  }));
  const res = await handle({
    version: "2.0",
    rawPath: "/api/coach",
    requestContext: { http: { method: "POST" } },
    headers: {
      "x-forma": "1",
      origin: "https://forma.beyondmatter.ai",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      kind: "encouragement",
      lang: "en-IN",
      left: 2,
      notes: "private",
      ...options,
    }),
  });
  assert.equal(res.headers["cache-control"], "no-store");
  return res.statusCode === 200 ? JSON.parse(res.body) : res.statusCode;
}
test("generated encouragement keeps the model's words with the exact countdown", async () => {
  assert.deepEqual(
    await generate({ middle: "You've got this.", finish: "Two to go." }),
    { middle: "You've got this.", finish: "2 to go." },
  );
  assert.deepEqual(
    await generate(
      { finish: "ఇంకా 1 రెప్ మిగిలి ఉంది", middle: "Keep going." },
      { lang: "te-IN", left: 1 },
    ),
    { finish: "ఇంకా 1 రెప్ మిగిలి ఉంది" },
  );
});
test("skip unsupported assessments, wrong totals, completed counts and requests for extras", async () => {
  for (const finish of [
    "1 left",
    "2 done",
    "2 extra reps",
    "Only 12 more",
    "2 left, then one more",
  ])
    assert.deepEqual(await generate({ middle: "Perfect form", finish }), {});
  assert.deepEqual(await generate({ middle: "Nice depth there" }), {});
  assert.deepEqual(
    await generate({ middle: "just a bit deeper now", finish: "2 reps more" }),
    {},
  );
  assert.equal(await generate({}, { left: 0 }), 400);
  assert.equal(await generate({}, { lang: "unknown" }), 400);
});
test("only a clear 30-second rest offer can be used for a movement check", async () => {
  assert.deepEqual(await generate({ break: "Want a 30 seconds break?" }), {
    break: "Want a 30-second break?",
  });
  for (const offer of [
    "Need a 90-second rest?",
    "Want to continue?",
    "Want a 30-second rest or another rep?",
    "You look tired. Need 30 seconds?",
  ])
    assert.deepEqual(await generate({ break: offer }), {});
});
