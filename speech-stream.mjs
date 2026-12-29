import { coachVoice } from "./coach-voice.mjs";
import { pipeline } from "node:stream/promises";

export function validSpeech(data) {
  return (
    typeof data?.text === "string" &&
    data.text.trim().length > 0 &&
    data.text.length <= 550 &&
    Object.keys(data).length === 1
  );
}
export const pcmHeaders = {
  "content-type": "audio/pcm",
  "cache-control": "no-store, no-transform",
};
export async function renderSpeech(data, key, signal) {
  if (!key || !validSpeech(data)) throw Error("Speech unavailable");
  const response = await fetch("https://api.sarvam.ai/text-to-speech/stream", {
    method: "POST",
    redirect: "error",
    signal,
    headers: {
      "api-subscription-key": key,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      ...coachVoice,
      text: data.text,
      language_code: "en-IN",
      pace: 1.15,
      output_audio_codec: "linear16",
      speech_sample_rate: 16000,
    }),
  });
  if (
    !response.ok ||
    !response.body ||
    response.headers.get("content-type")?.split(";")[0] !== "audio/pcm"
  ) {
    await response.body?.cancel();
    throw Error("Speech unavailable");
  }
  return response.body;
}
export function addSpeechStream(app, key) {
  app.post("/api/speech-stream", async (req, res) => {
    if (!validSpeech(req.body)) return res.sendStatus(400);
    const controller = new AbortController();
    res.once("close", () => controller.abort());
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(12000),
    ]);
    try {
      const body = await renderSpeech(req.body, key, signal);
      res.set(pcmHeaders);
      await pipeline(body, res, { signal });
    } catch {
      if (!res.headersSent && !res.destroyed) res.sendStatus(503);
      else res.destroy();
    }
  });
}
