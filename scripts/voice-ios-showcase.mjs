// Deliberate, online asset refresh. No microphone, recordings, or workout history.
// node --env-file=.env scripts/voice-ios-showcase.mjs all
// Uses Sarvam credits. Keep the four transcripts and the audio together.
import { SarvamAIClient } from "sarvamai";
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { addAdjustment } from "../adjust.mjs";
import { evidenceQuestion } from "../src/evidenceVoice.ts";
import { voiceCommand } from "../src/voiceIntent.ts";

const voices = {
  coach: { language_code: "en-IN", speaker: "dev_en_conversational" },
  athlete: { language_code: "te-IN", speaker: "kavitha_te_conversation" },
};

const lines = new Map([
  ["welcome", ["coach", "Eight push-ups. I’ll watch your form."]],
  ["cue", ["coach", "Move your shoulders and hips together."]],
  ["why", ["athlete", "అలా ఎందుకు చెప్పావు?"]],
  [
    "evidence",
    [
      "coach",
      "On both reps, your body line shifted by twenty-four degrees. Watch the line from shoulder to ankle.",
    ],
  ],
  ["limit", ["athlete", "నాకు ఇంకో twenty seconds మాత్రమే ఉన్నాయి."]],
  [
    "offer",
    ["coach", "Two reps already count. Shall we finish with just one more?"],
  ],
  ["yes", ["athlete", "సరే."]],
  ["better", ["athlete", "ఈసారి better గా ఉందా?"]],
  [
    "progress",
    ["coach", "Your shoulders and hips moved more in sync that time."],
  ],
  ["finish", ["coach", "Three push-ups complete. That’s your shorter set."]],
]);
const options = { timeoutInSeconds: 24, maxRetries: 0 };
const folder = new URL("../ios/Forma/ShowcaseAudio/", import.meta.url);

function transcode(input, ...args) {
  return execFileSync(
    "ffmpeg",
    ["-loglevel", "error", "-i", "pipe:0", "-ac", "1", ...args, "pipe:1"],
    { input },
  );
}

// Run the same route and local guardrails as the web coach without
// binding a server port or calling Forma's public deployment.
async function timeBudget(client, text) {
  let handler, reply;
  addAdjustment(
    {
      post(path, route) {
        if (path === "/api/adjust") handler = route;
      },
    },
    client,
    options,
  );
  const body = {
    text,
    lang: "en-IN",
    currentId: 1,
    handsFree: true,
    prior: { seconds: 900, quiet: false, standing: false, avoid: [] },
  };
  await handler(
    { body },
    {
      status() {
        throw Error();
      },
      json(value) {
        reply = value;
      },
    },
  );
  if (
    reply?.kind !== "adjust" ||
    !reply.timed ||
    reply.breakSeconds ||
    reply.limits?.seconds !== 20 ||
    reply.limits.quiet ||
    reply.limits.standing ||
    reply.limits.avoid.length
  )
    throw Error();
  return reply.limits.seconds;
}

async function render(client, role, text) {
  const result = await client.textToSpeech.convert(
    {
      ...voices[role],
      text,
      model: "bulbul:v4-flash",
      speech_sample_rate: 24000,
    },
    options,
  );
  return transcode(
    Buffer.from(result.audios[0], "base64"),
    "-ar",
    "24000",
    "-map_metadata",
    "-1",
    "-af",
    "loudnorm=I=-17:LRA=7:TP=-2",
    "-b:a",
    "96k",
    "-f",
    "mp3",
  );
}

async function transcribe(client, mp3) {
  const wav = transcode(mp3, "-ar", "16000", "-f", "wav");
  const file = new File([wav], "voice.wav", { type: "audio/wav" });
  const result = await client.speechToText.transcribe(
    { file, model: "saaras:v4", mode: "codemix" },
    options,
  );
  return result.transcript.trim();
}

function validAnswers({ why, better, yes }) {
  const intent = (text) => voiceCommand(text) ?? evidenceQuestion(text);
  return (
    intent(why) === "why" &&
    intent(better) === "progress" &&
    intent(yes) === "accept"
  );
}

const key = process.env.SARVAM_API_KEY?.trim();
if (!key || process.argv.length !== 3 || process.argv[2] !== "all") {
  console.error(
    "Use SARVAM_API_KEY and specify all to regenerate the conversation.",
  );
  process.exit(1);
}

let step = "initialization";
try {
  const client = new SarvamAIClient({ apiSubscriptionKey: key });
  const assets = new Map(),
    transcript = {};
  for (const [name, [role, text]] of lines) {
    step = name;
    const mp3 = await render(client, role, text);
    const seconds =
      transcode(mp3, "-ar", "24000", "-f", "s16le").length / 48000;
    if (!(seconds >= 0.25 && seconds <= 12)) throw Error();
    assets.set(name + ".mp3", mp3);
    console.log(name, seconds.toFixed(3), "sec");
    if (role === "athlete") transcript[name] = await transcribe(client, mp3);
  }
  step = "transcript validation";
  if (!validAnswers(transcript)) throw Error();
  transcript.seconds = await timeBudget(client, transcript.limit);
  assets.set("transcript.json", JSON.stringify(transcript, null, 2) + "\n");

  // No bundled file is touched until the new conversation passes validation.
  step = "asset export";
  await mkdir(folder, { recursive: true });
  for (const [file, data] of assets)
    await writeFile(new URL("forma-" + file, folder), data);
} catch (error) {
  // Avoid printing request headers or any other credentials.
  console.error(
    step,
    "failed",
    Number(error?.statusCode) || "local or validation error",
  );
  process.exit(1);
}
