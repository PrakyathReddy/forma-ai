// Paid opt-in smoke test. Only synthetic prompts leave this machine.
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import { SarvamAIClient } from "sarvamai";
import { addDictate } from "../dictate.mjs";
const key = process.env.SARVAM_API_KEY?.trim();
if (!key) throw Error("No configured key. Skipping Dictate.");
const client = new SarvamAIClient({ apiSubscriptionKey: key });
const app = express();
const opts = { timeoutInSeconds: 24, maxRetries: 0 };
addDictate(app, client, opts);
app.use((error, _req, res, _next) => {
  console.warn(
    "Dictate provider status",
    Number(error.statusCode) || "unknown",
  );
  res.sendStatus(502);
});
const server = app.listen(0, "127.0.0.1");
try {
  await once(server, "listening");
  for (const [language_code, text, kg, effort] of [
    [
      "en-IN",
      "Twelve kilos. Actually, twelve and a half. Effort was eight out of ten.",
      12.5,
      8,
    ],
    ["te-IN", "పది కిలోలు. ఎఫర్ట్ ఎనిమిది.", 10, 8],
    ["en-IN", "Zero kilograms. Effort was seven.", 0, 7],
  ]) {
    let source;
    try {
      source = await client.textToSpeech.convert(
        { text, language_code, model: "bulbul:v4-flash" },
        opts,
      );
    } catch (err) {
      throw Error(
        "Sample speech failed. Provider status " +
          (Number(err.statusCode) || "unknown"),
      );
    }
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/dictate",
      {
        method: "POST",
        headers: { "Content-Type": "audio/wav" },
        body: Buffer.from(source.audios[0], "base64"),
      },
    );
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { kind: "proposal", kg, effort });
    console.log(
      "Synthetic Dictate proposal verified",
      language_code,
      kg,
      "kg, effort",
      effort,
    );
  }
} finally {
  server.close();
}
