// Real MediaRecorder and audio playback, synthetic microphone and mocked
// service replies. No camera, microphone hardware or credentials needed.
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { setupCamera } from "./liftCamera.mjs";
import { prompt } from "./voicePrivacy.mjs";

export async function checkDictate(browser, app) {
  assert.ok(["localhost", "127.0.0.1"].includes(new URL(app).hostname));
  for (const cancel of [false, true]) {
    const page = await browser.newPage({
      viewport: { width: 375, height: 812 },
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    page.setDefaultTimeout(8000);
    const errors = [],
      lines = [],
      calls = [];
    page.on("pageerror", (e) => errors.push(e.message));
    let drafts = 0,
      heard = 0;
    try {
      const auto = !cancel;
      if (auto) await setupCamera(page, app, errors);
      await page.addInitScript((auto) => {
        localStorage["forma.voice"] = "true";
        localStorage["forma.plan"] = JSON.stringify({
          title: "Curl study",
          rounds: 1,
          items: [{ id: 6, reps: auto ? 1 : 8 }],
        });
        window.audit = { tracks: [], early: false };
        const play = HTMLAudioElement.prototype.play;
        HTMLAudioElement.prototype.play = function () {
          window.playing = this;
          return play.call(this);
        };
        const engine = new AudioContext();
        const makeCamera = navigator.mediaDevices.getUserMedia;
        navigator.mediaDevices.getUserMedia = async (opts) => {
          if (auto && opts.video && !opts.audio) return makeCamera(opts);
          if (opts.video || !opts.audio) throw Error("Unexpected device");
          if (
            !window.playing?.ended ||
            window.audit.tracks.some((t) => t.readyState === "live")
          )
            window.audit.early = true;
          await engine.resume();
          const out = engine.createMediaStreamDestination();
          const tone = engine.createOscillator();
          tone.connect(out);
          tone.start(engine.currentTime + 0.15);
          tone.stop(engine.currentTime + 0.5);
          window.audit.tracks.push(out.stream.getAudioTracks()[0]);
          return out.stream;
        };
      }, auto);
      await page.route("**/api/**", async (route) => {
        const req = route.request(),
          path = new URL(req.url()).pathname;
        if (path === "/api/speak") {
          lines.push(req.postDataJSON().text);
          return route.fulfill({ body: prompt, contentType: "audio/wav" });
        }
        if (!["/api/dictate", "/api/listen"].includes(path))
          return route.abort();
        assert.equal(req.headers()["x-forma"], "1");
        assert.match(req.headers()["content-type"], /^audio\//);
        assert.ok(req.postDataBuffer().length > 0);
        if (auto && path === "/api/listen" && drafts === 0)
          return route.fulfill({ json: { text: "Start." } });
        calls.push(path);
        return path === "/api/dictate"
          ? route.fulfill({
              json: {
                kind: "proposal",
                kg: ++drafts === 1 ? 12 : 12.5,
                effort: 8,
              },
            })
          : route.fulfill({
              json: {
                text:
                  ++heard === 1
                    ? "Actually twelve and a half kilos, effort eight"
                    : "Yes.",
              },
            });
      });
      const click = (name) =>
        page.getByRole("button", { name, exact: true }).click();
      // Exercise short reply windows on browsers without AudioWorklet support.
      await page.addInitScript(() => {window.AudioWorkletNode = undefined;});
      await page.goto(app);
      await click("Settings");
      if (auto) {
        await page.getByRole("checkbox", { name: /Log sets by voice/ }).check();
        await click("Close");
        await click("Start hands-free workout");
        await expect(page.locator(".tally b")).toHaveText("0", {
          timeout: 12000,
        });
        await page.evaluate(() => {
          window.curlStart = performance.now();
        });
        await page.locator(".finish").waitFor({ timeout: 12000 });
      } else {
        await click("Start manually");
        await click("Begin set");
        await click("Log all 8 reps");
        await page
          .getByRole("button", { name: "Dictate set details" })
          .waitFor();
      }
      const details = () =>
        page.evaluate(
          () => JSON.parse(localStorage["forma.activity"])[0].training[0],
        );
      const initial = await details();
      if (auto) assert.equal(initial.camera, 1);
      else {
        assert.equal(await page.evaluate(() => window.audit.tracks.length), 0);
        await click("Dictate set details");
      }
      const listening = page.locator('.dictate-panel[data-phase="listening"]');
      await listening.waitFor();
      await expect(
        page.getByRole("button", { name: "Get Sarvam recap" }),
      ).toBeDisabled();
      if (cancel) {
        await click("Stop voice logging");
        await expect(page.locator(".set-editor")).toContainText(
          "Voice logging stopped",
        );
        assert.deepEqual(await details(), initial);
        assert.deepEqual(calls, []);
      } else {
        await expect(page.locator(".dictate-panel")).toContainText(
          "12.5 kilograms",
          { timeout: 12000 },
        );
        assert.deepEqual(await details(), initial);
        await expect(page.locator(".set-editor")).toContainText(
          "Set details saved",
          { timeout: 10000 },
        );
        assert.deepEqual(await details(), { ...initial, kg: 12.5, effort: 8 });
        assert.ok(lines.some((line) => line.includes("12 kilograms")));
        assert.ok(
          lines.findIndex((line) => line.includes("Workout complete")) >= 0,
        );
        assert.ok(
          lines.findIndex((line) => line.includes("Workout complete")) <
            lines.findIndex((line) => line.includes("Tell me total kilograms")),
        );
        assert.deepEqual(calls, [
          "/api/dictate",
          "/api/listen",
          "/api/dictate",
          "/api/listen",
        ]);
      }
      const audit = await page.evaluate(() => ({
        early: window.audit.early,
        closed: window.audit.tracks.every((t) => t.readyState === "ended"),
      }));
      assert.deepEqual(audit, { early: false, closed: true });
      assert.deepEqual(errors, []);
      console.log(
        cancel
          ? "Dictate cancellation released microphone, no clip sent"
          : "Dictate automatic opt-in after camera workout, correction and voice confirmation passed",
      );
    } finally {
      await page.close();
    }
  }
}
if (import.meta.main) {
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
  });
  try {
    await checkDictate(
      browser,
      process.env.FORMA_URL || "http://127.0.0.1:5180",
    );
  } finally {
    await browser.close();
  }
}
