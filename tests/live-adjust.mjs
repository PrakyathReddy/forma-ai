// Optional paid Sarvam smoke test. Synthetic speech, manual reps, real clock.
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { speakIntoTestMic } from "./spoken-request.mjs";
import { durationSeconds } from "../src/backup.ts";

const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || "chrome",
});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(35000);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto(process.env.FORMA_URL || "http://127.0.0.1:5180");
  await page.getByLabel("Coaching language").selectOption("te-IN");
  await click("Voice guidance");
  await click("Settings");
  await click("Start manually");
  await click("Begin set");
  for (let i = 0; i < 4; i++) await click("1 rep");
  await page.reload();
  await click("Resume");
  await click("Adjust workout");
  await speakIntoTestMic(page, "నాకు ఇంకా తొంభై సెకన్లు మాత్రమే ఉన్నాయి. జంపింగ్ వద్దు.");
  const start = Date.now();
  await click("Speak to Forma");
  await page.evaluate(async () => {
    await window.clipFinished;
  });
  const adjust = () =>
    page
      .waitForResponse((r) => r.url().endsWith("/api/adjust"))
      .then((r) => r.json());
  const first = adjust();
  await click("Stop recording");
  const response = await first;
  assert.equal(response.kind, "adjust");
  assert.equal(response.limits.seconds, 90);
  assert.ok(response.timed && response.limits.avoid.includes(2));
  console.log(
    "Bulbul → simulated mic → Saaras → 105B · 90 seconds, no jumping",
  );
  await page.getByLabel("Change my workout").fill("Standing only, please.");
  await click("Toggle voice cues");
  const reply = page.waitForResponse((r) => r.url().endsWith("/api/speak"));
  const next = adjust();
  await click("Send adjustment");
  const revised = await next;
  assert.equal(revised.kind, "adjust");
  assert.ok(
    !revised.timed &&
      revised.limits.standing &&
      revised.limits.avoid.includes(2),
  );
  const speech = await reply;
  assert.ok(speech.ok() && (await speech.body()).length > 1000);
  assert.equal(speech.request().postDataJSON().lang, "te-IN");
  assert.ok(speech.request().postDataJSON().text.includes("సెకన్లు"));
  await click("Toggle voice cues");
  const refresh = page.getByRole("button", {
    name: "Recalculate for time left",
  });
  if (await refresh.isVisible()) await refresh.click();
  await click("Use this finish");
  const w = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("forma.inProgress")),
  );
  assert.equal(w.banked, 4);
  assert.ok(w.deadline <= start + 91000);
  assert.ok(durationSeconds(w.plan) <= (w.deadline - Date.now()) / 1000);
  assert.ok(w.plan.items.every((x) => ![1, 2].includes(x.id)));
  console.log(
    "Recovered 4 manual reps, retained earlier deadline after correction. New estimate:",
    durationSeconds(w.plan),
    "s",
  );
} finally {
  await browser.close();
}
