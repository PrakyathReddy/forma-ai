import assert from "node:assert/strict";
import { vision } from "./movement.mjs";
import { prompt } from "./voicePrivacy.mjs";
import { speechPost } from "./spoken-request.mjs";
import { voiceDuration } from "../src/voicePlan.ts";

const constraint = "కొంచెం tired గా ఉంది. ఇంకో minute మాత్రమే ఉంది.";
const script = ["సరే.", constraint, "ఓకే."];
const defaultViewport = { width: 1280, height: 800 };

// Real HTML audio playback, Web Audio input and MediaRecorder. Only the pose
// landmarks and microphone source are synthetic in live mode.
async function simulateDevices(page, live) {
  await page.route(
    /\/(?:@mediapipe_tasks-vision|vision_bundle-[\w-]+)\.js(?:\?.*)?$/,
    (r) => r.fulfill({ contentType: "text/javascript", body: vision }),
  );
  await page.evaluate(
    async ({ live, posts }) => {
      const audio = new AudioContext();
      const replies = [];
      for (const post of posts) {
        const r = await fetch("/api/speak", post);
        if (!r.ok) throw Error("Could not prepare the synthetic replies.");
        replies.push(await audio.decodeAudioData(await r.arrayBuffer()));
      }
      window.knee = 175;
      window.tracks = [];
      window.opened = [];
      navigator.mediaDevices.getUserMedia = async ({ video }) => {
        if (video) {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 360;
          const ctx = canvas.getContext("2d");
          const stream = canvas.captureStream(25);
          const timer = setInterval(() => {
            if (!stream.active) clearInterval(timer);
            else ctx.fillRect(0, 0, 1, 1);
          }, 40);
          return stream;
        }
        await audio.resume();
        const out = audio.createMediaStreamDestination();
        const track = out.stream.getAudioTracks()[0];
        window.tracks.push(track);
        window.opened.push(Date.now());
        const source = live
          ? audio.createBufferSource()
          : audio.createOscillator();
        if (live) source.buffer = replies.shift();
        source.connect(out);
        source.start(audio.currentTime + 0.22);
        if (!live) source.stop(audio.currentTime + 0.63);
        return out.stream;
      };
    },
    {
      live,
      posts: live
        ? await Promise.all(script.map((text) => speechPost(page, text)))
        : [],
    },
  );
}

async function squat(page, depth, hold = 430) {
  // Wait for the actual frame processor, never click a rep button.
  await page.evaluate((angle) => {
    window.knee = angle;
  }, depth);
  await page
    .locator(".camera span")
    .filter({ hasText: new RegExp(depth + "°") })
    .waitFor();
  await page.waitForTimeout(hold);
  await page.evaluate(() => {
    window.knee = 175;
  });
  await page.locator(".camera span").filter({ hasText: /175°/ }).waitFor();
  await page.waitForTimeout(230);
}

