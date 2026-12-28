import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { languages, moves, validPlan } from "./src/domain.ts";
import { decimalDigits } from "./coach.mjs";

// Only the confirmed sequence and counts leave this device. Never translate a
// model's description of a plan which the local time check may have changed.
export function instructions(plan) {
  const sequence = plan.items
    .map(
      ({ id, reps }) =>
        `Do ${reps} ${reps === 1 ? "rep" : "reps"} of ${moves[id].name.toLowerCase()}.`,
    )
    .join(" ");
  return [
    plan.rounds > 1 ? `Do ${plan.rounds} rounds.` : "",
    sequence,
    plan.items.length * plan.rounds > 1
      ? "Rest for 30 seconds between sets."
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export const scripts = {
  "te-IN": /\p{Script=Telugu}/u,
  "hi-IN": /\p{Script=Devanagari}/u,
  "mr-IN": /\p{Script=Devanagari}/u,
  "ta-IN": /\p{Script=Tamil}/u,
  "kn-IN": /\p{Script=Kannada}/u,
  "bn-IN": /\p{Script=Bengali}/u,
  "gu-IN": /\p{Script=Gujarati}/u,
  "ml-IN": /\p{Script=Malayalam}/u,
  "pa-IN": /\p{Script=Gurmukhi}/u,
  "od-IN": /\p{Script=Oriya}/u,
};

// Mayura can read "reps" as "representatives", especially in a
// short sentence with no exercise name. Supply unambiguous workout language.
export const workoutTerms = (input) =>
  input
    .replace("Those reps count too.", "Every exercise repetition counts.")
    .replace(/\breps?\b/g, (m) =>
      m === "rep" ? "exercise repetition" : "exercise repetitions",
    );

let illustrations;
function guide({ name, mistake }) {
  if (typeof name !== "string" || typeof mistake !== "string") return;
  if (!illustrations) {
    const file = readFileSync(
      new URL("./public/library/catalog.bin", import.meta.url),
    );
    illustrations = new Map(
      JSON.parse(gunzipSync(file)).entries.map((e) => [e.name, e.error]),
    );
  }
  if (illustrations.get(name) !== mistake) return;
  return (
    name +
    ". Compare both demonstrations. In the example of a common mistake, " +
    mistake.charAt(0).toLowerCase() +
    mistake.slice(1) +
    "."
  );
}

export function addPreview(app, client, opts) {
  app.post("/api/preview", async (req, res) => {
    const { plan, lang } = req.body || {};
    const study = req.body?.kind === "illustration";
    const guideText = study ? guide(req.body) : undefined;
    if (
      (study ? !guideText : !validPlan(plan)) ||
      typeof lang !== "string" ||
      !Object.hasOwn(languages, lang)
    )
      return res.status(400).json({ error: "Check the routine and language." });
    const input = study ? guideText : instructions(plan);
    if (lang === "en-IN") return res.json({ text: input });
    const numbers = (s) =>
      decimalDigits(s)
        .match(/\p{Nd}+/gu)
        ?.join(",");
    // Some translations spell out individual numbers even with international
    // numerals requested. Try the alternate translator before showing an error.
    for (const model of ["mayura:v1", "sarvam-translate:v1"]) {
      const result = await client.text.translate(
        {
          model,
          input,
          source_language_code: "en-IN",
          target_language_code: lang,
          mode: "formal",
          numerals_format: "international",
        },
        opts,
      );
      if (typeof result?.translated_text !== "string") continue;
      const text = result.translated_text.trim();
      if (
        text &&
        text.length <= 650 &&
        (!study || scripts[lang]?.test(text)) &&
        !text.includes("ప్రతినిధ") &&
        numbers(text) === numbers(input)
      )
        return res.json({ text });
    }
    return res.status(502).json({
      error: "Couldn’t verify the translated counts. Follow the exercise list.",
    });
  });
}
