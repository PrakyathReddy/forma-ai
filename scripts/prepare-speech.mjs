// Run with node --env-file=.env scripts/prepare-speech.mjs. Uses Bulbul credits.
import { SarvamAIClient } from "sarvamai";
import { coachVoice } from "../coach-voice.mjs";
import { changeCue } from "../src/changeCopy.ts";
import { handTestReps } from "../src/domain.ts";
import { handCoaching } from "../src/handCoaching.ts";
const client = new SarvamAIClient({
  apiSubscriptionKey: process.env.SARVAM_API_KEY?.trim(),
});
// Only fixed coaching text belongs in this directory.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { trainerCopy } from "../src/trainerCopy.ts";
import { handWelcome } from "../src/handWelcome.ts";
import { liveAnswer } from "../src/liveQuestions.ts";
import { initial } from "../src/domain.ts";
import { startWorkout } from "../src/workout.ts";
import { prompts } from "../src/voicePrompts.ts";
import { createHash } from "node:crypto";
const dir = new URL("../hosting/speech/", import.meta.url);
await mkdir(dir, { recursive: true });
const manifest = {};
import { voices, clipKey } from "../src/coachVoices.ts";
const prior = JSON.parse(
  await readFile(new URL("index.json", dir), "utf8").catch(() => "{}"),
);
for (const lang of Object.keys(handWelcome)) {
  const p = prompts(lang);
  const lines = ["en-IN", "te-IN"].includes(lang)
    ? [
        p.begin,
        p.handStart(handTestReps),
        p.handContinue(2, handTestReps - 2),
        p.handAgain(handTestReps),
        p.manual,
        p.question("ready", startWorkout(initial)),
        ...Object.values(trainerCopy(lang).fix),
        ...Object.values(trainerCopy(lang).better),
        ...["lower", "slowReturn", "return", "smooth", "torso", "elbow"].map(
          (key) => changeCue(lang, key),
        ),
        // Fixed vocabulary only. The device chooses the actual remaining count.
        ...Array.from({ length: 12 }, (_, i) =>
          trainerCopy(lang).remaining(i + 1),
        ),
      ]
    : [];
  lines.push(
    handWelcome[lang],
    p.clarify,
    ...Object.values(handCoaching[lang]),
  );
  for (const [voice, speaker] of Object.entries(voices)) {
    const selected =
      voice === "Shubh"
        ? lines
        : [
            handWelcome[lang],
            ...(["en-IN", "te-IN"].includes(lang)
              ? Object.values(handCoaching[lang])
              : []),
            ...(lang === "en-IN"
              ? [
                  ...Object.values(trainerCopy(lang).fix),
                  ...Object.values(trainerCopy(lang).better),
                ]
              : []),
          ];
    // Public stock phrases only. Never record a real user's plan or history.
    if (lang === "en-IN") {
      for (const reps of [5, 8, 10, 12]) {
        const sample = startWorkout({
          title: "",
          rounds: 1,
          items: [{ id: 0, reps }],
        });
        selected.push(liveAnswer("next", sample, lang));
        for (let count = 0; count < reps; count++) {
          selected.push(liveAnswer("completed", { ...sample, count }, lang));
        }
      }
    }
    for (const text of new Set(selected)) {
      const key = clipKey(lang, text, voice);
      const cached = !process.argv.includes("--refresh") && prior[key];
      if (/^[a-f0-9]{64}\.wav$/.test(cached)) {
        const bytes = await readFile(new URL(cached, dir)).catch(() => null);
        if (
          bytes &&
          createHash("sha256").update(bytes).digest("hex") + ".wav" === cached
        ) {
          manifest[key] = cached;
          continue;
        }
      }
      const result = await client.textToSpeech.convert(
        { text, language_code: lang, ...coachVoice, speaker },
        { maxRetries: 2, timeoutInSeconds: 10 },
      );
      const wav = Buffer.from(result.audios[0], "base64");
      if (wav.toString("ascii", 0, 4) !== "RIFF" || wav.length < 1024)
        throw Error("Invalid speech");
      const name = createHash("sha256").update(wav).digest("hex") + ".wav";
      await writeFile(new URL(name, dir), wav);
      manifest[key] = name;
      console.log(voice, lang, lines.indexOf(text), wav.length);
    }
  }
}
await writeFile(
  new URL("index.json", dir),
  JSON.stringify(manifest, null, 2) + "\n",
);
