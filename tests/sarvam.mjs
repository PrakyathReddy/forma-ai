// Opt-in smoke test. Uses paid Sarvam calls on the local Forma server.
// Synthetic speech and an isolated browser profile. Never opens a real mic.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { durationSeconds } from "../src/backup.ts";
const app = process.env.FORMA_URL || "http://127.0.0.1:5180";
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });
  page.setDefaultTimeout(36000);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const coach = () =>
    page
      .waitForResponse((r) => r.url().endsWith("/api/coach"))
      .then(async (r) => {
        assert.ok(r.ok(), "Check Forma's Sarvam connection.");
        return r.json();
      });
  await page.clock.setFixedTime(new Date("2026-12-26T05:00:00Z"));
  await page.goto(app);
  await page.getByLabel("Coaching language").selectOption("te-IN");
  // Bulbul produces the sample. Route its decoded audio through the same
  // MediaRecorder and Saaras upload path used by the real microphone.
  await page.evaluate(async () => {
    const r = await fetch("/api/speak", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forma": "1" },
      body: JSON.stringify({
        lang: "te-IN",
        text: "ఇవాళ ఆఫీసు నుంచి లేట్ అయింది. నాకు ఐదు నిమిషాలు మాత్రమే ఉన్నాయి. ఇంట్లో అందరూ పడుకున్నారు. నిలబడి చేసే వ్యాయామాలు కావాలి.",
      }),
    });
    if (!r.ok) throw Error("The server could not create a synthetic clip.");
    const audio = new AudioContext();
    const sample = await audio.decodeAudioData(await r.arrayBuffer());
    const output = audio.createMediaStreamDestination();
    const source = audio.createBufferSource();
    source.buffer = sample;
    source.connect(output);
    window.clipFinished = new Promise((resolve) => (source.onended = resolve));
    navigator.mediaDevices.getUserMedia = async () => {
      await audio.resume();
      source.start(audio.currentTime + 0.25);
      return output.stream;
    };
  });
  let unintendedSpeech = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/api/speak")) unintendedSpeech++;
  });
  await click("Talk to Forma");
  await page.evaluate(async () => {
    await window.clipFinished;
  });
  const first = coach();
  await click("Stop recording");
  const proposal = await first;
  assert.equal(proposal.kind, "backup");
  assert.equal(proposal.limits.seconds, 300);
  assert.ok(proposal.limits.standing && proposal.limits.quiet);
  console.log(
    "Bulbul → simulated mic → Saaras → 105B · standing, quiet, five minutes",
  );
  await page.getByLabel("Ask Forma").fill("Actually only 90 seconds left.");
  const correction = coach();
  await click("Send question");
  const short = await correction;
  assert.equal(short.limits.seconds, 90);
  assert.ok(
    short.limits.standing &&
      short.limits.quiet &&
      durationSeconds(short.plan) <= 90,
  );
  assert.ok(short.plan.items.every((x) => ![1, 2, 3].includes(x.id)));
  await click("Review backup");
  await click("Preview in తెలుగు");
  await page.getByRole("button", { name: "Play workout overview" }).waitFor();
  await click("Save backup");
  await click("Start backup");
  await click("Begin set");
  for (let i = 0; i < short.plan.rounds; i++) {
    for (const [j, item] of short.plan.items.entries()) {
      if (i || j) await click("Skip rest");
      await click("Log all " + item.reps + " reps");
    }
  }
  await page.getByText("Backup complete").waitFor();
  await click("Back to studio");
  await page.clock.setFixedTime(new Date("2026-12-30T05:00:00Z"));
  await page.reload();
  const reply = coach();
  await click("Coach me back");
  const repeat = await reply;
  assert.deepEqual(repeat.plan, short.plan);
  assert.equal(repeat.cue, short.cue);
  assert.equal(repeat.limits.quiet, true);
  await page.getByText("Review backup").waitFor();
  assert.equal(unintendedSpeech, 0);
  console.log(
    "90-second correction, Telugu preview, manual completion and simulated return passed.",
  );
} finally {
  await browser.close();
}
