import { scripts, workoutTerms } from "./preview.mjs";
import { decimalDigits } from "./coach.mjs";
import { reviewOptions, reviewText, validWeekly } from "./src/weekly.ts";

// Keep free-form model output out of the review, including TTS. Sarvam ranks
// concrete evidence and the next action tied to it, with no write access.
function completion(input) {
  return {
    model: "sarvam-105b-conversations",
    temperature: 0.1,
    max_tokens: 128,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content: `You are Forma's weekly workout coach. Pick the single most helpful focus for this trainee's next session from the supplied options. Choose a primary observation for its action and a different supporting observation for context. We show the supporting fact, the primary fact, then only the primary action. Prefer specific observations over general totals. Avoid repeating the same metric. Value partial sessions and consistency. Fewer recorded reps do not prove loss of strength. Output only JSON {"primary":0,"supporting":1} with the two selected integer ids.`,
      },
      {
        role: "user",
        content: JSON.stringify({
          current: input.current,
          previous: input.previous,
          options: reviewOptions(input).map((option, id) => ({
            id,
            ...option,
          })),
        }),
      },
    ],
  };
}

function selection(input, raw) {
  if (typeof raw !== "string") return null;
  try {
    const { primary, supporting } = JSON.parse(raw);
    const text = reviewText(input, primary, supporting);
    return text && { primary, supporting, text };
  } catch {
    return null;
  }
}

const counts = (s) =>
  decimalDigits(s)
    .match(/\p{Nd}+/gu)
    ?.join("/") ?? "";
async function localize(source, lang, client, opts) {
  // A failed translation must never discard an otherwise valid review or
  // silently switch the speech language.
  try {
    const result = await client.text.translate(
      {
        model: "mayura:v1",
        input: workoutTerms(source),
        source_language_code: "en-IN",
        target_language_code: lang,
        mode: "formal",
        numerals_format: "international",
      },
      opts,
    );
    const text = result.translated_text.trim();
    if (
      text.length <= 650 &&
      scripts[lang]?.test(text) &&
      !text.includes("ప్రతినిధ") &&
      counts(text) === counts(source)
    )
      return text;
  } catch {
    // Return the checked English copy if translation is unavailable.
  }
  return null;
}

export async function weeklyReview(req, res, client, opts) {
  const input = req.body;
  if (!validWeekly(input))
    return res
      .status(400)
      .json({ error: "Check your weekly totals and language." });
  const result = await client.chat.completions(completion(input), opts);
  const choice = selection(input, result.choices?.[0]?.message?.content);
  if (!choice)
    return res
      .status(502)
      .json({ error: "Couldn’t verify the weekly review." });
  const translation =
    input.lang !== "en-IN" &&
    (await localize(choice.text, input.lang, client, opts));
  return res.json({
    kind: "weekly",
    primary: choice.primary,
    supporting: choice.supporting,
    lang: translation ? input.lang : "en-IN",
    reply: translation || choice.text,
  });
}
