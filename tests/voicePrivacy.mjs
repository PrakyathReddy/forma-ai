import assert from "node:assert/strict";
import { vision } from "./movement.mjs";

// 100 ms of silence, 8 kHz mono PCM. Let the browser decode and finish a
// real prompt so opening the mic at play() instead of ended fails this test.
export const prompt = Buffer.concat([
  Buffer.from(
    "UklGRmQGAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YUAGAAA=",
    "base64",
  ),
  Buffer.alloc(1600),
]);

export async function checkVoicePrivacy(browser, app, viewport) {
  for (const mode of [
    "camera-denied",
    "blocked",
    "denied",
    "late",
    "mute",
    "hidden",
    "silence",
  ]) {
    const page = await browser.newPage({ viewport });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const errors = [],
      calls = [];
    page.setDefaultTimeout(4000);
    page.on("pageerror", (e) => errors.push(e.message));
    try {
      await page.route(
        /\/(?:@mediapipe_tasks-vision|vision_bundle-[\w-]+)\.js(?:\?.*)?$/,
        (r) => r.fulfill({ contentType: "text/javascript", body: vision }),
      );
      await page.route("**/api/**", (route) => {
        const endpoint = route.request().url().split("/").at(-1);
        calls.push(endpoint);
        return endpoint === "speak"
          ? route.fulfill({ contentType: "audio/wav", body: prompt })
          : route.abort();
      });
      await page.addInitScript((mode) => {
        const audit = (window.audit = {
          played: 0,
          ended: 0,
          early: false,
          requests: 0,
        });
        const play = HTMLMediaElement.prototype.play;
        HTMLAudioElement.prototype.play = function () {
          audit.played++;
          if (mode === "blocked")
            return Promise.reject(
              new DOMException("Blocked", "NotAllowedError"),
            );
          this.addEventListener("ended", () => audit.ended++, {
            capture: true,
            once: true,
          });
          return play.call(this);
        };
        Object.defineProperty(navigator, "mediaDevices", { value: {} });
        navigator.mediaDevices.getUserMedia = async ({ audio }) => {
          if (!audio) {
            if (mode === "camera-denied")
              throw new DOMException("No camera", "NotAllowedError");
            window.knee = 175;
            const canvas = document.createElement("canvas");
            const context = canvas.getContext("2d");
            const stream = canvas.captureStream(15);
            window.camera = stream.getVideoTracks()[0];
            const timer = setInterval(() => {
              if (stream.active) context.fillRect(0, 0, 1, 1);
              else clearInterval(timer);
            }, 60);
            return stream;
          }
          audit.requests++;
          if (!audit.ended || audit.ended !== audit.played) audit.early = true;
          if (mode === "denied")
            throw new DOMException("No microphone", "NotAllowedError");
          const ctx = new AudioContext();
          await ctx.resume();
          const dest = ctx.createMediaStreamDestination();
          window.track = dest.stream.getAudioTracks()[0];
          // Exercise cancellation with actual non-silent mic data.
          if (mode === "mute" || mode === "hidden") {
            const tone = ctx.createOscillator();
            tone.connect(dest);
            tone.start();
          }
          if (mode === "late")
            await new Promise((resolve) => (window.grant = resolve));
          audit.grantedAt = performance.now();
          return dest.stream;
        };
      }, mode);
      if (mode === "silence") await page.clock.install();
      // Exercise short reply windows on browsers without AudioWorklet support.
      await page.addInitScript(() => {window.AudioWorkletNode = undefined;});
      await page.goto(app);
      assert.equal(await page.evaluate(() => window.audit.requests), 0);
      await button("Start hands-free workout").click();
      if (mode === "camera-denied") {
        await button("Resume").waitFor();
        assert.equal(await page.evaluate(() => window.audit.requests), 0);
        assert.deepEqual(calls, []);
        assert.deepEqual(errors, []);
        continue;
      }
      if (mode === "late") {
        await page.waitForFunction(() => !!window.grant);
        await button("Settings").click();
        await button("Close").click();
        await page.evaluate(() => window.grant());
      } else if (mode !== "blocked" && mode !== "denied") {
        await page.locator('.voice-check[data-phase="listening"]').waitFor();
        if (mode !== "silence") {
          // Allow three or more audio analysis frames before interrupting.
          await page.waitForFunction(
            () => performance.now() - window.audit.grantedAt >= 250,
          );
          if (mode === "mute") await button("Toggle voice cues").click();
          else
            await page.evaluate(() => {
              Object.defineProperty(document, "hidden", { value: true });
              document.dispatchEvent(new Event("visibilitychange"));
            });
        }
      }
      await button("Resume").waitFor({
        timeout: mode === "silence" ? 11000 : 4000,
      });
      const audit = await page.evaluate(() => ({
        ...window.audit,
        elapsed: performance.now() - window.audit.grantedAt,
        track: window.track?.readyState,
      }));
      assert.equal(audit.played, 1, mode);
      assert.equal(audit.early, false, mode);
      if (mode === "silence") {
        assert.equal(
          await page.evaluate(() => window.camera.readyState),
          "live",
        );
        await page.clock.fastForward(45100);
        assert.equal(await page.evaluate(() => window.audit.requests), 1);
      }
      await page.waitForFunction(() => window.camera.readyState === "ended");
      assert.equal(audit.requests, mode === "blocked" ? 0 : 1, mode);
      if (mode !== "blocked" && mode !== "denied")
        assert.equal(audit.track, "ended", mode);
      if (mode === "silence") assert.ok(audit.elapsed >= 7900);
      assert.deepEqual(calls, ["speak"], mode + " must not send audio");
      assert.deepEqual(errors, [], mode);
    } finally {
      await page.close();
    }
  }
  console.log(
    viewport.width,
    "voice opt-in, playback, late grant, mute, hidden, silence passed",
  );
}
