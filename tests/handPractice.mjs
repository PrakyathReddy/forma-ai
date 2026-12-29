import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { prompt } from "./voicePrivacy.mjs";

// Only replace MediaPipe inference. Hold each pose for several real frames
// to exercise the same tracker, camera lifetime and counting as the app.
export const vision = `
  export const FilesetResolver = { forVisionTasks() {} };
  export class GestureRecognizer {
    static HAND_CONNECTIONS = [];
    static createFromOptions() { return new GestureRecognizer(); }
    close() {}
    recognizeForVideo() {
      window.framesSeen++;
      return {
        gestures: [[{categoryName: window.gesture, score:.98}]],
        handedness: [[{categoryName:"Right"}]],
        landmarks: [Array.from({length:21}, (_,i) =>
          ({x:.3+.09*(i%5),y:i===4 && window.gesture==="Thumb_Down" ? .82 : .25+.1*Math.floor(i/5),z:0,visibility:1}))]
      };
    }
  }
`;

export async function checkHandPractice(browser, app, viewport) {
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(5500);
  const errors = [],
    spoken = [],
    calls = [],
    replies = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const btn = (name) => page.getByRole("button", { name, exact: true });
  const count = page.locator(".hand-count b, .practice-summary strong b");
  const check = page.locator(".voice-check");
  const listening = page.locator('.voice-check[data-phase="listening"]');
  const snapshot = () => page.evaluate(() => ({ ...localStorage }));
  const release = () =>
    page.waitForFunction(() =>
      window.tracks.every((t) => t.readyState === "ended"),
    );
  async function show(name, frames = 0) {
    await page.evaluate((g) => {
      window.gesture = g;
      window.framesSeen = 0;
    }, name);
    if (frames)
      await page.waitForFunction((n) => window.framesSeen >= n, frames);
  }
  async function hold(name) {
    await show(name, 5);
    await expect(page.locator(".camera span")).toHaveText(
      name === "Open_Palm" ? "Make a loose fist" : "Open your hand again",
    );
  }
  async function squeeze(n) {
    await hold("Open_Palm");
    await hold("Closed_Fist");
    await expect(page.locator(".rep-orbit")).toHaveAttribute("data-gap", "42");
    await expect(count).toHaveText(String(n - 1));
    await show("Open_Palm");
    await expect(count).toHaveText(String(n));
    await expect(page.locator(".rep-orbit")).toHaveAttribute(
      "data-result",
      "hand",
    );
  }
  async function answer(n) {
    await listening.waitFor();
    await expect(count).toHaveText(String(n));
    await expect(check).toBeHidden();
    assert.equal(
      await page.evaluate(() =>
        window.tracks.some(
          (t) => t.kind === "audio" && t.readyState === "live",
        ),
      ),
      false,
      "the microphone must close after each reply",
    );
  }
  try {
    await page.route(
      /\/(?:@mediapipe_tasks-vision|vision_bundle-[\w-]+)\.js(?:\?.*)?$/,
      (r) => r.fulfill({ contentType: "text/javascript", body: vision }),
    );
    await page.route("**/api/**", (r) => {
      const name = r.request().url().split("/").pop();
      calls.push(name);
      if (name === "speak") {
        spoken.push(r.request().postDataJSON().text);
        return r.fulfill({ contentType: "audio/wav", body: prompt });
      }
      if (name === "listen" && replies.length)
        return r.fulfill({ json: { text: replies.shift() } });
      errors.push("Unexpected request to " + name);
      return r.abort();
    });
    await page.addInitScript(() => {
      window.tracks = [];
      window.locks = 0;
      Object.defineProperty(navigator, "wakeLock", {
        value: {
          async request() {
            window.locks++;
            return {
              async release() {
                window.locks--;
              },
            };
          },
        },
      });
      window.gesture = "Open_Palm";
      let audio;
      // Keep the mock stable even where the browser recreates mediaDevices.
      Object.defineProperty(navigator, "mediaDevices", { value: {} });
      navigator.mediaDevices.getUserMedia = async ({ video }) => {
        if (video) {
          if (window.denyCamera) {
            window.denied++;
            throw new DOMException("No camera access", "NotAllowedError");
          }
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 360;
          const ctx = canvas.getContext("2d");
          const stream = canvas.captureStream(24);
          window.tracks.push(...stream.getTracks());
          const timer = setInterval(
            () =>
              stream.active ? ctx.fillRect(0, 0, 1, 1) : clearInterval(timer),
            40,
          );
          return stream;
        }
        if (window.denyMic)
          throw new DOMException("No mic access", "NotAllowedError");
        const ctx = (audio ??= new AudioContext());
        await ctx.resume();
        const output = ctx.createMediaStreamDestination();
        window.tracks.push(...output.stream.getTracks());
        const tone = ctx.createOscillator();
        tone.connect(output);
        tone.start(ctx.currentTime + 0.2);
        tone.stop(ctx.currentTime + (window.longReply ? 6 : 0.6));
        return output.stream;
      };
    });
    // Exercise short reply windows on browsers without AudioWorklet support.
    await page.addInitScript(() => {
      window.AudioWorkletNode = undefined;
    });
    await page.goto(app);
    const invite = page.getByRole("button", {
      name: /Try Forma in 30 seconds/,
    });
    await expect(invite).toBeInViewport({ ratio: 1 });
    await invite.click();
    await btn("Start hands-free").waitFor();
    assert.equal(await page.evaluate(() => window.tracks.length), 0);
    await btn("Back to home").click();
    await expect(invite).toBeVisible();
    await btn("Exercises").click();
    const initial = await snapshot();
    await btn("Hand test").click();
    await btn("Start hands-free").waitFor();
    assert.equal(await page.evaluate(() => window.tracks.length), 0);
    await expect(btn("Start camera")).toHaveCount(0);
    await page.getByRole("switch", { name: "Voice coach" }).uncheck();
    await btn("Start camera").click();
    await expect(count).toHaveText("0");
    for (let n = 1; n <= 5; n++) await squeeze(n);
    await btn("Test again").waitFor();
    await release();
    await expect(page.locator(".practice-summary .measured")).toHaveCount(5);
    await expect(page.locator(".pace-stats dd")).toHaveCount(3);
    await expect(btn("Explore full-body biomechanics")).toBeVisible();
    assert.equal(spoken.length, 0);
    assert.deepEqual(await snapshot(), initial);
    await btn("Test again").click();
    await expect(count).toHaveText("0");
    await squeeze(1);
    await btn("Reset").click();
    await hold("Open_Palm");
    await expect(count).toHaveText("0");
    assert.ok(
      await page.evaluate(() => window.tracks.every((t) => t.kind === "video")),
    );
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        value: true,
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await release();
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await btn("Back to exercises").click();
    await release();
    assert.deepEqual(await snapshot(), initial);
    assert.deepEqual(calls, []);

    // One explicit opt-in. Two complete rounds driven by camera and voice.
    await btn("Hand test").click();
    await btn("Start hands-free").waitFor();
    await release();
    replies.push(
      "Start.",
      viewport.width === 390 ? "How long did that take?" : "How was that rep?",
      "Yes.",
      "Again.",
      "Yes.",
      "Done.",
    );
    await btn("Start hands-free").click();
    await answer(0);
    assert.equal(await page.evaluate(() => window.locks), 1);
    for (let round = 1; round <= 2; round++) {
      await expect(count).toHaveText("0");
      await squeeze(1);
      assert.equal(
        calls.filter((x) => x === "listen").length,
        round === 1 ? 1 : 4,
      );
      await squeeze(2);
      await answer(2);
      await expect(page.locator(".hand-count .measured")).toHaveCount(2);
      if (round === 1) {
        const elapsed = await page
          .locator(".hand-count .measured strong")
          .last()
          .innerText();
        assert.ok(
          spoken.some((line) =>
            line?.includes("about " + elapsed.slice(0, -1) + " seconds"),
          ),
        );
      }
      await squeeze(3);
      await squeeze(4);
      await squeeze(5);
      await answer(5);
    }
    await btn("Start hands-free").waitFor();
    await release();
    assert.equal(await page.evaluate(() => window.locks), 0);
    assert.deepEqual(replies, []);
    assert.deepEqual(await snapshot(), initial);

    // Interrupt a second test from a distance. A held V must fire once,
    // and stopping mid-utterance must discard the entire pending recording.
    replies.push("Start.", "Pause.");
    await btn("Start hands-free").click();
    await answer(0);
    await squeeze(1);
    await show("Victory");
    await answer(1);
    await btn("Resume").waitFor();
    await show("Open_Palm", 5);
    await show("Closed_Fist", 5);
    await show("Open_Palm", 5);
    await expect(count).toHaveText("1");
    await show("Thumb_Up");
    await expect(btn("Resume")).toBeHidden();
    await hold("Open_Palm");
    await expect(count).toHaveText("1");
    await page.evaluate(() => {
      window.longReply = true;
    });
    await show("Victory");
    await listening.waitFor();
    await show("Thumb_Down");
    await btn("Start hands-free").waitFor();
    await release();
    assert.deepEqual(replies, []);
    assert.equal(calls.filter((x) => x === "listen").length, 8);
    assert.deepEqual(await snapshot(), initial);

    if (viewport.width === 390) {
      // No gestures or touches during a stall, a deliberate pause and a
      // return. Advance only the idle periods, never the voice recordings.
      await page.clock.install();
      await page.goto(app + "/?test=hand");
      replies.push("Start.", "Pause.", "Resume.", "Stop.");
      await btn("Start hands-free").click();
      await answer(0);
      await squeeze(1);
      await page.clock.fastForward(15100);
      await answer(1);
      await btn("Resume").waitFor();
      await page.clock.fastForward(15100);
      await answer(1);
      await squeeze(2);
      await answer(2);
      await btn("Start hands-free").waitFor();
      await release();
      assert.equal(await page.evaluate(() => window.locks), 0);
      assert.deepEqual(replies, []);
      assert.deepEqual(await snapshot(), initial);
    }

    // Losing mic access during a question must preserve measured reps
    // and require an explicit restart before any more camera access.
    await page.goto(app + "/?test=hand");
    replies.push("Start.");
    await btn("Start hands-free").click();
    await answer(0);
    await squeeze(1);
    await page.evaluate(() => {
      window.denyMic = true;
    });
    await squeeze(2);
    await btn("Continue with camera").waitFor();
    await release();
    const beforeRetry = calls.length;
    await btn("Continue with camera").click();
    await squeeze(3);
    await squeeze(4);
    await squeeze(5);
    await btn("Test again").waitFor();
    await release();
    await expect(page.locator(".practice-summary .measured")).toHaveCount(5);
    assert.equal(calls.length, beforeRetry);
    await page.goto(app + "/?test=hand");
    // A rejected permission must leave us idle, even after re-entering.
    await page.evaluate(() => {
      window.denyCamera = true;
      window.denied = 0;
    });
    await btn("Start hands-free").click();
    await page.waitForFunction(() => window.denied > 0);
    await btn("Start hands-free").waitFor();
    await release();
    await btn("Back to exercises").click();
    await btn("Hand test").click();
    await btn("Start hands-free").waitFor();
    await release();
    assert.equal(await page.evaluate(() => window.denied), 1);
    assert.deepEqual(await snapshot(), initial);

    // Go home from a direct hand-test link during a reply. Navigation must
    // discard the recording and leave no open devices or practice history.
    await page.goto(app + "/?test=hand");
    await page.evaluate(() => {
      window.longReply = true;
    });
    const beforeHome = calls.length;
    await btn("Start hands-free").click();
    await listening.waitFor();
    await page.locator("header .brand img").click();
    await btn("Start hands-free workout").waitFor();
    await expect(btn("Studio")).toHaveAttribute("aria-current", "page");
    assert.equal(new URL(page.url()).searchParams.has("test"), false);
    await release();
    assert.equal(await page.evaluate(() => window.locks), 0);
    assert.deepEqual(calls.slice(beforeHome), ["speak"]);
    assert.deepEqual(await snapshot(), initial);
    assert.deepEqual(errors, []);
    console.log(
      viewport.width,
      "hand practice, voice repeat, gesture pause/resume/stop, track cleanup and unchanged storage passed",
    );
  } finally {
    await page.close();
  }
}
