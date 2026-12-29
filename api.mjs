import { addSpeechStream } from "./speech-stream.mjs";
import { voices, isVoice, clipKey } from "./src/coachVoices.ts";
import { coachVoice } from "./coach-voice.mjs";
import { readFile } from "node:fs/promises";
import speech from "./hosting/speech/index.json" with { type: "json" };
import { addCowork } from "./cowork.mjs";
import { addDictate } from "./dictate.mjs";
import { addVoiceAgent } from "./voice-agent.mjs";
import { addDocument } from "./document.mjs";
import { addExplain } from "./explain.mjs";
import express from "express";
import { languages, moves, handTestId, handTestName } from "./src/domain.ts";
import { addPreview, scripts } from "./preview.mjs";
import { addAdjustment } from "./adjust.mjs";
import { coachInput, completion, coachReply } from "./coach.mjs";
import { weeklyReview } from "./weekly.mjs";

const opts = { timeoutInSeconds: 24, maxRetries: 0 };
export const audioTypes = ["audio/mp4", "audio/webm", "audio/ogg", "audio/wav"];

export function addApi(app, client, apiKey, services = {}) {
  app.disable("x-powered-by");
  app.use("/api", express.json({ limit: "12kb" }));
  app.post(
    "/api/listen",
    express.raw({ type: "audio/*", limit: "3mb" }),
    async (req, res) => {
      const mime = req.get("content-type")?.split(";")[0];
      if (
        !audioTypes.includes(mime) ||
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
        { file: audio, model: "saaras:v4", mode: "codemix" },
        opts,
      );
      res.json({ text: result.transcript.trim() });
    },
  );
  addSpeechStream(app,apiKey);
  app.post("/api/speak", async (req, res) => {
    const { text, lang, voice = "Shubh" } = req.body || {};
    if (
      !isVoice(voice) ||
      !Object.hasOwn(languages, lang) ||
      typeof text !== "string" ||
      !text.trim() ||
      text.length > 650
    )
      return res.sendStatus(400);
    // Only stock prompts have local audio. Never cache a user's speech,
    // measurements or generated answers. An asset failure falls back to Bulbul.
    const file = speech[clipKey(lang, text, voice)];
    if (file && /^[a-f0-9]{64}\.wav$/.test(file)) {
      const clip = await readFile(
        new URL("./hosting/speech/" + file, import.meta.url),
      ).catch(() => null);
      if (clip?.length) return res.type("audio/wav").send(clip);
    }
    const result = await client.textToSpeech.convert(
      { text, language_code: lang, ...coachVoice, speaker: voices[voice] },
      opts,
    );
    res.type("audio/wav").send(Buffer.from(result.audios[0], "base64"));
  });
  addCowork(app, apiKey);
  addExplain(app, client, opts);
  addDictate(app, client, opts);
  addVoiceAgent(app, client, { ...opts, ...services });
  addDocument(app, client, opts, apiKey);
  addPreview(app, client, opts);
  addAdjustment(app, client, opts);
  app.post("/api/coach", async (req, res) => {
    if (req.body?.kind === "encouragement") {
      const { lang, left } = req.body;
      if (
        typeof lang !== "string" ||
        !Object.hasOwn(languages, lang) ||
        ![1, 2].includes(left)
      )
        return res.sendStatus(400);
      const result = await client.chat.completions(
        {
          model: "sarvam-105b-conversations",
          messages: [
            {
              role: "system",
              content: `You are a calm, experienced personal trainer speaking between reps. Speak to an equal. No slogans, nicknames, guilt or exaggerated praise. Write three spontaneous micro cues in the requested language. Keep encouragement relaxed and matter-of-fact. Vary the wording. Each cue is one natural breath of 2 to 6 words. Return only JSON with string keys "middle", "finish" and "break". middle: a brief positive compliment for effort or a warm statement of support. No commands, no instructions, no suggestions, no countdown. You know NOTHING about the movement. Never mention depth, pace, breathing, position, body parts or how to move. finish: encourage the user with exactly the supplied number of reps still remaining. Use the ASCII digit once, never spell it out. Use idiomatic spoken language. In English use left or to go, or more immediately after the number. Never give the completed count, ask for extra reps, prescribe technique, suggest pushing through discomfort, or claim anything about form, speed, energy or what you see. No emojis, markup, hype or exclamation marks. Only break is a question: offer a 30-second break in a short positive yes/no question ending in ?. Say 30 as digits, explicitly mention seconds and rest or break. No alternatives or other commentary.`,
            },
            {
              role: "user",
              content: JSON.stringify({
                language: lang,
                repsLeftForFinish: left,
              }),
            },
          ],
          temperature: 0.85,
          max_tokens: 150,
        },
        opts,
      );
      let pair;
      try {
        pair = JSON.parse(
          result.choices[0].message.content
            .trim()
            .replace(/^```(?:json)?\s*|\s*```$/gi, ""),
        );
      } catch {
        return res.sendStatus(502);
      }
      const valid = (line, digits) =>
        typeof line === "string" &&
        (lang === "en-IN" ? /[a-z]/i : scripts[lang]).test(line) &&
        line.trim().length > 1 &&
        line.length <= 72 &&
        line.trim().split(/\s+/).length <= 7 &&
        !/[<>#*?!\n:{}]|https|\p{Extended_Pictographic}|\b(?:extra|bonus|another|perfect|smooth|form|depth|deep|deeper|lower|higher|harder|faster|slower|further|pace|squeeze|straight|straighten|stretch|breathe|breath|bend|lift|drop|raise|hold|push|pull|opening|tempo|posture|balance|range|alignment|technique|fast|slow|speed|stronger|looks?|looking|pain|push through|one|two|three|four|five|six|seven|eight|nine|ten)\b/iu.test(
          line,
        ) &&
        (line.match(/\p{N}/gu) || []).join("") === digits;
      if (lang === "en-IN" && typeof pair?.finish === "string") {
        pair.finish = pair.finish
          .replace(/\bone\b/i, "1")
          .replace(/\btwo\b/i, "2");
        if (
          /\breps? more\b/i.test(pair.finish) ||
          !/\b(left|more|remaining|to go)\b/i.test(pair.finish) ||
          /\b(done|finished|complete|down)\b/i.test(pair.finish)
        )
          delete pair.finish;
      }
      return res.json({
        // A short yes must unambiguously mean a 30-second rest.
        // Other languages use their localized rest offer.
        break:
          lang === "en-IN" &&
          typeof pair?.break === "string" &&
          /^(?:want|need|would you like|how about|shall we take|fancy|up for|do you want|ready for) (?:a |an )?(?:quick |short |little )?30[- ]seconds? (?:break|rest|pause)\?$/i.test(
            pair.break.trim(),
          )
            ? pair.break
                .trim()
                .replace(
                  / (?:(?:a|an) )?((?:quick |short |little )?)30[- ]seconds? /i,
                  (_, adj) => " a " + adj + "30-second ",
                )
            : undefined,
        middle: valid(pair?.middle, "") ? pair.middle.trim() : undefined,
        finish: valid(pair?.finish, String(left))
          ? pair.finish.trim()
          : undefined,
      });
    }
    if (req.body?.kind === "opening") {
      const { currentId, lang } = req.body;
      const hand = currentId === handTestId;
      const move = Number.isInteger(currentId) && moves[currentId];
      if (
        (!hand && !move) ||
        typeof lang !== "string" ||
        !Object.hasOwn(languages, lang)
      )
        return res.sendStatus(400);
      const response = await client.chat.completions(
        {
          model: "sarvam-105b-conversations",
          messages: [
            {
              role: "system",
              content:
                "You are Forma speaking at the beginning of an exercise. In the requested language, use one friendly sentence under twelve words to guide the movement from the supplied cue. No greeting, questions, markup, counts, new advice, assessments, or claims you can see the person. Output spoken text only.",
            },
            {
              role: "user",
              content: JSON.stringify({
                language: lang,
                exercise: hand ? handTestName : move.name,
                cue: hand
                  ? "Show an open palm, make a loose fist and reopen your hand."
                  : move.tip,
              }),
            },
          ],
          temperature: 0.4,
          max_tokens: 90,
        },
        opts,
      );
      const line = response.choices?.[0]?.message?.content?.trim();
      if (!line || line.length > 180 || /https?:|[<>#*]|\p{N}/iu.test(line))
        return res.sendStatus(502);
      return res.json({ line });
    }
    if (req.body?.kind === "weekly")
      return weeklyReview(req, res, client, opts);
    const input = coachInput(req.body);
    if (!input)
      return res.status(400).json({ error: "Check your workout and request." });
    const result = await client.chat.completions(completion(input), opts);
    const answer = coachReply(input, result.choices?.[0]?.message?.content);
    if (!answer)
      return res.status(502).json({
        error: "The coach could not format that response. Please try again.",
      });
    res.json(answer);
  });
  app.use("/api", (err, req, res, next) => {
    const status = err.statusCode || err.status;
    if (err.type === "entity.parse.failed")
      return res.status(400).json({ error: "Invalid JSON." });
    if (err.type === "entity.too.large")
      return res.status(413).json({ error: "Request too large." });
    const error =
      status === 429
        ? "Sarvam is busy. Try again shortly."
        : status === 401 || status === 403
          ? "Check the Sarvam key and account access."
          : status === 413
            ? "Try a shorter recording."
            : "Could not reach the coach. Please try again.";
    console.warn("Coach request failed", Number(status) || "upstream");
    res.status(502).json({ error });
  });
}
