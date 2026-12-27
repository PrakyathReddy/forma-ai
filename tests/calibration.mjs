import assert from "node:assert/strict";
import { vision } from "./movement.mjs";
import { prompt } from "./voicePrivacy.mjs";

// Real browser Camera, Session and microphone windows; deterministic pose and
// audio only. No credentials, uploads or external calls.
export async function checkCalibration(browser, app) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(12000);
  const errors = [],
    spoken = [];
  const button = (name) => page.getByRole("button", { name, exact: true });
  const requests = () => page.evaluate(() => window.mics);
  const pose = (angle) =>
    page.evaluate((angle) => {
      window.knee = angle;
    }, angle);
  const camera = page.locator(".camera span");
  try {
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(
      /\/(?:@mediapipe_tasks-vision|vision_bundle-[\w-]+)\.js(?:\?.*)?$/,
      (r) => r.fulfill({ contentType: "text/javascript", body: vision }),
    );
    await page.route("**/api/**", async (r) => {
      if (r.request().url().endsWith("/speak")) {
        spoken.push(r.request().postDataJSON().text);
        return r.fulfill({ contentType: "audio/wav", body: prompt });
      }
      if (r.request().url().endsWith("/listen"))
        return r.fulfill({ json: { text: "continue" } });
      errors.push("Unexpected API call");
      return r.abort();
    });
    await page.addInitScript(() => {
      window.knee = null;
      window.mics = 0;
      window.cameraTracks = [];
      const audio = new AudioContext();
      navigator.mediaDevices.getUserMedia = async ({ video }) => {
        if (video) {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 360;
          const ctx = canvas.getContext("2d");
          const stream = canvas.captureStream(25);
          window.cameraTracks.push(stream.getVideoTracks()[0]);
          const timer = setInterval(() => {
            if (!stream.active) clearInterval(timer);
            else ctx.fillRect(0, 0, 1, 1);
          }, 40);
          return stream;
        }
        window.mics++;
        await audio.resume();
        const out = audio.createMediaStreamDestination();
        const source = audio.createOscillator();
        source.connect(out);
        source.start(audio.currentTime + 0.2);
        source.stop(audio.currentTime + 0.65);
        return out.stream;
      };
    });
    await page.goto(app);
    await button("Start hands-free").click();
    await camera.filter({ hasText: /Step fully/ }).waitFor();
    await page.waitForTimeout(1800);
    assert.equal(await requests(), 0);
    assert.ok(spoken.some((s) => s.includes("whole body")));
    await pose(175);
    await button("Pause").waitFor();
    assert.equal(await requests(), 1);
    await camera.filter({ hasText: /175°/ }).waitFor();
    await page.waitForTimeout(350);
    await pose(75);
    await camera.filter({ hasText: /75°/ }).waitFor();
    await page.waitForTimeout(430);
    await pose(175);
    await camera.filter({ hasText: /175°/ }).waitFor();
    await page.waitForFunction(
      () => document.querySelector(".tally b")?.textContent === "1",
    );
    await pose(null);
    await page.getByRole("heading", { name: "Getting ready" }).waitFor();
    // The loss must not trigger a listening window or discard the counted rep.
    assert.equal(await requests(), 1);
    assert.equal(
      await page.evaluate(
        () => JSON.parse(localStorage["forma.inProgress"]).camera,
      ),
      1,
    );
    await pose(175);
    await button("Pause").waitFor();
    assert.equal(await requests(), 2);
    assert.equal(await page.locator(".tally b").innerText(), "1");
    await pose(null);
    await button("Use manual counting instead").waitFor();
    await button("Use manual counting instead").click();
    await button("Resume").waitFor();
    await page.waitForFunction(() =>
      window.cameraTracks.every((t) => t.readyState === "ended"),
    );
    assert.equal(await requests(), 2);
    assert.equal(await page.locator(".tally b").innerText(), "1");
    await button("Resume").click();
    await button("1 rep").click();
    assert.equal(
      await page.locator(".count-sources").innerText(),
      "1 camera · 1 manual",
    );
    assert.deepEqual(errors, []);
    console.log(
      "Camera calibration, sustained loss, no mic until ready, automatic recovery and manual fallback passed",
    );
  } finally {
    await page.close();
  }
}
