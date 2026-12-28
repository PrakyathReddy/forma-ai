import assert from "node:assert/strict";
import { initial } from "../src/domain.ts";
import { framingSpeech } from "../src/framingCopy.ts";
import { prompts } from "../src/voicePrompts.ts";
import { startWorkout } from "../src/workout.ts";
import { vision } from "./movement.mjs";
import { prompt } from "./voicePrivacy.mjs";

export async function checkCalibration(browser, app) {
  const lang = "te-IN";
  const hint = framingSpeech(lang, 0, "empty");
  const question = prompts(lang).question("ready", startWorkout(initial));
  const long = Buffer.concat([prompt, Buffer.alloc(16_000 * 10)]);
  long.writeUInt32LE(long.length - 8, 4);
  long.writeUInt32LE(long.length - 44, 40);

  for (const mode of [
    "align",
    "manual",
    "timeout",
    "silent",
    "silent-denied",
  ]) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      serviceWorkers: "block",
    });
    page.setDefaultTimeout(4500);
    const errors = [],
      spoken = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const button = (name) => page.getByRole("button", { name, exact: true });
    const aligned = (status) =>
      page.locator(`.camera[data-alignment="${status}"]`).waitFor();
    const pose = async (angle, status) => {
      await page.evaluate((angle) => {
        window.knee = angle;
      }, angle);
      await aligned(status);
    };
    try {
      await page.route("**/*", (route) => {
        const req = route.request(),
          url = new URL(req.url());
        if (url.origin !== new URL(app).origin) return route.abort();
        if (
          /\/(?:@mediapipe_tasks-vision|vision_bundle-[\w-]+)\.js$/.test(
            url.pathname,
          )
        )
          return route.fulfill({
            contentType: "text/javascript",
            body: vision,
          });
        if (url.pathname === "/api/speak") {
          spoken.push(req.postDataJSON());
          return route.fulfill({
            contentType: "audio/wav",
            body: mode === "manual" ? long : prompt,
          });
        }
        if (url.pathname.startsWith("/api/") || req.method() !== "GET") {
          errors.push(url.pathname);
          return route.abort();
        }
        return route.continue();
      });
      await page.clock.install();
      await page.addInitScript(() => {
        window.knee = null;
        window.ended = 0;
        window.micOpens = [];
        const play = HTMLAudioElement.prototype.play;
        HTMLAudioElement.prototype.play = function () {
          window.player = this;
          // Audit before the app's onended handler resumes the voice turn.
          this.addEventListener("ended", () => window.ended++, {
            capture: true,
            once: true,
          });
          return play.call(this);
        };
        navigator.mediaDevices.getUserMedia = async ({ audio }) => {
          if (audio) {
            window.micOpens.push(window.ended);
            return new AudioContext().createMediaStreamDestination().stream;
          }
          if (window.cameraDenied)
            throw new DOMException("No camera", "NotAllowedError");
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 360;
          const ctx = canvas.getContext("2d");
          const stream = canvas.captureStream(20);
          window.camera = stream.getVideoTracks()[0];
          const timer = setInterval(() => {
            if (stream.active) ctx.fillRect(0, 0, 1, 1);
            else clearInterval(timer);
          }, 50);
          return stream;
        };
      });
      const silent = mode.startsWith("silent");
      if (mode === "silent-denied")
        await page.addInitScript(() => {
          window.cameraDenied = true;
        });
      // Exercise short reply windows on browsers without AudioWorklet support.
      await page.addInitScript(() => {window.AudioWorkletNode = undefined;});
      await page.goto(app);
      if (silent) await button("Voice guidance").click();
      await page.getByLabel("Coaching language").selectOption(lang);
      await button("Start hands-free workout").click();
      if (silent) {
        if (mode === "silent-denied") {
          await page
            .getByText(/Camera unavailable/)
            .first()
            .waitFor();
          await button("Resume").click();
          await button("1 rep").click();
          assert.equal(await page.locator(".tally b").textContent(), "1");
        } else {
          await aligned("empty");
          await page.clock.fastForward(2000);
          await pose(75, "start");
          await button("Use manual counting").waitFor();
          await pose(175, "steady");
          await button("Pause").waitFor();
          await aligned("ready");
          await page.waitForTimeout(320);
          // A momentary false stop during a real rep must not discard the
          // cycle. A thumbs up cannot interrupt a set that's already active.
          await page.evaluate(() => (window.knee = 78));
          await page.waitForTimeout(250);
          await page.evaluate(() => (window.commandGesture = "Thumb_Down"));
          await page
            .locator(".camera span")
            .filter({ hasText: "Hold to stop" })
            .waitFor();
          await page.evaluate(() => (window.commandGesture = "Thumb_Up"));
          await page.waitForTimeout(340);
          await page.evaluate(() => (window.knee = 175));
          await page.waitForFunction(
            () => document.querySelector(".tally b")?.textContent === "1",
          );
          // A tentative command overlaps the actual return. It must
          // neither complete early nor swallow the rep when withdrawn.
          await page.evaluate(() => {
            window.commandGesture = undefined;
            window.knee = 78;
          });
          await page.waitForTimeout(380);
          await page.evaluate(() => (window.commandGesture = "Thumb_Down"));
          await page
            .locator(".camera span")
            .filter({ hasText: "Hold to stop" })
            .waitFor();
          await page.evaluate(() => (window.knee = 175));
          await page.waitForTimeout(240);
          assert.equal(await page.locator(".tally b").textContent(), "1");
          await page.evaluate(() => (window.commandGesture = undefined));
          await page.waitForFunction(
            () => document.querySelector(".tally b")?.textContent === "2",
          );
          await page.evaluate(() => (window.commandGesture = "Victory"));
          await button("Resume").waitFor();
          await page.evaluate(() => (window.commandGesture = "Thumb_Up"));
          await button("Pause").waitFor();
          await aligned("ready");
          await page.waitForTimeout(270);
          await page.evaluate(() => {
            window.commandGesture = undefined;
            window.knee = 78;
          });
          await page.waitForTimeout(320);
          // A sustained stop takes priority over the returning knee.
          await page.evaluate(() => (window.commandGesture = "Thumb_Down"));
          await page
            .locator(".camera span")
            .filter({ hasText: "Hold to stop" })
            .waitFor();
          await page.evaluate(() => (window.knee = 175));
          await button("Back to studio").waitFor();
          await page.waitForFunction(
            () => window.camera.readyState === "ended",
          );
          assert.equal(
            await page.evaluate(
              () => JSON.parse(localStorage["forma.activity"])[0].camera,
            ),
            2,
          );
        }
        assert.deepEqual(await page.evaluate(() => window.micOpens), []);
        assert.deepEqual(spoken, []);
        assert.deepEqual(errors, []);
        continue;
      }
      await aligned("empty");
      await button("Use manual counting").waitFor();
      await page.clock.fastForward(1400);
      if (mode === "manual") {
        await page.waitForFunction(
          () => window.player && !window.player.paused,
        );
        await button("Use manual counting").click();
        await button("Begin set").waitFor();
        await page.clock.fastForward(46000);
        assert.ok(
          await page.evaluate(
            () => window.player.paused && !window.player.ended,
          ),
        );
      } else {
        await page.waitForFunction(() => window.ended === 1);
        // Even past the usual 15-second inactivity check, a missing
        // person should get no further prompts or microphone requests.
        await page.clock.fastForward(16000);
        await aligned("empty");
        assert.deepEqual(spoken, [{ text: hint, lang }]);
        assert.deepEqual(await page.evaluate(() => window.micOpens), []);
        if (mode === "align") {
          // A bent knee and a glimpse of neutral interrupted by occlusion
          // cannot authorize a question. Only a fresh stable start can.
          await pose(75, "start");
          await pose(175, "steady");
          await pose(null, "empty");
          assert.deepEqual(spoken, [{ text: hint, lang }]);
          await pose(175, "steady");
          await page.locator('.voice-check[data-phase="listening"]').waitFor();
        } else {
          await page.clock.fastForward(28000);
          await button("Resume").waitFor();
          await page.getByText(/Camera off after 45 seconds/).waitFor();
        }
      }
      if (mode !== "align")
        await page.waitForFunction(() => window.camera.readyState === "ended");
      const expected = mode === "align" ? [hint, question] : [hint];
      assert.deepEqual(
        spoken,
        expected.map((text) => ({ text, lang })),
        mode,
      );
      assert.deepEqual(
        await page.evaluate(() => window.micOpens),
        mode === "align" ? [2] : [],
        mode,
      );
      assert.deepEqual(errors, [], mode);
    } finally {
      await page.close();
    }
  }
  console.log(
    "Camera setup · Telugu guidance, occlusion, mic timing, manual fallback, silent counting, gestures, camera denial and timeout passed",
  );
}
