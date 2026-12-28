import test from "node:test";
import assert from "node:assert/strict";
import { languages, moves } from "../src/domain.ts";
import { framingSpeech } from "../src/framingCopy.ts";

const scripts = {
  "en-IN": "Latin",
  "te-IN": "Telugu",
  "hi-IN": "Devanagari",
  "ta-IN": "Tamil",
  "kn-IN": "Kannada",
  "bn-IN": "Bengali",
  "mr-IN": "Devanagari",
  "gu-IN": "Gujarati",
  "ml-IN": "Malayalam",
  "pa-IN": "Gurmukhi",
  "od-IN": "Oriya",
};

test("every camera cue is a short spoken line in the selected script", () => {
  const issues =
    "empty back closer center side front legs arms knees upper feet start ready".split(
      " ",
    );
  for (const lang of Object.keys(languages)) {
    const script = new RegExp(`\\p{Script=${scripts[lang]}}`, "u");
    for (const [id, move] of moves.entries()) {
      const lines = issues.map((issue) => framingSpeech(lang, id, issue));
      assert.equal(new Set(lines).size, issues.length);
      for (const line of lines) {
        assert.ok(line.trim() === line && line.length <= 100, line);
        assert.match(line, script);
        assert.doesNotMatch(line, /undefined|null|[?]/);
        if (lang !== "en-IN") assert.doesNotMatch(line, /[a-z]/i);
      }
      const view = move.view === "Side" ? "side" : "front";
      assert.ok(
        framingSpeech(lang, id, "empty").endsWith(
          framingSpeech(lang, id, view),
        ),
      );
    }
  }
});

test("start cues distinguish standing, top plank, closed jacks and lowered arms", () => {
  for (const lang of Object.keys(languages)) {
    const start = (id) => framingSpeech(lang, id, "start");
    assert.equal(start(0), start(3));
    assert.equal(start(0), start(4));
    assert.equal(new Set([0, 1, 2, 5].map(start)).size, 4);
  }
});

test("camera start speech follows the movement family, including front presses", () => {
  for (const lang of Object.keys(languages)) {
    const byFamily = new Map();
    for (const [id, move] of moves.entries()) {
      const line = framingSpeech(lang, id, "start");
      if (byFamily.has(move.family))
        assert.equal(byFamily.get(move.family), line);
      byFamily.set(move.family, line);
    }
    assert.notEqual(byFamily.get("press"), byFamily.get("raise"));
    assert.notEqual(byFamily.get("row"), byFamily.get("curl"));
  }
});
