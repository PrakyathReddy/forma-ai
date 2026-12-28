// Explicit regeneration uses Bulbul credits through the local server.
// Only fixed coaching text belongs in this directory.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { trainerCopy } from "../src/trainerCopy.ts";
import { handWelcome } from "../src/handWelcome.ts";
import { initial } from "../src/domain.ts";
import { startWorkout } from "../src/workout.ts";
import { prompts } from "../src/voicePrompts.ts";
import { createHash } from "node:crypto";
const dir = new URL("../hosting/speech/", import.meta.url);
await mkdir(dir, { recursive: true });
const manifest = {};
const prior = JSON.parse(
  await readFile(new URL("index.json", dir), "utf8").catch(() => "{}"),
);
for (const lang of Object.keys(handWelcome)) {
  const p = prompts(lang);
  const lines = ["en-IN", "te-IN"].includes(lang)
    ? [
        p.begin,
        p.handStart(3),
        p.handContinue(2, 1),
        p.handAgain(3),
        p.manual,
        p.question("ready", startWorkout(initial)),
        ...Object.values(trainerCopy(lang).fix),
        // Fixed vocabulary only. The device chooses the actual remaining count.
        ...Array.from({ length: 12 }, (_, i) =>
          trainerCopy(lang).remaining(i + 1),
        ),
      ]
    : [];
  lines.push(handWelcome[lang], p.clarify);
  for (const text of lines) {
    const key = lang + ":" + text;
    const cached = prior[key];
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
    const res = await fetch("http://127.0.0.1:5180/api/speak", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forma": "1",
        Origin: "http://127.0.0.1:5180",
      },
      body: JSON.stringify({ text, lang }),
    });
    if (!res.ok) throw Error("Speech request failed " + res.status);
    const wav = Buffer.from(await res.arrayBuffer());
    if (wav.toString("ascii", 0, 4) !== "RIFF" || wav.length < 1024)
      throw Error("Invalid speech");
    const name = createHash("sha256").update(wav).digest("hex") + ".wav";
    await writeFile(new URL(name, dir), wav);
    manifest[lang + ":" + text] = name;
    console.log(lang, lines.indexOf(text), wav.length);
  }
}
await writeFile(
  new URL("index.json", dir),
  JSON.stringify(manifest, null, 2) + "\n",
);
