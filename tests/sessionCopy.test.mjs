import { test } from "node:test";
import assert from "node:assert/strict";
import { languages, moves } from "../src/domain.ts";
import { cues, feedback } from "../src/sessionCopy.ts";

test("each coaching language covers every movement and feedback type", () => {
  const all = Object.keys(languages);
  assert.equal(all.filter((k) => k !== "en-IN").length, 10);
  for (const lang of all) {
    assert.equal(cues[lang].length, moves.length);
    assert.deepEqual(Object.keys(feedback[lang]).sort(), [
      "fast",
      "pace",
      "range",
    ]);
    for (const line of [...cues[lang], ...Object.values(feedback[lang])]) {
      assert.ok(line.trim() && line.length <= 650);
      if (lang !== "en-IN") assert.match(line, /[^\x00-\x7F]/u);
    }
  }
});
