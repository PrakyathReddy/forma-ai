import { readFileSync } from "node:fs";
import speech from "../hosting/speech/index.json" with { type: "json" };
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { vision } from "./handPractice.mjs";
import { prompt } from "./voicePrivacy.mjs";
const form = process.argv.includes("--form");
const idle = process.argv.includes("--idle"),
  slow = process.argv.includes("--slow");
const root = process.env.FORMA_URL || "http://127.0.0.1:5180";
assert.match(root, /^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/);
const browser = await chromium.launch({
  channel: "chrome",
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(
    /\/vision_bundle-[\w-]+\.js|\/@mediapipe_tasks-vision\.js/,
    (r) => r.fulfill({ contentType: "text/javascript", body: vision }),
  );
  let left;
  const checks = [],
    recaps = [];
  const long = Buffer.concat([prompt, Buffer.alloc(160000)]);
  long.writeUInt32LE(long.length - 8, 4);
  long.writeUInt32LE(long.length - 44, 40);
  await page.route("**/api/**", async (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path === "/api/voice-agent")
      return r.fulfill({ status: 503, json: {} });
    if (path === "/api/listen") return r.fulfill({ json: { text: "Yes." } });
    const data = r.request().postDataJSON();
    if (path === "/api/coach") {
      assert.deepEqual(Object.keys(data).sort(), ["kind", "lang", "left"]);
      assert.equal(data.kind, "encouragement");
      left = data.left;
      // With a two-left countdown the middle cue can only play after
      // rep one. Simulate generation missing that window deterministically.
      if (left === 2 && !slow && !idle && !form)
        await new Promise((resolve) => setTimeout(resolve, 350));
      return r.fulfill({
        json: {
          break: "Would you like a 30-second rest?",
          middle: "Doing well.",
          finish: left === 1 ? "Just 1 left." : "Only 2 left.",
        },
      });
    }
    if (path === "/api/speak" && data.text.includes("averaging"))
      recaps.push(data.text);
    if (form && path === "/api/speak") {
      const clip = speech[data.lang + ":" + data.text];
      if (data.text === "Good, I saw your palm again.")
        errors.push("Missed prepared clip");
      if (clip)
        return r.fulfill({
          contentType: "audio/wav",
          body: readFileSync(
            new URL("../hosting/speech/" + clip, import.meta.url),
          ),
        });
    }
    if (path === "/api/speak" && data.text.includes("30-second"))
      checks.push(data.text);
    if (path === "/api/speak")
      return r.fulfill({
        contentType: "audio/wav",
        body: data.text.includes("left") ? long : prompt,
      });
    errors.push(path);
    return r.abort();
  });
  await page.addInitScript((last) => {
    Math.random = () => (last ? 0.75 : 0.25);
    window.chimes = 0;
    const strike = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      if (this.frequency.value === 1762) window.chimes++;
      return strike.apply(this, args);
    };
    window.framesSeen = 0;
    window.gesture = "Open_Palm";
    window.played = [];
    const gum = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = async (opts) => {
      if (opts.video) return gum(opts);
      window.mic = new AudioContext();
      window.dest = window.mic.createMediaStreamDestination();
      return window.dest.stream;
    };
    const play = HTMLAudioElement.prototype.play;
    HTMLAudioElement.prototype.play = function () {
      this.addEventListener("playing", () => window.played.push(this));
      return play.call(this);
    };
  }, process.argv.includes("--last"));
  await page.goto(root + "/?test=hand");
  await page.getByRole("button", { name: "Start hands-free" }).click();
  await page.getByText("Listening", { exact: true }).waitFor();
  await page.waitForTimeout(3700);
  const show = (g) =>
    page.evaluate((x) => {
      window.gesture = x;
    }, g);
  for (let n = 1; n <= 5; n++) {
    await expect(page.locator(".camera span")).toHaveText("Make a loose fist");
    await show("Closed_Fist");
    await expect(page.locator(".camera span")).toHaveText(
      "Open your hand again",
    );
    if (form && n === 1) {
      await expect
        .poll(() => page.evaluate(() => window.played.length), {
          timeout: 6500,
        })
        .toBe(2);
      await page.waitForFunction(() => window.played[1].ended);
    }
    if (slow && n >= 3) await page.waitForTimeout(1850);
    await show("Open_Palm");
    await expect(
      page.locator(".hand-count b,.practice-summary strong b"),
    ).toHaveText(String(n));
    assert.equal(await page.evaluate(() => window.chimes), n);
    if (form) {
      if (n === 1) {
        await expect(
          page
            .getByRole("status")
            .filter({ hasText: "Good, I saw your palm again." }),
        ).toBeVisible();
        await expect
          .poll(() => page.evaluate(() => window.played.length))
          .toBe(3);
        assert.ok(
          await page.evaluate(() =>
            window.played.every(
              (p) => p.playbackRate === 1.15 && p.preservesPitch,
            ),
          ),
        );
        await page.waitForFunction(() => window.played[2].ended);
        console.log(
          "Hand correction and warmed response played in order at 1.15x",
        );
      }
      continue;
    }
    if (idle || slow) {
      if (n !== (idle ? 1 : 4)) continue;
      await expect.poll(() => checks.length, { timeout: 14000 }).toBe(1);
      assert.equal(
        checks[0],
        (slow ? "Your last two reps took longer. " : "") +
          "Would you like a 30-second rest?",
      );
      await page.waitForTimeout(400);
      await expect(page.locator(".hand-count b")).toHaveText(String(n));
      await expect(page.getByRole("button", { name: "Skip rest" })).toHaveCount(
        0,
      );
      if (idle) {
        await page.evaluate(() => {
          const src = window.mic.createOscillator();
          src.connect(window.dest);
          src.start();
          src.stop(window.mic.currentTime + 0.4);
        });
        await page
          .getByRole("button", { name: "Skip rest" })
          .waitFor({ timeout: 5000 });
        await expect(page.locator(".hand-count b")).toHaveText("1");
        break;
      }
      continue;
    }
    if (n === 2) {
      if (left === 1)
        await expect
          .poll(() => page.evaluate(() => window.played.length))
          .toBe(2);
      await page.waitForTimeout(3600);
      assert.equal(
        await page.evaluate(() => window.played.length),
        left === 1 ? 2 : 1,
      );
    }
    const finishIndex = left === 1 ? 2 : 1;
    if (n === 5 - left) {
      await expect(
        page
          .getByRole("status")
          .filter({ hasText: left === 1 ? "Just 1 left." : "Only 2 left." }),
      ).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => window.played.length))
        .toBe(finishIndex + 1);
    }
    if (n === 6 - left)
      await expect
        .poll(() => page.evaluate((i) => window.played[i].paused, finishIndex))
        .toBe(true);
  }
  if (!idle)
    await expect(page.locator(".practice-summary .measured")).toHaveCount(5);
  assert.equal(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    true,
  );
  if (!idle) {
    await expect.poll(() => recaps.length).toBe(1);
    assert.ok(
      recaps[0].includes(
        "5 reps, averaging " +
          (await page.locator(".pace-stats dd").first().innerText()).slice(
            0,
            -1,
          ) +
          " seconds",
      ),
    );
    await page
      .getByRole("button", { name: "Explore full-body biomechanics" })
      .click();
    await expect(page.locator(".practice-summary")).toHaveCount(0);
  }
  assert.deepEqual(errors, []);
  console.log(
    idle
      ? "Idle offer and spoken acceptance passed"
      : slow
        ? "Slower reps and continuing without a reply passed"
        : "Five hands-free reps, countdown, stale cue cancellation and measured recap passed",
    left,
  );
} finally {
  await browser.close();
}