// Keep a microphone audit and exercise real browser playback, including
// cancellation while fetching and while playing an extended silent WAV.
export async function checkAdaptiveCues(browser, app) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(7000);
  const errors = [],
    corrections = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const longPrompt = Buffer.concat([prompt, Buffer.alloc(16_000 * 15)]);
  longPrompt.writeUInt32LE(longPrompt.length - 8, 4);
  longPrompt.writeUInt32LE(longPrompt.length - 44, 40);
  let release;
  const holdFirst = new Promise((resolve) => {
    release = resolve;
  });
  const micCount = () => page.evaluate(() => window.opened.length);
  const playing = () =>
    page.waitForFunction(
      () => window.lastAudio.duration > 1 && !window.lastAudio.paused,
    );
  const count = () => page.locator(".tally b").innerText();
  const pauseButton = page.getByRole("button", { name: "Pause", exact: true });
  try {
    await page.addInitScript(() => {
      localStorage.setItem(
        "forma.plan",
        JSON.stringify({
          title: "Range check",
          rounds: 1,
          items: [
            { id: 0, reps: 25 },
            { id: 4, reps: 6 },
          ],
        }),
      );
      const play = HTMLAudioElement.prototype.play;
      HTMLAudioElement.prototype.play = function () {
        window.lastAudio = this;
        return play.call(this);
      };
      const send = window.fetch;
      window.fetch = (url, init) => {
        if (url === "/api/speak") window.lastSpeech = init.signal;
        return send(url, init);
      };
    });
    await page.route("**/api/**", async (route) => {
      const req = route.request();
      if (req.url().endsWith("/listen"))
        return route.fulfill({ json: { text: "continue" } });
      if (!req.url().endsWith("/speak")) {
        errors.push("Unexpected API call");
        return route.abort();
      }
      const line = req.postDataJSON().text;
      const correction =
        line.includes("30-second break") ||
        line.includes("slower, controlled pace");
      if (correction) {
        corrections.push(line);
        if (corrections.length === 1) await holdFirst;
      }
      return route.fulfill({
        contentType: "audio/wav",
        body: correction ? longPrompt : prompt,
      });
    });
    // Exercise short reply windows on browsers without AudioWorklet support.
    await page.addInitScript(() => {window.AudioWorkletNode = undefined;});
    await page.goto(app);
    await simulateDevices(page, false);
    await page
      .getByRole("button", { name: "Start hands-free workout", exact: true })
      .click();
    await pauseButton.waitFor();
    await page.locator(".camera span").filter({ hasText: /175°/ }).waitFor();
    await page.waitForTimeout(350);

    // Two smaller movements, then a recovery before synthesis finishes.
    for (const angle of [75, 75, 75, 110, 110]) await squat(page, angle);
    assert.equal(corrections.length, 1);
    assert.equal(await micCount(), 1);
    await squat(page, 75);
    await page.waitForFunction(() => window.lastSpeech.aborted);
    release();
    assert.equal(await count(), "6");
    assert.equal(await page.locator(".pace").count(), 0);

    // Same issue again. This time the next full rep should interrupt playback.
    for (const angle of [110, 110]) await squat(page, angle);
    await playing();
    assert.equal(corrections.length, 2);
    await squat(page, 75);
    assert.ok(
      await page.evaluate(
        () => window.lastAudio.paused && !window.lastAudio.ended,
      ),
    );
    assert.equal(await count(), "9");
    assert.equal(await micCount(), 1);

    // Slow reps, then a lost view. Discard the old comparison completely.
    for (let i = 0; i < 2; i++) await squat(page, 75, 1200);
    await playing();
    assert.match(corrections[2], /longer/);
    await page.evaluate(() => {
      window.knee = null;
    });
    await page.waitForFunction(() => window.lastAudio.paused);
    assert.equal(await page.locator(".pace").count(), 0);
    assert.equal(await micCount(), 1);
    await page.evaluate(() => {
      window.knee = 175;
    });
    await page.locator(".camera span").filter({ hasText: /175°/ }).waitFor();
    await page.waitForTimeout(350);

    // Count one more small rep during speech. The completed question opens
    // exactly one reply window with the updated count and no second playback.
    for (const angle of [75, 75, 75, 110, 110, 110]) await squat(page, angle);
    await playing();
    assert.equal(await count(), "17");
    assert.equal(await micCount(), 1);
    await page.evaluate(() => {
      window.lastAudio.currentTime = window.lastAudio.duration - 0.1;
    });
    await page.locator('[data-phase="listening"]').waitFor();
    await page.getByText("17 reps counted", { exact: true }).waitFor();
    assert.equal(await micCount(), 2);
    assert.equal(corrections.length, 4);
    await pauseButton.waitFor();
    await page.waitForTimeout(350);

    // Thumbs down must stop immediately, even mid-correction.
    for (const angle of [75, 75, 75, 110, 110]) await squat(page, angle);
    await playing();
    await page.evaluate(() => {
      window.commandGesture = "Thumb_Down";
    });
    await page.getByRole("heading", { name: "Workout ended" }).waitFor();
    assert.equal(await micCount(), 2);
    assert.ok(
      await page.evaluate(
        () => window.lastAudio.paused && !window.lastAudio.ended,
      ),
    );
    const [log] = await page.evaluate(() =>
      JSON.parse(localStorage["forma.activity"]),
    );
    assert.equal(log.camera, 22);
    assert.equal(log.complete, false);

    // Outside hands-free mode a pace reminder also stops when the next
    // reverse lunge slows down, without opening the microphone.
    for (const name of [
      "Back to studio",
      "Settings",
      "Start manually",
      "Begin set",
      "Log all 25 reps",
      "Skip rest",
      "Use camera to count",
    ])
      await page.getByRole("button", { name, exact: true }).click();
    await page
      .locator(".camera span")
      .filter({ hasText: /Tracking movement/ })
      .waitFor();
    await page.waitForTimeout(350);
    for (const hold of [380, 380, 1200]) {
      if (hold > 1000) {
        await playing();
        assert.match(corrections.at(-1), /slower/);
      }
      await page.evaluate(() => {
        window.knee = 85;
      });
      await page.waitForTimeout(hold);
      await page.evaluate(() => {
        window.knee = 175;
      });
      await page.waitForTimeout(330);
    }
    assert.equal(await count(), "3");
    assert.equal(await page.locator(".pace").count(), 0);
    assert.ok(
      await page.evaluate(
        () => window.lastAudio.paused && !window.lastAudio.ended,
      ),
    );
    assert.equal(await micCount(), 2);
    assert.deepEqual(errors, []);
    console.log(
      "Hands-free recovery cancels delayed and playing cues, tracking loss resets, one reply window, local stop wins",
    );
  } finally {
    release();
    await page.close();
  }
}

