import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { evidencePrompts } from "../src/evidenceVoice.ts";
import { trainerCopy } from "../src/trainerCopy.ts";
import { setupCamera } from "./liftCamera.mjs";
import { vision } from "./movement.mjs";
import { cycleFor } from "./profile-poses.mjs";
import { prompt } from "./voicePrivacy.mjs";

// Real camera UI, frame processing, gesture hold, WAV playback, microphone
// lifecycle and MediaRecorder. Landmarks and speech service are local fixtures.
export async function checkTrainer(browser, app, dropDuringReply = false) {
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
    "Why did you say that?",
    "Was that better?",
    "Resume",
    "ఇప్పుడు better గా ఉందా?",
    "Why does that matter?",
    "How many left?",
    "Yes",
    "How was that rep?",
    "Show me that rep.",
    "Stop",
  ];
  if (dropDuringReply) replies.splice(5, replies.length - 5, "Stop");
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
    // Exercise short reply windows on browsers without AudioWorklet support.
    await page.addInitScript(() => {
      window.AudioWorkletNode = undefined;
    });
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
    await expect(page.locator(".cue-prompt")).toContainText(
      evidencePrompts("en-IN").why,
    );

    assert.equal(await page.evaluate(() => window.openMics.length), 1);
    await page.evaluate(() => (window.commandGesture = "Victory"));
    await page.clock.runFor(1170);
    await page.evaluate(() => (window.commandGesture = undefined));
    await page.clock.resume();
    const panel = page.getByRole("region", { name: "Coaching evidence" });
    await expect(panel).toHaveAttribute("data-outcome", "pending");
    await expect(panel.locator(".cue-moment")).toHaveCount(1);
    await expect(panel).toContainText("Cue · Rep 2");
    await expect(panel).toContainText("24°");
    await expect(panel.locator(".cue-segment")).toHaveCount(2);
    if (dropDuringReply) {
      await page.evaluate(() => (window.missing = true));
      await page.waitForTimeout(260);
      await page.evaluate(() => (window.missing = false));
    } else if (process.env.FORMA_SHOTS)
      await page.screenshot({
        path: process.env.FORMA_SHOTS + "/voice-why.png",
      });
    await expect
      .poll(() =>
        lines.some((line) => line.includes("need to see the next rep")),
      )
      .toBe(true);
    await expect(tally).toHaveText("2");
    await page.locator('.camera[data-alignment="ready"]').waitFor();
    await page.evaluate(() => {
      window.beforeChange = window.lastAudio;
      window.startAt = performance.now();
      window.bent = false;
    });
    await expect(tally).toHaveText("3");
    if (dropDuringReply) {
      await expect(page.locator(".live-form")).toContainText(
        "Couldn't compare this rep",
      );
      await expect(page.locator(".meter-hint")).not.toContainText(
        copy.better.pushup,
      );
      await page.evaluate(() => (window.commandGesture = "Victory"));
      await expect
        .poll(
          () =>
            lines.includes(
              evidencePrompts("en-IN").unavailable + " " + copy.resume,
            ),
          { timeout: 9000 },
        )
        .toBe(true);
      await expect(page.locator(".finish")).toBeVisible();
      await expect(panel).toHaveAttribute("data-outcome", "unavailable");
      await expect(panel.locator(".cue-moment")).toHaveCount(1);
      await expect(page.locator(".rep-stage .earlier-pose")).toHaveCount(0);
      assert.ok(!lines.some((line) => line.includes(copy.better.pushup)));
      assert.deepEqual(replies, []);
      assert.deepEqual(errors, []);
      assert.ok(
        await page.evaluate(() =>
          window.openMics.every((t) => t.readyState === "ended"),
        ),
      );
      console.log(
        "Lost view during a question invalidates the next comparison even after reacquisition",
      );
      return;
    }
    await expect(page.locator(".meter-hint")).toContainText(copy.better.pushup);
    // The exact improvement clip was fetched during the correction.
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            window.lastAudio !== window.beforeChange && window.lastAudio?.ended,
        ),
      )
      .toBe(true);
    assert.ok(
      !lines.includes(copy.better.pushup),
      "no synthesis round trip after the rep",
    );
    await expect(page.locator(".cue-prompt")).toContainText(
      evidencePrompts("en-IN").progress,
    );
    await page.evaluate(() => (window.commandGesture = "Victory"));
    await expect(page.locator(".trainer-questions")).toContainText(
      copy.formQuestion,
    );
    await expect
      .poll(() => lines.includes(copy.better.pushup + " " + copy.resume))
      .toBe(true);
    await page.evaluate(() => (window.commandGesture = undefined));
    await expect(panel).toHaveAttribute("data-outcome", "improved");
    await expect(panel.locator(".cue-moment")).toHaveCount(2);
    await expect(panel.locator(".cue-segment")).toHaveCount(4);
    await expect(panel).toContainText("Next · Rep 3");
    if (process.env.FORMA_SHOTS)
      await page.screenshot({
        path: process.env.FORMA_SHOTS + "/voice-next.png",
      });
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
    assert.equal(
      lines.some((line) => line.includes("Here's your last rep.")),
      false,
    );
    assert.equal(
      lines.filter((line) => line === copy.unseen + " " + copy.resume).length,
      2,
    );
    const review = page.getByRole("region", { name: "Rep replay" });
    await expect(review).toBeVisible();
    // The last rep improved. Replaying the earlier sustained change
    // must show the evidence on that rep only and leave the log alone.
    const snapshot = await page.evaluate(() => localStorage["forma.activity"]);
    const jump = review.getByRole("button", { name: /Show Body-line shift/ });
    const select = review.getByLabel("Rep to replay");
    await expect(jump).toHaveCount(0);
    await expect(review.locator(".rep-compare")).toContainText(
      "Body-line shift",
    );
    await expect(panel).toHaveAttribute("data-outcome", "improved");
    await panel.getByRole("button", { name: /Inspect Cue/ }).click();
    await expect(select).toHaveValue("1");
    await expect(jump).toHaveAttribute("data-active", "true");
    await panel.getByRole("button", { name: /Inspect Next/ }).click();
    await expect(select).toHaveValue("2");
    await select.selectOption("1");
    await expect(jump).toContainText("24°");
    await expect(review.locator(".rep-evidence-window")).toHaveCount(1);
    await review.getByRole("slider", { name: "Replay time" }).press("Home");
    await expect(review.locator(".rep-evidence-line")).toHaveCount(0);
    await jump.click();
    await expect(review.locator(".rep-evidence-line")).toHaveCount(2);
    await expect(jump).toHaveAttribute("data-active", "true");
    if (process.env.FORMA_SHOTS)
      await review.screenshot({
        path: process.env.FORMA_SHOTS + "/rep-evidence.png",
      });
    await select.selectOption("2");
    await expect(review.locator(".rep-evidence-window")).toHaveCount(0);
    assert.equal(
      await page.evaluate(() => localStorage["forma.activity"]),
      snapshot,
    );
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

