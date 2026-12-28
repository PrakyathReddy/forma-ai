import test from "node:test";
import assert from "node:assert/strict";
import { answerCue } from "../src/cueQuestion.ts";
import { trainerCopy } from "../src/trainerCopy.ts";
import { languages } from "../src/domain.ts";
import { localizedExplanation } from "../src/cueExplanations.ts";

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

const lifts = ["squat", "pushup", "curl", "hinge", "press"];
test("All 110 explanations are short, distinct spoken lines in the requested script", () => {
  assert.deepEqual(Object.keys(scripts).sort(), Object.keys(languages).sort());
  const spoken = new Set();
  for (const [lang, script] of Object.entries(scripts)) {
    const inScript = new RegExp(`^\\p{Script=${script}}$`, "u");
    for (const key of lifts) {
      for (const topic of ["why", "how"]) {
        const id = [lang, key, topic].join(" ");
        const line = localizedExplanation(lang, key, topic);
        assert.equal(line, line.trim(), id);
        assert.ok(line.length > 12 && line.length <= 180, id);
        assert.doesNotMatch(line, /[\p{N}%°{}\n]/u, id);
        assert.match(line, /^[^.।]+[.।](?: [^.।]+[.।])?$/u, id);
        const letters = line.match(/\p{L}/gu);
        assert.ok(
          letters?.length && letters.every((letter) => inScript.test(letter)),
          id,
        );
        assert.ok(!spoken.has(line), id);
        spoken.add(line);
      }
    }
  }
  assert.equal(spoken.size, 110);
});

test("Why includes the measured observation, how uses the example in the same language", () => {
  for (const lang of Object.keys(languages)) {
    const copy = trainerCopy(lang);
    for (const key of lifts) {
      for (const state of ["improved", "repeated"]) {
        const observed = (state === "improved" ? copy.better : copy.noticed)[
          key
        ];
        const context = { key, state };
        assert.equal(
          answerCue("why", lang, observed, context),
          observed + " " + localizedExplanation(lang, key, "why"),
        );
        assert.equal(
          answerCue("how", lang, observed, context),
          localizedExplanation(lang, key, "how"),
        );
      }
    }
  }
});

test("English follow-ups preserve the original spoken coaching lines", () => {
  const expected = {
    pushup: [
      "I compare your shoulder, hip and ankle. When your hips move before or after your shoulders, that line changes.",
      "Picture your shoulders and hips moving up and down as one piece.",
    ],
    squat: [
      "I compare your torso tilt as you rise. If your hips rise faster than your chest, you lean further forward.",
      "On the way up, imagine your chest and hips rising at the same speed.",
    ],
    curl: [
      "I compare your upper arm with your torso. When your elbow travels forward, the whole arm moves along with the forearm.",
      "Keep your elbow near your side and let your forearm do the moving.",
    ],
    hinge: [
      "I track how much your knees bend as your hips move back. A change in that bend changes the shape of the hinge.",
      "Keep a soft bend in your knees and try to hold that same bend as your hips move back.",
    ],
    press: [
      "I compare how far each elbow bends. When one arm straightens sooner, the two angles can differ.",
      "Think of both hands reaching the top together. Keep the movement comfortable.",
    ],
  };
  for (const key of lifts) {
    assert.deepEqual(
      ["why", "how"].map((topic) => localizedExplanation("en-IN", key, topic)),
      expected[key],
    );
  }
});