export async function checkHandsFree(
  browser,
  app,
  viewport = defaultViewport,
  live = false,
) {
  const page = await browser.newPage({ viewport });
  const errors = [],
    spoken = [],
    adjustments = [],
    replies = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(live ? 36000 : 6500);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const progress = () =>
    page.evaluate(() => JSON.parse(localStorage["forma.inProgress"] || "null"));
  try {
    // Exercise short reply windows on browsers without AudioWorklet support.
    await page.addInitScript(() => {window.AudioWorkletNode = undefined;});
    await page.goto(app);
    await page.getByLabel("Coaching language").selectOption("te-IN");
    await simulateDevices(page, live);
    if (!live)
      await page.route("**/api/**", (r) => {
        const request = r.request();
        if (request.url().endsWith("/speak"))
          return r.fulfill({ contentType: "audio/wav", body: prompt });
        if (request.url().endsWith("/listen"))
          return r.fulfill({ json: { text: script[replies.length] } });
        if (request.url().endsWith("/adjust"))
          return r.fulfill({
            json: {
              kind: "adjust",
              timed: true,
              limits: { ...request.postDataJSON().prior, seconds: 60 },
              breakSeconds: 10,
            },
          });
        return r.abort();
      });
    page.on("request", (r) => {
      if (r.url().endsWith("/speak")) spoken.push(r.postDataJSON());
      if (r.url().endsWith("/adjust")) adjustments.push(r.postDataJSON());
    });
    page.on("response", (r) => {
      if (r.url().endsWith("/listen")) replies.push(r.status());
      if (r.status() >= 400 && r.url().includes("/api/"))
        errors.push([r.url().split("/").at(-1), r.status()]);
    });
    await button("Start hands-free workout").click();
    await button("Pause").waitFor();
    await page.locator(".camera span").filter({ hasText: /175°/ }).waitFor();
    await page.waitForTimeout(350);
    for (let i = 1; i <= 8; i++) {
      await squat(page, i > 6 ? 110 : 75);
      const state = await progress();
      assert.equal(state.camera, i);
      assert.equal(state.count, i);
    }
    await page.locator(".voice-check").waitFor();
    assert.ok(spoken.some((p) => p.text.includes("చివరి రెండు")));
    await page.getByText("Proposed finish", { exact: true }).waitFor();
    const pending = await progress();
    assert.equal(pending.adapted, false);
    assert.equal(pending.camera, 8);
    assert.equal(adjustments.length, 1);
    assert.ok(adjustments[0].handsFree);
    assert.equal(adjustments[0].currentId, 0);
    assert.equal(adjustments[0].prior.seconds, 900);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    await page.getByText("8 reps kept", { exact: false }).last().waitFor();
    await page.waitForFunction(
      () => JSON.parse(localStorage["forma.inProgress"]).adapted,
    );
    const accepted = await progress();
    assert.equal(accepted.banked, 8);
    assert.equal(accepted.camera, 8);
    assert.ok(accepted.rest > 0 && accepted.rest <= 10);
    assert.equal(accepted.limits.seconds, 60);
    const [item] = accepted.plan.items;
    assert.equal(accepted.plan.items.length, 1);
    assert.equal(item.id, 0);
    assert.ok(item.reps > 0 && item.reps <= 4);
    assert.ok(
      spoken.some(
        (p) =>
          p.text.includes("8 రెప్స్") && p.text.includes(item.reps + " స్క్వాట్స్"),
      ),
    );
    assert.deepEqual(replies, [200, 200, 200]);
    const [start, end] = await page.evaluate(() => [
      window.opened[1],
      Date.now(),
    ]);
    assert.ok(
      accepted.deadline >= start + 60000 && accepted.deadline <= start + 61000,
    );
    assert.ok(voiceDuration(accepted, 4) * 1000 <= accepted.deadline - end);
    assert.ok(
      await page.evaluate(() =>
        window.tracks.every((t) => t.readyState === "ended"),
      ),
    );
    assert.ok(!JSON.stringify(accepted).includes(adjustments[0].text));
    await button("Pause").waitFor({ timeout: 16000 });
    await page.locator(".camera span").filter({ hasText: /175°/ }).waitFor();
    await page.waitForTimeout(350);
    for (let i = 0; i < item.reps; i++) {
      if (i === item.reps - 1) {
        await page.evaluate(() => {
          window.knee = 75;
        });
        await page.locator(".camera span").filter({ hasText: /75°/ }).waitFor();
        await page.waitForTimeout(430);
        await page.evaluate(() => {
          window.knee = 175;
        });
      } else await squat(page, 75);
    }
    await page
      .getByRole("heading", { name: "Adjusted workout complete" })
      .waitFor();
    const logs = await page.evaluate(() =>
      JSON.parse(localStorage["forma.activity"]),
    );
    assert.equal(logs.length, 1);
    assert.equal(logs[0].camera, 8 + item.reps);
    assert.equal(logs[0].banked, 8);
    assert.ok(logs[0].complete);
    assert.equal(await progress(), null);
    assert.ok(spoken.every((x) => x.lang === "te-IN"));
    assert.deepEqual(errors, []);
    console.log(
      viewport.width,
      live ? "live Sarvam" : "fixture",
      "· hands-free · 8 simulated squats → Telugu check-in → one minute → spoken consent →",
      item.reps,
      "more → 1 completed session",
    );
  } catch (error) {
    console.log(
      "Hands-free test state",
      await page
        .locator(".player")
        .innerText()
        .catch(() => "closed"),
      replies,
      errors,
    );
    throw error;
  } finally {
    await page.close();
  }
}

