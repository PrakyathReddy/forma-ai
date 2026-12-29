// Fresh guest profile, isolated media, no real microphone or API credits.
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { vision } from "./handPractice.mjs";

const app = process.env.FORMA_URL || "http://127.0.0.1:5180";
assert.match(app, /^http:\/\/(?:localhost|127\.0\.0\.1):\d+$/);
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--use-fake-device-for-media-stream"],
});
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const calls = [];
  let limited = true;
  await p.route(
    /\/(?:@mediapipe_tasks-vision|vision_bundle-[\w-]+)\.js(?:\?.*)?$/,
    (r) => r.fulfill({ contentType: "text/javascript", body: vision }),
  );
  await p.route("**/api/**", (r) => {
    const path = new URL(r.request().url()).pathname;
    if (!path.startsWith("/api/auth/")) calls.push(path);
    return r.fulfill({ status: limited ? 429 : 503, json: {} });
  });
  await p.addInitScript(() => {
    window.gesture = "Open_Palm";
    window.framesSeen = 0;
    window.tracks = [];
    window.played = 0;
    const get = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = async (opts) => {
      if (window.denyCam && opts.video)
        throw new DOMException("Blocked", "NotAllowedError");
      if (window.denyMic && opts.audio)
        throw new DOMException("Blocked", "NotAllowedError");
      const stream = await get(opts);
      window.tracks.push(...stream.getTracks());
      return stream;
    };
    const original = HTMLAudioElement.prototype.play;
    HTMLAudioElement.prototype.play = function () {
      this.addEventListener("playing", () => window.played++, { once: true });
      return original.call(this);
    };
  });
  await p.context().grantPermissions(["camera", "microphone"]);
  await p.goto(app + "/?test=hand");
  const start = p.getByRole("button", { name: "Start hands-free" });
  await p.evaluate(() => (window.denyCam = true));
  await start.click();
  await expect(p.getByText(/Camera unavailable/)).toBeVisible();
  assert.equal(await p.evaluate(() => window.tracks.length), 0);
  assert.deepEqual(calls, []);
  await p.evaluate(() => (window.denyCam = false));
  await start.click();
  await expect(p.getByText(/Voice request limit reached/)).toBeVisible({
    timeout: 10000,
  });
  await expect(p.getByText("Listening", { exact: true })).toHaveCount(0);
  await p.waitForFunction(
    () =>
      window.tracks.length >= 2 &&
      window.tracks.every((t) => t.readyState === "ended"),
  );
  await expect(p.getByRole("switch", { name: "Voice coach" })).toBeChecked();
  await p.evaluate(() => (window.denyMic = true));
  await start.click();
  await expect(p.getByText(/Microphone access blocked/)).toBeVisible();
  await p.waitForFunction(() =>
    window.tracks.every((t) => t.readyState === "ended"),
  );
  await p.evaluate(() => (window.denyMic = false));
  limited = false;
  await start.click();
  await p.waitForFunction(
    () =>
      window.played > 0 &&
      window.tracks.filter((t) => t.readyState === "live").length >= 2,
  );
  await p.getByRole("button", { name: "Stop camera" }).click();
  await p.waitForFunction(() =>
    window.tracks.every((t) => t.readyState === "ended"),
  );
  assert.deepEqual(calls, ["/api/voice-agent", "/api/voice-agent"]);
  console.log(
    "Guest quota, mic cleanup, retry, bundled greeting and stop passed",
  );
} finally {
  await browser.close();
}
