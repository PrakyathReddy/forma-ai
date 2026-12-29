import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { liftCue } from "../src/liftCues.ts";
import { prompt } from "./voicePrivacy.mjs";
import { vision } from "./movement.mjs";

// A real WAV long enough for the next simulated rep to interrupt playback.
const longPrompt = Buffer.concat([prompt, Buffer.alloc(16000 * 15)]);
longPrompt.writeUInt32LE(longPrompt.length - 8, 4);
longPrompt.writeUInt32LE(longPrompt.length - 44, 40);

// Mock only the pose inference. This profile has a fixed upper arm and a
// forearm of length 0.16 video heights. The source isn't square, so a failure
// to convert the horizontal coordinate would distort the measured angles.
const curls = `${vision}
  PoseLandmarker.prototype.detectForVideo = (video, now) => {
    if (window.lost) return {landmarks: []};
    const elapsed = now - (window.curlStart ?? Infinity);
    // 170° → 52° in 1.28 s, hold 0.56 s, ease back over 1.92 s.
    const lower = window.lowerMs ?? 1920;
    const t = Math.max(0, Math.min(1, elapsed / 1280, (1840 + lower - elapsed) / lower));
    const theta = (111 + 59 * Math.cos(Math.PI * t)) * Math.PI / 180;
    const pose = Array.from({length:33}, () => ({ x: 0, y: 0, visibility: 0 }));
    for (const [i, y] of [[0,.15], [11,.25], [13,.42], [23,.5],
                          [25,.7], [27,.88], [29,.916]]) {
      pose[i] = {x:.5, y, visibility:.95};
    }
    pose[15] = {
      x:.5 + .16 * video.videoHeight / video.videoWidth * Math.sin(theta),
      y:.42 - .16 * Math.cos(theta),
      visibility:.95
    };
    if(window.hipHidden)pose[23].visibility=0;
    if (window.steppedBack) for (const p of pose) {
      if (!p.visibility) continue;
      p.x = .5 + .8 * (p.x - .5);
      p.y = .5 + .8 * (p.y - .5);
    }
    return {landmarks: [pose]};
  };
`;

