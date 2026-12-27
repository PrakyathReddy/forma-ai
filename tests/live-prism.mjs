// Optional paid smoke test. Runs two synthetic text replies through the real
// adjustment route with Prism enabled and no 105B fallback calls.
// node --env-file=.env tests/live-prism.mjs
import assert from "node:assert/strict";
import { SarvamAIClient } from "sarvamai";
import { addAdjustment } from "../adjust.mjs";

const apiSubscriptionKey = process.env.SARVAM_API_KEY?.trim();
assert.ok(apiSubscriptionKey, "Set SARVAM_API_KEY before this test.");
const client = new SarvamAIClient({ apiSubscriptionKey });
let adjust;
addAdjustment(
  { post: (_, handler) => (adjust = handler) },
  {
    decisions: client.decisions,
    chat: {
      completions() {
        assert.fail(
          "Prism did not route this reply. No fallback call was made.",
        );
      },
    },
  },
  {},
);

const prior = { seconds: 90, quiet: false, standing: false, avoid: [2] };
for (const [lang, text, expected] of [
  ["te-IN", "ఈ రోజుకి ఇంతే చాలు.", "stop"],
  ["en-IN", "I'd like a breather before the next set.", "rest"],
]) {
  const body = { text, lang, handsFree: true, currentId: 0, prior };
  let result;
  await adjust({ body }, { json: (reply) => (result = reply) });
  assert.equal(result.source, "prism");
  assert.equal(result.kind, expected);
  assert.deepEqual(result.limits, prior);
  assert.equal(result.timed, false);
  assert.ok(!("breakSeconds" in result));
  console.log(lang, "→ Sarvam Prism →", expected, "· limits preserved");
}
