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

export function addPreview(app, client, opts) {
  app.post("/api/preview", async (req, res) => {
    const { plan, lang } = req.body || {};
    if (
      !validPlan(plan) ||
      typeof lang !== "string" ||
      !Object.hasOwn(languages, lang)
    )
      return res.status(400).json({ error: "Check the routine and language." });
    const input = instructions(plan);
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
      if (text && text.length <= 650 && numbers(text) === numbers(input))
        return res.json({ text });
    }
    return res.status(502).json({
      error: "Couldn’t verify the translated counts. Follow the exercise list.",
    });
  });
}