export async function setupCamera(page, app, errors, speak, listen) {
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(app).origin) return route.abort();
    if (
      /\/(?:@mediapipe_tasks-vision|vision_bundle-[\w-]+)\.js$/.test(
        url.pathname,
      )
    )
      return route.fulfill({ contentType: "text/javascript", body: curls });
    if (speak && url.pathname === "/api/speak") return speak(route);
    if (listen && url.pathname === "/api/listen") return listen(route);
    if (
      url.pathname.startsWith("/api/") ||
      route.request().method() !== "GET"
    ) {
      errors.push(url.pathname);
      return route.abort();
    }
    return route.continue();
  });
  await page.clock.install({ time: new Date("2026-12-27T05:00:00Z") });
  await page.addInitScript(() => {
    window.micRequests = 0;
    // The virtual clock advances faster than real-time canvas streaming.
    Object.defineProperty(
      HTMLVideoElement.prototype,
      "requestVideoFrameCallback",
      {
        value: undefined,
      },
    );
    Object.defineProperty(HTMLVideoElement.prototype, "currentTime", {
      get: () => performance.now() / 1000,
    });
    navigator.mediaDevices.getUserMedia = async ({ video, audio }) => {
      if (audio) window.micRequests++;
      if (!video || audio) throw Error("Expected silent camera only");
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 480;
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
}

export async function checkLiftCamera(browser, app) {
  await checkCalibratedCurls(browser, app, false);
  await checkQuickLift(browser, app);
  await checkCalibratedCurls(browser, app, true);
  await checkExampleAndEyesFree(browser, app);
}

export async function checkExampleAndEyesFree(browser, app) {
  const page = await browser.newPage({
    viewport: { width: 360, height: 700 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const errors = [],
    spoken = [];
  const correction = liftCue("en-IN", "lower");
  const requests = () => spoken.filter((text) => text === correction).length;
  page.setDefaultTimeout(9500);
  page.on("pageerror", (e) => errors.push(e.message));
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  try {
    await setupCamera(
      page,
      app,
      errors,
      (route) => {
        const { text } = route.request().postDataJSON();
        spoken.push(text);
        return route.fulfill({
          contentType: "audio/wav",
          body: text === correction && requests() === 1 ? longPrompt : prompt,
        });
      },
      (route) => route.fulfill({ json: { text: "start" } }),
    );
    await page.goto(app + "?demo=replay");
    const selector = page.getByLabel("Exercise to track");
    for (const id of [0, 1, 5, 7, 8, 6]) {
      await selector.selectOption(String(id));
      await expect(
        page.getByRole("region", { name: "Illustrated comparison" }),
      ).toBeVisible();
      assert.equal(await page.locator(".replay-plot g > path").count(), 2);
      const phases = page.getByRole("button", {
        name: "Match phases",
        exact: true,
      });
      await expect(phases).toHaveAttribute("aria-pressed", "true");
      if (id === 1) {
        const current = page.locator(".rep-current b"),
          prior = page.locator(".rep-prior b");
        await expect(prior).toHaveText(await current.innerText());
        await click("Elapsed time");
        await expect(prior).not.toHaveText(await current.innerText());
        await phases.click();
        await expect(prior).toHaveText(await current.innerText());
      }
      await expect(page.locator(".rep-evidence")).toHaveCount(0);
      assert.ok(
        await page
          .locator("dialog")
          .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      );
    }
    assert.deepEqual(
      await page.evaluate(() => [
        !!window.camera,
        window.micRequests,
        !!localStorage["forma.activity"],
        !!localStorage["forma.inProgress"],
      ]),
      [false, 0, false, false],
    );
    assert.deepEqual(spoken, []);
    await page.evaluate(() => {
      const makeVideo = navigator.mediaDevices.getUserMedia;
      window.ticks = [];
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...args) {
        if ([880, 392].includes(this.frequency.value))
          window.ticks.push(this.frequency.value);
        return start.apply(this, args);
      };
      navigator.mediaDevices.getUserMedia = async (opts) => {
        if (opts.video) return makeVideo(opts);
        window.micRequests++;
        const ctx = new AudioContext();
        await ctx.resume();
        const stream = ctx.createMediaStreamDestination(),
          source = ctx.createOscillator();
        source.connect(stream);
        source.start(ctx.currentTime + 0.2);
        source.stop(ctx.currentTime + 0.65);
        return stream.stream;
      };
    });
    await page.route("**/api/voice-agent", (r) =>
      r.fulfill({ status: 503, json: {} }),
    );
    const openings = [];
    await page.route("**/api/coach", (route) => {
      const data = route.request().postDataJSON();
      if (data.kind === "encouragement") return route.fulfill({ json: {} });
      openings.push(data);
      return route.fulfill({ json: { line: "Start at your pace." } });
    });
    await click("Back to exercise guide");
    await click("Open camera preview");
    await click("Start hands-free");
    await page.getByRole("button", { name: "Pause", exact: true }).waitFor();
    // Let the synthetic "start" utterance finish. The coach must never
    // interrupt a user turn to deliver a form observation.
    await page.waitForResponse((r) => r.url().endsWith("/api/listen"));
    await page.getByText("Listening", { exact: true }).waitFor();
    await page.clock.pauseAt(new Date("2026-12-27T05:00:10Z"));
    await page.evaluate(() => {
      const play = HTMLAudioElement.prototype.play;
      HTMLAudioElement.prototype.play = function () {
        window.cueAudio = this;
        this.addEventListener("ended", () => (window.delivered = this), {
          once: true,
        });
        return play.call(this);
      };
    });
    // Three comparable recoveries. The first cue is interrupted, the retry
    // finishes, and the third correction is suppressed by the cooldown.
    const timings = [560, 1920, 560, 1920, 560, 1920, 560, 1920];
    for (const [i, lower] of timings.entries()) {
      await page.evaluate(
        ({ i, lower }) => {
          window.curlStart = performance.now();
          window.lowerMs = lower;
          window.hipHidden = i === 6;
        },
        { i, lower },
      );
      await page.clock.runFor(1840 + lower + 510);
      if (i === 0) {
        await expect
          .poll(() =>
            page.evaluate(
              () => window.cueAudio?.duration > 10 && !window.cueAudio.paused,
            ),
          )
          .toBe(true);
      }
      if (i === 2) {
        await expect.poll(requests).toBe(2);
        await expect
          .poll(() => page.evaluate(() => window.delivered === window.cueAudio))
          .toBe(true);
      }
      if (i === 1 || i === 3 || i === 5) {
        await expect(page.locator(".rep-change")).toContainText(
          "Lowering time",
        );
        assert.equal(requests(), i === 1 ? 1 : 2);
        assert.deepEqual(
          await page.evaluate(() => window.ticks),
          Array(i === 1 ? 2 : i + 2).fill(880),
        );
      }
      if (i === 6) {
        assert.equal(await page.evaluate(() => window.ticks.at(-1)), 392);
        await expect(page.locator(".live-form")).toContainText("Unscored");
      }
    }
    await expect(page.locator(".form-report")).toContainText("7 of 8 scored");
    assert.equal(await page.evaluate(() => window.micRequests), 1);
    assert.deepEqual(openings, [
      { kind: "opening", currentId: 6, lang: "en-IN" },
    ]);
    assert.deepEqual(errors, []);
    console.log(
      "Camera-free preview, hands-free start, cancelled and retried cues, cooldown and rep sounds passed",
    );
  } finally {
    await page.close();
  }
}

async function checkCalibratedCurls(browser, app, drift) {
  const page = await browser.newPage({
    viewport: { width: 360, height: 640 },
    serviceWorkers: "block",
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const tally = () => page.locator(".tally b").innerText();
  const advance = (ms) => page.clock.runFor(ms);
  const fitsFrame = async () => {
    assert.ok(
      await page
        .locator(".frame")
        .evaluate(
          (el) =>
            el.scrollHeight <= el.clientHeight + 1 &&
            el.scrollWidth <= el.clientWidth + 1,
        ),
      "The mobile camera panel must not clip the controls or the live trace",
    );
  };
  const begin = () =>
    page.evaluate(() => {
      window.curlStart = performance.now();
    });
  const storage = async () => {
    const state = await page.evaluate(() => {
      const all = { ...localStorage, ...sessionStorage };
      return Object.fromEntries(
        Object.entries(all).map(([key, value]) => [key, JSON.parse(value)]),
      );
    });
    assert.doesNotMatch(
      JSON.stringify(state),
      /height|calibrat|scale|landmark|angle|metrics|trace|score|travel|liftMs|holdMs|lowerMs|replay|frames|points|degrees|trial|pose/i,
    );
    return state;
  };

  try {
    await setupCamera(page, app, errors);
    await page.addInitScript(() => {
      localStorage["forma.voice"] = "false";
      localStorage["forma.plan"] = JSON.stringify({
        title: "Curl practice",
        rounds: 1,
        items: [{ id: 6, reps: 3 }],
      });
    });
    // Exercise short reply windows on browsers without AudioWorklet support.
    await page.addInitScript(() => {
      window.AudioWorkletNode = undefined;
    });
    await page.goto(app);
    await click("Settings");
    await click("Start manually");
    await click("Use camera to count");
    await page.locator('.camera[data-alignment="ready"]').waitFor();
    await page.clock.pauseAt(new Date("2026-12-27T05:00:30Z"));
    const initial = await storage();
    await click("Calibrate height");
    await page.getByLabel("Height (cm)").fill("168");
    await fitsFrame();
    await click("Confirm height");
    await advance(650);
    await page
      .locator(".height-scale")
      .getByText(/Hold still/)
      .waitFor();
    await advance(2100);
    await page.getByText("Height calibrated", { exact: true }).waitFor();
    assert.deepEqual(await storage(), initial);

    await click("Begin set");
    await page.evaluate(() => {
      window.results = [];
      new MutationObserver(() => {
        const kind = document.querySelector(".rep-orbit")?.dataset.result;
        if (kind && kind !== window.lastKind) window.results.push(kind);
        window.lastKind = kind;
      }).observe(document.body, {
        attributes: true,
        attributeFilter: ["data-result"],
        childList: true,
        subtree: true,
      });
    });
    await advance(640);
    if (drift) {
      await checkDistanceChange(page);
      const saved = await storage();
      assert.equal(saved["forma.activity"][0].camera, 3);
      assert.deepEqual(errors, []);
      console.log(
        "Distance change suppresses travel and overlay without losing rep scores",
      );
      return;
    }
    await begin();
    await advance(1500);
    const trace = page.locator("svg.form-trace");
    await trace.waitFor();
    await fitsFrame();
    await page.evaluate(() => {
      window.lost = true;
    });
    await advance(2500);
    await page.locator('.camera[data-alignment="empty"]').waitFor();
    await page.evaluate(() => {
      window.lost = false;
    });
    await advance(650);
    assert.equal(
      await tally(),
      "0",
      "A lost view must discard the partial curl",
    );

    for (let i = 1; i <= 3; i++) {
      await begin();
      const phase = page.locator(".live-form .meter-phase b");
      await advance(640);
      assert.equal(await phase.textContent(), "Lift");
      await expect(page.locator(".meter-caption small")).toHaveText(
        /2D speed [0-9]+°\/s/,
      );
      await advance(1120);
      assert.equal(await phase.textContent(), "Hold");
      assert.equal(
        await page.locator(".rep-orbit").getAttribute("data-gap"),
        "50",
      );
      assert.match(await trace.getAttribute("aria-label"), /52 degrees/);
      await advance(810);
      assert.equal(await phase.textContent(), "Lower");
      await advance(1680);
      assert.deepEqual(
        await page.evaluate(() => window.results),
        Array(i).fill("clean"),
      );
      if (i === 3) break;
      assert.equal(await tally(), String(i));
      const score = await page.locator(".live-form .form-score").innerText();
      assert.match(score, /^(?:9\d|100)\s*\/\s*100$/);
      assert.equal((await storage())["forma.inProgress"].camera, i);
    }
    await page.getByRole("heading", { name: "Workout complete" }).waitFor();
    const report = page.locator(".form-report");
    await report.waitFor();
    assert.match(await report.innerText(), /3 of 3 scored/);
    const rows = report.locator(".form-table details");
    assert.equal(await rows.count(), 3);
    for (const row of await rows.all()) {
      await row.locator("summary").click();
      const values = await row.locator(".split-strip b").allTextContents();
      const [lift, hold, lower] = values.map(parseFloat);
      assert.ok(lift > 0.6 && lift < 1.4);
      assert.ok(hold > 0.3 && hold < 0.9);
      assert.ok(lower > lift && lower < 2);
      // The scored cycle ends at the counter's neutral threshold. The wrist
      // travels about 49 cm between those thresholds with this calibration.
      assert.match(values[3], /\b(?:4[6-9]|5[0-2])\s*cm\b/i);
      assert.match(await row.locator("p").innerText(), /52°/);
    }
    const saved = await storage();
    assert.equal(saved["forma.inProgress"], undefined);
    const [log] = saved["forma.activity"];
    assert.equal(log.camera, 3);
    assert.equal(log.reps, 3);
    assert.equal(log.complete, true);
    assert.equal(await page.evaluate(() => window.camera.readyState), "ended");
    await checkReplay(page);
    assert.deepEqual(await storage(), saved);
    await click("Back to studio");
    assert.equal(
      await page.locator('.replay-review[aria-label="Rep replay"]').count(),
      0,
    );
    assert.deepEqual(await storage(), saved);
    assert.deepEqual(errors, []);
    console.log(
      "Height calibration, lost view, three measured curls, report, private replay and comparison passed",
    );
  } finally {
    await page.close();
  }
}

async function checkReplay(page) {
  const review = page.locator(".replay-review");
  const select = review.getByLabel("Rep to replay");
  const compare = review.getByRole("button", { name: "Compare previous rep" });
  const time = review.getByRole("slider", { name: "Replay time" });
  await expect(review.locator("svg.replay-plot")).toBeVisible();
  assert.deepEqual(
    await select
      .locator("option")
      .evaluateAll((options) => options.map((o) => o.value).sort()),
    ["0", "1", "2"],
  );
  await select.selectOption("2");
  await expect(compare).toBeEnabled();
  if ((await compare.getAttribute("aria-pressed")) === "true")
    await compare.click();
  await expect(review.locator(".earlier-pose")).toHaveCount(0);
  await compare.click();
  await expect(compare).toHaveAttribute("aria-pressed", "true");
  await expect(review.locator(".replay-plot .earlier-pose")).toBeVisible();
  await expect(review.locator(".rep-vector .earlier-pose")).toBeVisible();
  await time.press("Home");
  const first = Number(await time.inputValue());
  const pose = review.locator(".rep-vector");
  const initialAngle = await pose.getAttribute("aria-label");
  await review.getByRole("button", { name: "Play rep replay" }).click();
  await page.clock.runFor(600);
  assert.ok(
    Number(await time.inputValue()) > first,
    "Playback should advance the replay timeline",
  );
  assert.notEqual(await pose.getAttribute("aria-label"), initialAngle);
  await review.getByRole("button", { name: "Jump to turn" }).click();
  await expect(pose).toHaveAttribute("aria-label", /52 degrees/);
  await select.selectOption("0");
  await expect(select).toHaveValue("0");
  if (await compare.isVisible()) await expect(compare).toBeDisabled();
  await time.press("End");
  assert.ok(Number(await time.inputValue()) > first);
  await time.press("Home");
  assert.equal(Number(await time.inputValue()), first);
}

// Change apparent size without changing the video resolution. Even if the
// person returns to the same distance, calibration must not silently resume.
async function checkDistanceChange(page) {
  const live = page.locator(".live-form");
  const travel = live.locator(".split-strip b").last();
  for (let i = 0; i < 3; i++) {
    await page.evaluate((index) => {
      window.steppedBack = index === 1;
    }, i);
    await page.clock.runFor(800);
    if (i > 0)
      await expect(live.locator('.scale-status[role="status"]')).toContainText(
        "Distance changed",
      );
    await page.evaluate((index) => {
      window.lowerMs = index === 0 ? 560 : 1920;
      window.curlStart = performance.now();
    }, i);
    await page.clock.runFor(4250);
    if (i === 2) break;
    await expect(live.locator(".form-score")).toHaveText(
      /^(?:9\d|100)\s*\/\s*100$/,
    );
    if (!i) await expect(travel).toContainText("cm");
    else {
      await expect(travel).toHaveText("—");
      await expect(live.locator(".rep-change")).toHaveCount(0);
    }
  }
  const report = page.locator(".form-report");
  await expect(report).toContainText("3 of 3 scored");
  const rows = report.locator(".form-table details");
  await expect(rows).toHaveCount(3);
  for (const i of [1, 2]) {
    await rows.nth(i).locator("summary").click();
    await expect(rows.nth(i).locator(".split-strip b").last()).toHaveText("—");
    const review = page.locator(".replay-review");
    await review.getByLabel("Rep to replay").selectOption(String(i));
    await expect(review.locator(".earlier-pose")).toHaveCount(0);
    const compare = review.getByRole("button", {
      name: "Compare previous rep",
    });
    if (await compare.isVisible()) await expect(compare).toBeDisabled();
  }
}

// Voice guidance is enabled, with no hands-free microphone opt-in. Use a
// long silent WAV for the correction to exercise actual playback cancellation
// before a later rep finishes the set and triggers a separate spoken review.
async function checkQuickLift(browser, app) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    serviceWorkers: "block",
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(5000);
  const errors = [],
    spoken = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const lang = "te-IN",
    correction = liftCue(lang, "lower"),
    recovered = liftCue(lang, "repeat");
  async function curl(lowerMs) {
    await page.evaluate((ms) => {
      window.curlStart = performance.now();
      window.lowerMs = ms;
    }, lowerMs);
    await page.clock.runFor(1840 + lowerMs + 490);
  }
  try {
    await setupCamera(page, app, errors, (route) => {
      const message = route.request().postDataJSON();
      spoken.push(message);
      return route.fulfill({
        contentType: "audio/wav",
        body: message.text === correction ? longPrompt : prompt,
      });
    });
    await page.addInitScript(() => {
      const play = HTMLAudioElement.prototype.play;
      HTMLAudioElement.prototype.play = function () {
        this.addEventListener(
          "playing",
          () => {
            if (this.duration > 10) window.correction = this;
          },
          { once: true },
        );
        return play.call(this);
      };
    });
    // Exercise short reply windows on browsers without AudioWorklet support.
    await page.addInitScript(() => {
      window.AudioWorkletNode = undefined;
    });
    await page.goto(app);
    await page.getByLabel("Coaching language").selectOption(lang);
    const original = await page.evaluate(() => localStorage["forma.plan"]);
    await click("Live form coach");
    assert.equal(await page.getByLabel("Exercise to track").inputValue(), "6");
    for (let i = 0; i < 5; i++) await click("Decrease form reps");
    await click("Open camera preview");
    await page.locator('.camera[data-alignment="ready"]').waitFor();
    await page.clock.pauseAt(new Date("2026-12-27T05:00:30Z"));
    await click("Begin set");
    await page.clock.runFor(640);

    await curl(560);
    const hint = page.locator(".live-form .meter-hint");
    assert.equal(await hint.innerText(), correction);
    await expect
      .poll(() => page.evaluate(() => window.correction?.paused))
      .toBe(false);
    assert.deepEqual(spoken.at(-1), { text: correction, lang });
    const afterCue = spoken.length;

    await curl(1920);
    await expect(hint.locator(".rep-change")).toContainText("Lowering time");
    await expect(hint).not.toContainText(correction);
    assert.ok(
      await page.evaluate(
        () => window.correction.paused && !window.correction.ended,
      ),
    );
    assert.equal(spoken.length, afterCue);

    await curl(1920);
    const focus = page.locator(".form-report .form-takeaway strong");
    await expect(focus).toHaveText([recovered]);
    await expect
      .poll(() => spoken.slice(afterCue))
      .toEqual([{ text: recovered, lang }]);
    assert.equal(spoken.filter((m) => m.text === correction).length, 1);
    assert.equal(await page.evaluate(() => window.micRequests), 0);
    assert.equal(
      await page.evaluate(() => localStorage["forma.plan"]),
      original,
    );
    assert.deepEqual(errors, []);
    console.log(
      "Quick form coach, Telugu playback cancellation on recovery, one spoken focus and no microphone passed",
    );
  } finally {
    await page.close();
  }
}