export async function checkCuePreview(browser, app) {
  const page = await browser.newPage({
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(9000);
  try {
    await page.addInitScript(() => {
      window.opened = 0;
      navigator.mediaDevices.getUserMedia = async () => {
        window.opened++;
        throw Error("Unexpected media request");
      };
    });
    await page.route("**/api/**", (route) => {
      errors.push(new URL(route.request().url()).pathname);
      return route.abort();
    });
    for (const width of [320, 375, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(app + "?demo=cue");
      const review = page.getByRole("region", {
        name: "Illustrated comparison",
      });
      const panel = review.getByRole("region", { name: "Coaching evidence" });
      await expect(review).toContainText("Simulated · No camera");
      await expect(panel).toHaveAttribute("data-outcome", "improved");
      await expect(panel.locator(".cue-moment strong")).toHaveText([
        "24°",
        "0°",
      ]);
      await expect(review.locator(".cue-reference")).toHaveCount(4);
      if (process.env.FORMA_SHOTS)
        await page.screenshot({
          path: process.env.FORMA_SHOTS + "/preview-" + width + ".png",
        });
      await review.getByText("Why this cue?").click();
      await expect(review.locator(".cue-why")).toContainText(
        trainerCopy("en-IN").fix.pushup,
      );
      const cue = panel.getByRole("button", { name: /Inspect Cue/ });
      await cue.click();
      await expect(review.locator(".rep-evidence")).toHaveAttribute(
        "data-active",
        "true",
      );
      await review.getByRole("slider", { name: "Replay time" }).press("Home");
      await expect(review.locator(".rep-evidence-line")).toHaveCount(0);
      await cue.click();
      await expect(review.locator(".rep-evidence-line")).toHaveCount(2);
      await panel.getByRole("button", { name: /Inspect Next/ }).click();
      await expect(review.locator(".cue-reference")).toHaveCount(4);
      await expect(review.locator(".rep-current")).toContainText("Rep 3");
      assert.ok(
        await page
          .locator("dialog")
          .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      );
      assert.ok(
        await page.evaluate(
          () => window.opened === 0 && !localStorage["forma.activity"],
        ),
      );
    }
    assert.deepEqual(errors, []);
    console.log(
      "Cue preview, frame selection, responsive layout and device isolation passed",
    );
  } finally {
    await page.close();
  }
}
