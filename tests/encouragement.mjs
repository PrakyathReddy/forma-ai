import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { vision } from "./handPractice.mjs";
import { prompt } from "./voicePrivacy.mjs";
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
  const long = Buffer.concat([prompt, Buffer.alloc(160000)]);
  long.writeUInt32LE(long.length - 8, 4);
  long.writeUInt32LE(long.length - 44, 40);
  await page.route("**/api/**", (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path === "/api/voice-agent")
      return r.fulfill({ status: 503, json: {} });
    const data = r.request().postDataJSON();
    if (path === "/api/coach") {
      assert.deepEqual(Object.keys(data).sort(), ["kind", "lang", "left"]);
      assert.equal(data.kind, "encouragement");
      left = data.left;
      return r.fulfill({
        json: {
          middle: "Doing well.",
          finish: left === 1 ? "Just 1 left." : "Only 2 left.",
        },
      });
    }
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
    await show("Open_Palm");
    await expect(
      page.locator(".hand-count b,.practice-summary strong b"),
    ).toHaveText(String(n));
    if (n === 2) {
      await expect
        .poll(() => page.evaluate(() => window.played.length))
        .toBe(2);
      await page.waitForTimeout(3600);
    }
    if (n === 5 - left) {
      await expect(
        page
          .getByRole("status")
          .filter({ hasText: left === 1 ? "Just 1 left." : "Only 2 left." }),
      ).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => window.played.length))
        .toBe(3);
    }
    if (n === 6 - left)
      await expect
        .poll(() => page.evaluate(() => window.played[2].paused))
        .toBe(true);
  }
  await expect(page.locator(".practice-summary .measured")).toHaveCount(5);
  assert.equal(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    true,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Five hands-free reps, generated mid-set and finish audio, stale cue cancelled",
    left,
  );
} finally {
  await browser.close();
}
