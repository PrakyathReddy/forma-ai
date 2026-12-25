import express from "express";
import { SarvamAIClient } from "sarvamai";
import { moves, languages, validPlan, fitTime } from "./src/domain.ts";

const app = express();
const client = process.env.SARVAM_API_KEY?.trim()
  ? new SarvamAIClient({
      apiSubscriptionKey: process.env.SARVAM_API_KEY.trim(),
    })
  : null;
const opts = { timeoutInSeconds: 24, maxRetries: 0 };
const port = Number(process.env.PORT || 5180);
const production = process.argv.includes("--production");
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set("Permissions-Policy", "camera=(self), microphone=(self)");
  if (!["127.0.0.1", "localhost", "[::1]"].includes(req.hostname))
    return res.sendStatus(403);
  next();
});
let budget = 60;
setInterval(() => (budget = 60), 60000).unref();
app.use(
  "/api",
  (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (
      req.method !== "POST" ||
      req.get("x-forma") !== "1" ||
      (req.get("origin") && req.get("origin") !== "http://" + req.get("host"))
    )
      return res.sendStatus(403);
    if (!client)
      return res
        .status(503)
        .json({
          error: "Coach offline. Add SARVAM_API_KEY to .env and restart Forma.",
        });
    if (--budget < 0)
      return res
        .status(429)
        .json({ error: "Take a short break and try again in a minute." });
    next();
  },
  express.json({ limit: "12kb" }),
);

app.post(
  "/api/listen",
  express.raw({ type: "audio/*", limit: "3mb" }),
  async (req, res) => {
    const mime = req.get("content-type")?.split(";")[0];
    if (
      !["audio/mp4", "audio/webm", "audio/ogg", "audio/wav"].includes(mime) ||
      !Buffer.isBuffer(req.body) ||
      !req.body.length
    )
      return res
        .status(400)
        .json({ error: "Please record a short voice request." });
    const audio = new File([req.body], "voice." + mime.split("/")[1], {
      type: mime,
    });
    const result = await client.speechToText.transcribe(
      { file: audio, model: "saaras:v4", mode: "transcribe" },
      opts,
    );
    res.json({ text: result.transcript.trim() });
  },
);
app.post("/api/speak", async (req, res) => {
  const { text, lang } = req.body || {};
  if (
    !Object.hasOwn(languages, lang) ||
    typeof text !== "string" ||
    !text.trim() ||
    text.length > 650
  )
    return res.sendStatus(400);
  const result = await client.textToSpeech.convert(
    { text, language_code: lang, model: "bulbul:v4-flash" },
    opts,
  );
  res.type("audio/wav").send(Buffer.from(result.audios[0], "base64"));
});
const menu = moves.map((m, id) => ({ id, name: m.name, tip: m.tip }));
app.post("/api/coach", async (req, res) => {
  const { text, lang, plan, summary } = req.body || {};
  if (
    !validPlan(plan) ||
    !Object.hasOwn(languages, lang) ||
    typeof text !== "string" ||
    !text.trim() ||
    text.length > 550 ||
    (summary != null && (typeof summary !== "string" || summary.length > 220))
  )
    return res.status(400).json({ error: "Try a shorter workout request." });
  const prompt = `You are Forma, a concise, friendly fitness coach. Reply in ${languages[lang]} (${lang}), in its native script. Return ONLY JSON: {"reply":"one or two spoken sentences, max 260 characters","targetMinutes":null,"plan":null}. No markdown. Help with bodyweight exercise, technique or a workout recap only. Never diagnose or prescribe treatment. For pain advise stopping and seeking professional guidance. No invented results.
 If asked to plan or change a workout, put a complete routine in plan as {"title":"short title up to 24 characters","rounds":1,"items":[{"id":0,"reps":8}]}. Only use these moves: ${JSON.stringify(menu)}. Choose 1-6 different ids, 1-4 rounds, 1-30 reps each. Allow about 4 seconds per rep and 30 seconds rest between sets. Set targetMinutes to the requested number of minutes as an integer (null when unspecified). Do not include time in the title. Fit the requested time and preferences. If impossible explain the closest option. Otherwise keep plan null. Current routine: ${JSON.stringify(plan)}.`;
  const result = await client.chat.completions(
    {
      model: "sarvam-105b-conversations",
      messages: [
        { role: "system", content: prompt },
        {
          role: "user",
          content: JSON.stringify({ request: text, completedSession: summary }),
        },
      ],
      temperature: 0.25,
      max_tokens: 520,
    },
    opts,
  );
  const raw = result.choices[0].message.content;
  let answer;
  try {
    answer = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
  } catch {}
  if (
    typeof answer?.reply !== "string" ||
    !answer.reply.trim() ||
    answer.reply.length > 650 ||
    (answer.plan && !validPlan(answer.plan))
  )
    return res
      .status(502)
      .json({
        error: "The coach could not format that response. Please try again.",
      });
  res.json({
    reply: answer.reply,
    plan: answer.plan ? fitTime(answer.plan, answer.targetMinutes) : null,
  });
});
app.use("/api", (err, req, res, next) => {
  const status = err.statusCode || err.status;
  const error =
    status === 429
      ? "Sarvam is busy. Try again shortly."
      : status === 401 || status === 403
        ? "Check the Sarvam key and account access."
        : status === 413
          ? "Try a shorter recording."
          : "Could not reach the coach. Please try again.";
  console.warn(req.path, "request failed", Number(status) || "upstream");
  res.status(502).json({ error });
});
if (production) app.use(express.static("dist"));
else {
  const { createServer } = await import("vite");
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false },
    appType: "spa",
  });
  app.use(vite.middlewares);
}
app.listen(port, "127.0.0.1", () =>
  console.log("Forma AI · http://127.0.0.1:" + port),
);
