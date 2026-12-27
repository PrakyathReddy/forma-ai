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

async function squat(page, depth) {
  // Wait for the actual frame processor, never click a rep button.
  await page.evaluate((angle) => {
    window.knee = angle;
  }, depth);
  await page
    .locator(".camera span")
    .filter({ hasText: new RegExp(depth + "°") })
    .waitFor();
  await page.waitForTimeout(430);
  await page.evaluate(() => {
    window.knee = 175;
  });
  await page.locator(".camera span").filter({ hasText: /175°/ }).waitFor();
  await page.waitForTimeout(230);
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
    await button("Start hands-free").click();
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
      await click("Start workout");
      await click("Begin set");
      await click("1 rep");
      if (expected === "extended") {
        await click("Adjust workout");
        await click("90 sec");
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
