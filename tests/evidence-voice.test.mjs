import assert from "node:assert/strict";
import test from "node:test";
import { languages } from "../src/domain.ts";
import { evidencePrompts, evidenceQuestion } from "../src/evidenceVoice.ts";
import { voiceCommand } from "../src/voiceIntent.ts";

test("each suggested evidence question works across the coaching languages", () => {
  for (const lang of Object.keys(languages)) {
    const copy = evidencePrompts(lang);
    for (const topic of ["why", "progress"]) {
      const question = copy[topic];
      assert.equal(voiceCommand(question), null, lang);
      assert.equal(evidenceQuestion(question), topic, lang);
      assert.equal(
        evidenceQuestion(question.slice(0, -1).normalize("NFD")),
        topic,
        lang,
      );
      assert.equal(evidenceQuestion(question + " Stop."), undefined);
    }
    for (const state of ["unavailable", "pending", "inconclusive"]) {
      assert.ok(copy[state].trim().length > 5, lang);
      assert.doesNotMatch(copy[state], /[°\p{N}]/u);
      assert.equal(evidenceQuestion(copy[state]), undefined);
    }
    assert.equal(new Set(Object.values(copy)).size, 5);
  }
});

test("follow-ups work with transcribed punctuation and English, Telugu and Hindi code-switching", () => {
  for (const question of [
    "Why?",
    "  Hey, Forma, WHY did you say that？ ",
    "Explain that cue, please.",
    "Why that cue?",
    "Show me why.",
    "Which rep was that?",
    "అలా ఎందుకు చెప్పావు?",
    "ఆ cue ఎందుకు?",
    "aa cue enduku",
    "ये cue क्यों दिया?",
    "cue kyun diya",
  ]) {
    assert.equal(voiceCommand(question), null, question);
    assert.equal(evidenceQuestion(question), "why", question);
  }
  for (const question of [
    "Did I improve?",
    "Coach, was that better?",
    "did i fix it",
    "Compare those reps.",
    "Show me the difference.",
    "did that look better",
    "ఈసారి better గా ఉందా?",
    "ippudu better ga unda",
    "अब better है?",
    "is baar better tha",
  ]) {
    assert.equal(voiceCommand(question), null, question);
    assert.equal(evidenceQuestion(question), "progress", question);
  }
});

test("a question never consumes a qualifier, proposal response or safety command", () => {
  for (const question of [
    "Why? I have one minute.",
    "Did I improve? My knee hurts.",
    "Why? Stop.",
    "Pause. Was that better?",
    "Did I fix it? Stop listening.",
    "Did I improve? 90 seconds left.",
    "Why? Skip squats.",
    "Yes, explain that cue",
    "No, did I fix it",
    "Why did you say that and was that better?",
    "How was my rep?",
    "Show me that rep",
    "ఎందుకు ఆపు",
    "better అయిందా? నొప్పి",
    "रुको, अब बेहतर है?",
    "अब better है? दर्द है",
    "yes",
    "no",
    "stop",
    "pause",
    "",
  ]) {
    assert.equal(evidenceQuestion(question), undefined, question);
  }
  assert.equal(voiceCommand("Did I improve? My knee hurts."), "stop");
  assert.equal(voiceCommand("Pause. Was that better?"), "pause");
});