export async function checkVoiceDecisions(
  browser,
  app,
  viewport = defaultViewport,
) {
  const cases = [
    { answers: ["90 seconds left", "okay, stop"], expected: "stop" },
    { answers: ["90 seconds left", "skip this one", "yes"], expected: "swap" },
    { answers: ["90 seconds left", "no"], expected: "pause" },
    { answers: ["maybe", "okay"], expected: "pause" },
    { answers: ["90 seconds left", "yes"], expected: "stale" },
    { answers: ["90 seconds left", "okay"], expected: "extended" },
    { answers: ["90 seconds left"], expected: "offline" },
    { answers: ["quiet"], expected: "mute" },
    { answers: ["90 seconds left"], expected: "interrupted" },
  ];
  for (const { answers, expected } of cases) {
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(7000);
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    const errors = [],
      changes = [];
    page.on("pageerror", (e) => errors.push(e.message));
    let n = 0,
      unblock;
    const wait = new Promise((r) => {
      unblock = r;
    });
    try {
      // Exercise short reply windows on browsers without AudioWorklet support.
      await page.addInitScript(() => {window.AudioWorkletNode = undefined;});
      await page.goto(app);
      await simulateDevices(page, false);
      await page.route("**/api/**", async (r) => {
        const request = r.request();
        if (request.url().endsWith("/speak"))
          return r.fulfill({ contentType: "audio/wav", body: prompt });
        if (request.url().endsWith("/listen")) {
          if (expected === "stale" && n === 1)
            await page.evaluate(() => {
              const now = Date.now();
              Date.now = () => now + 85000;
            });
          return r.fulfill({ json: { text: answers[n++] } });
        }
        if (request.url().endsWith("/adjust")) {
          const { prior, text } = request.postDataJSON();
          changes.push(text);
          if (expected === "offline")
            return r.fulfill({ status: 503, json: { error: "Offline" } });
          if (expected === "interrupted") await wait;
          return r.fulfill({
            json: {
              kind: "adjust",
              timed: changes.length === 1,
              limits: {
                ...prior,
                seconds: 90,
                avoid: changes.length === 1 ? [2] : [2, 0],
              },
            },
          });
        }
        return r.abort();
      });
      await click("Settings");
      await click("Start manually");
      await click("Begin set");
      await click("1 rep");
      if (expected === "extended") {
        await click("Adjust workout");
        await page.getByLabel("Change my workout").fill("90 seconds");
        await page.getByRole("button", { name: "Send adjustment" }).click();
        await click("Use this finish");
        // Move inside the last ten seconds of the first approved finish.
        await page.evaluate(() => {
          const w = JSON.parse(localStorage["forma.inProgress"]);
          Date.now = () => w.deadline - 10000;
        });
      }
      await click("Hands-free check-in");
      if (expected === "interrupted") {
        await page.locator('[data-phase="planning"]').waitFor();
        await click("Settings");
        await click("Close");
        unblock();
      }
      if (expected === "extended") {
        await page.getByText("Proposed finish", { exact: true }).waitFor();
        const old = await page.evaluate(() => {
          const w = JSON.parse(localStorage["forma.inProgress"]);
          Date.now = () => w.deadline + 5000;
          return w.deadline;
        });
        await page.waitForFunction(
          (time) =>
            JSON.parse(localStorage["forma.inProgress"]).deadline > time,
          old,
        );
        const next = await page.evaluate(() =>
          JSON.parse(localStorage["forma.inProgress"]),
        );
        assert.equal(next.deadline, old + 80000);
        assert.equal(next.banked, 1);
      } else if (expected === "stop") {
        await page.getByRole("heading", { name: "Workout ended" }).waitFor();
        const [log] = await page.evaluate(() =>
          JSON.parse(localStorage["forma.activity"]),
        );
        assert.equal(log.reps, 1);
        assert.equal(log.complete, false);
        assert.equal(log.adapted, false);
      } else if (expected === "swap") {
        await page
          .locator(".player:not(.voice-check) h2")
          .filter({ hasText: "Push-ups" })
          .waitFor();
        const w = await page.evaluate(() =>
          JSON.parse(localStorage["forma.inProgress"]),
        );
        assert.equal(w.banked, 1);
        assert.deepEqual(w.limits.avoid, [2, 0]);
        assert.equal(w.plan.items[0].id, 1);
        assert.ok(
          w.deadline < (await page.evaluate(() => window.opened[1] + 90000)),
        );
      } else {
        await page
          .getByRole("button", { name: "Resume", exact: true })
          .waitFor();
        const w = await page.evaluate(() =>
          JSON.parse(localStorage["forma.inProgress"]),
        );
        assert.equal(w.count, 1);
        assert.equal(w.adapted, false);
        if (expected === "mute")
          assert.equal(
            await page
              .getByText("Hands-free check-in", { exact: true })
              .count(),
            0,
          );
      }
      assert.equal(n, answers.length);
      assert.deepEqual(
        changes,
        answers.filter((x) => x.includes("90") || x.includes("skip")),
      );
      assert.deepEqual(errors, []);
    } finally {
      unblock();
      await page.close();
    }
  }
  console.log(
    viewport.width,
    "hands-free priority stop, correction, decline, ambiguity, expiry, extension, offline, mute and cancellation passed",
  );
}
