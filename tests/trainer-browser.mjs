import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { trainerCopy } from "../src/trainerCopy.ts";
import { setupCamera } from "./liftCamera.mjs";
import { vision } from "./movement.mjs";
import { cycleFor } from "./profile-poses.mjs";
import { prompt } from "./voicePrivacy.mjs";

// Real camera UI, frame processing, gesture hold, WAV playback, microphone
// lifecycle and MediaRecorder. Landmarks and speech service are local fixtures.
export async function checkTrainer(browser, app) {
  const page = await browser.newPage({
    viewport: { width: 375, height: 812 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(11000);
  const errors = [],
    lines = [];
  const copy = trainerCopy("en-IN");
  const replies = [
    "start",
    "Coach, how was that rep?",
    "Why does that matter?",
    "How many left?",
    "Yes",
    "How was that rep?",
    "Stop",
  ];
  const expectedWindows = replies.length;
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await setupCamera(
      page,
      app,
      errors,
      (route) => {
        const data = route.request().postDataJSON();
        assert.deepEqual(Object.keys(data).sort(), ["lang", "text"]);
        assert.doesNotMatch(
          data.text,
          /°|body-line shift|visibility|biomechanics/i,
        );
        lines.push(data.text);
        return route.fulfill({ contentType: "audio/wav", body: prompt });
      },
      (route) => route.fulfill({ json: { text: replies.shift() } }),
    );
    await page.route(
      /\/(?:@mediapipe_tasks-vision|vision_bundle-[\w-]+)\.js(?:\?.*)?$/,
      (route) =>
        route.fulfill({
          contentType: "text/javascript",
          body:
            vision +
            `
      PoseLandmarker.prototype.detectForVideo = (v,t)=>{
        if(window.missing) return { landmarks:[] };
        const i = Math.max(0,Math.min(71,Math.floor((t-(window.startAt??Infinity))/50)));
        return {landmarks:[(window.bent ? window.shifted : window.cycle)[i]]};
      }`,
        }),
    );
    let intentCalls = 0;
    await page.route("**/api/explain", (r) => {
      assert.deepEqual(r.request().postDataJSON(), {
        lang: "en-IN",
        text: "Why does that matter?",
      });
      ++intentCalls;
      return r.fulfill({ json: { topic: "why" } });
    });
    await page.addInitScript((cycle) => {
      window.cycle = cycle.map((row) =>
        row.map((p) => ({ ...p, x: p.x / 640, y: p.y / 480 })),
      );
      window.shifted = structuredClone(window.cycle);
      for (let i = 24; i <= 42; i++) window.shifted[i][23].y += 32 / 480;
      localStorage["forma.plan"] = JSON.stringify({
        title: "Push",
        items: [{ id: 1, reps: 5 }],
        rounds: 1,
      });
      localStorage["forma.voice"] = "true";
      const makeVideo = navigator.mediaDevices.getUserMedia;
      window.openMics = [];
      const audio = new AudioContext();
      navigator.mediaDevices.getUserMedia = async (opts) => {
        if (opts.video) return makeVideo(opts);
        await audio.resume();
        const out = audio.createMediaStreamDestination(),
          src = audio.createOscillator();
        src.connect(out);
        src.start(audio.currentTime + 0.2);
        src.stop(audio.currentTime + 0.62);
        window.openMics.push(out.stream.getAudioTracks()[0]);
        return out.stream;
      };
      const play = HTMLAudioElement.prototype.play;
      HTMLAudioElement.prototype.play = function () {
        window.lastAudio = this;
        return play.call(this);
      };
    }, cycleFor(1));
    await page.goto(app);
    await page
      .getByRole("button", { name: "Start hands-free workout", exact: true })
      .click();
    const tally = page.locator(".tally b");
    await expect(tally).toHaveText("0", { timeout: 11000 });
    await page.clock.pauseAt(new Date("2026-12-27T05:00:15Z"));
    await page.clock.runFor(900);
    const next = async (n, bent) => {
      await page.evaluate((bent) => {
        window.startAt = performance.now();
        window.bent = bent;
      }, bent);
      await page.clock.runFor(3680);
      await expect(tally).toHaveText(String(n));
    };
    const complete = async (line) => {
      await expect.poll(() => lines.includes(line)).toBe(true);
      await expect
        .poll(() => page.evaluate(() => window.lastAudio?.ended))
        .toBe(true);
    };
    await next(1, true);
    assert.ok(!lines.includes(copy.fix.pushup));
    await next(2, true);
    await expect(page.locator(".meter-hint")).toContainText(copy.fix.pushup);
    await complete(copy.fix.pushup);
    await next(3, false);
    await expect(page.locator(".meter-hint")).toContainText(copy.better.pushup);
    await complete(copy.better.pushup);
    assert.equal(await page.evaluate(() => window.openMics.length), 1);
    await page.evaluate(() => (window.commandGesture = "Victory"));
    await page.clock.runFor(1170);
    await page.evaluate(() => (window.commandGesture = undefined));
    await page.clock.resume();
    await expect(page.locator(".trainer-questions")).toContainText(
      copy.formQuestion,
    );
    await expect
      .poll(() => lines.includes(copy.better.pushup + " " + copy.resume))
      .toBe(true);
    await expect
      .poll(() => lines.includes(copy.remaining(2) + " " + copy.resume))
      .toBe(true);
    assert.equal(intentCalls, 1);
    assert.ok(
      lines.some((line) =>
        line.includes("I compare your shoulder, hip and ankle."),
      ),
    );
    await expect(tally).toHaveText("3");
    await page.evaluate(() => (window.missing = true));
    await page.locator('.camera[data-alignment="empty"]').waitFor();
    await page.evaluate(() => (window.missing = false));
    await page.locator('.camera[data-alignment="ready"]').waitFor();
    await page.evaluate(() => (window.commandGesture = "Victory"));
    await expect
      .poll(() => lines.includes(copy.unseen + " " + copy.resume), {
        timeout: 8000,
      })
      .toBe(true);
    await expect(page.locator(".finish")).toBeVisible();
    assert.equal(lines.filter((v) => v === copy.fix.pushup).length, 1);
    assert.deepEqual(replies, []);
    assert.deepEqual(errors, []);
    assert.ok(
      await page.evaluate(
        (n) =>
          window.openMics.length === n &&
          window.openMics.every((t) => t.readyState === "ended"),
        expectedWindows,
      ),
    );
    console.log(
      "Trainer cue, improvement, hands-free follow-ups, lost view and stop passed",
    );
  } finally {
    await page.close();
  }
}
