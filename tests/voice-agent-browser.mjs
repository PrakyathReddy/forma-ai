import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { setupCamera } from "./liftCamera.mjs";
import { prompt } from "./voicePrivacy.mjs";
import { vision } from "./movement.mjs";
import { cycleFor } from "./profile-poses.mjs";

// Default mode runs the complete V-sign calling path with in-memory server
// frames. --live connects to the committed private agent and uses separately
// synthesized speech. Both modes replace camera and microphone before load.
const live = process.argv.includes("--live");
const testGesture = !live && process.argv.includes("--gesture");
// Wide push-ups have a reliable counter but no form-specific coaching profile.
const wide = !live && process.argv.includes("--handoff-wide");
const exerciseId = wide ? 19 : 1;
const replay = !live && process.argv.includes("--replay");
const handoff = !live && (wide || replay || process.argv.includes("--handoff"));
const stopFirst = live && process.argv.includes("--stop-first");
const outage = !live && process.argv.includes("--outage");
const lost = !live && (outage || process.argv.includes("--missed-transcript"));
// Force the agent to miss the stop, while exercising real Bulbul and Saaras.
const liveRecovery =
  lost && !outage && process.argv.includes("--live-recovery");
const app = process.env.FORMA_URL || "http://127.0.0.1:5180";
assert.match(app, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || "chrome",
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--autoplay-policy=no-user-gesture-required",
  ],
});
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  reducedMotion: "reduce",
  serviceWorkers: "block",
});
const errors = [],
  issued = [];
let socket;
let checked = 0,
  shortTurns = 0;
page.setDefaultTimeout(10500);
page.on("pageerror", (e) => errors.push(e.name));
const button = (name) => page.getByRole("button", { name, exact: true });
const check = page.getByRole("region", { name: "Live coach conversation" });
async function clip(text) {
  const r = await fetch(app + "/api/speak", {
    method: "POST",
    headers: { "X-Forma": "1", "content-type": "application/json" },
    body: JSON.stringify({ text, lang: "en-IN" }),
  });
  if (!r.ok) throw Error("synthetic speech unavailable");
  return Buffer.from(await r.arrayBuffer()).toString("base64");
}
try {
  await setupCamera(
    page,
    app,
    errors,
    (r) => r.fulfill({ contentType: "audio/wav", body: prompt }),
    (r) =>
      r.fulfill({
        json: { text: replay && ++shortTurns === 2 ? "repeat" : "start" },
      }),
  );
  await page.route(
    (url) =>
      /\/(?:@mediapipe_tasks-vision|vision_bundle-[\w-]+)\.js$/.test(
        url.pathname,
      ),
    (r) =>
      r.fulfill({
        contentType: "text/javascript",
        body:
          vision +
          `
 PoseLandmarker.prototype.detectForVideo=(v,t)=>({landmarks:[window.cycle[Math.max(0,Math.min(71,Math.floor((t-(window.startAt??Infinity))/50)))]]});
 `,
      }),
  );
  await page.route(app + "/api/voice-agent", async (r) => {
    const { action } = r.request().postDataJSON();
    issued.push(action);
    if (live) return r.continue();
    return r.fulfill({
      json:
        action === "status"
          ? { ready: true }
          : { url: "wss://apps.sarvam.ai/mock?local=1" },
    });
  });
  if (live || lost)
    await page.route("**/api/listen", async (r) => {
      if (r.request().headers()["content-type"] !== "audio/wav")
        return r.fallback();
      assert.ok(r.request().postDataBuffer().length <= 160044);
      checked++;
      if (outage) return r.fulfill({ status: 503, json: {} });
      if (live || liveRecovery) return r.continue();
      return r.fulfill({ json: { text: "stop" } });
    });
  if (!live)
    await page.routeWebSocket("wss://apps.sarvam.ai/**", (ws) => {
      socket = ws;
      ws.onMessage((data) => {
        const m = JSON.parse(data);
        if (m.type === "client.action.interaction_start") {
          assert.deepEqual(m.agent_variables, {
            exercise_name: wide ? "Wide Push-Up" : "Push-ups",
          });
          assert.equal(m.initial_language_name, "English");
          ws.send(
            JSON.stringify({ type: "server.action.interaction_connected" }),
          );
          ws.send(JSON.stringify({ type: "server.system.ping", event_id: 5 }));
        }
      });
    });
  await page.addInitScript(
    ({ cycle, id, replay }) => {
      window.cycle = cycle.map((row) =>
        row.map((p) => ({ ...p, x: p.x / 640, y: p.y / 480 })),
      );
      localStorage["forma.plan"] = JSON.stringify({
        title: "Push",
        items: [{ id, reps: 5 }],
        rounds: 1,
      });
      localStorage["forma.voice"] = "true";
      const camera = navigator.mediaDevices.getUserMedia;
      window.streamAudit = {
        sent: 0,
        audio: 0,
        speakingFrames: 0,
        speechStarts: 0,
        bot: 0,
        connected: 0,
        interruptions: 0,
        pongs: 0,
        heard: 0,
        stops: 0,
        closed: 0,
      };
      const info = window.streamAudit;
      window.WebSocket = class extends WebSocket {
        constructor(...args) {
          super(...args);
          if (!String(args[0]).startsWith("wss://apps.sarvam.ai/")) return;
          this.addEventListener("close", () => info.closed++);
          this.addEventListener("message", (e) => {
            const m = JSON.parse(e.data);
            if (m.type === "server.action.interaction_connected")
              info.connected++;
            if (m.type === "server.event.user_interrupt") info.interruptions++;
            if (m.type === "server.event.user_speech_start")
              info.speechStarts++;
            if (m.type === "server.event.transcription" && m.role === "bot")
              info.bot++;
            if (m.type === "server.media.audio_chunk" && m.audio_base64)
              info.audio++;
            if (m.type === "server.event.transcription" && m.role === "user") {
              info.heard++;
              if (/stop/i.test(m.content)) info.stops++;
            }
          });
        }
        send(t) {
          if (this.url.startsWith("wss://apps.sarvam.ai/")) {
            const m = JSON.parse(t);
            if (
              m.type === "client.media.audio_chunk" &&
              atob(m.audio_base64).length === 1280 &&
              m.sample_rate === 16000
            ) {
              info.sent++;
              const pcm = new Int16Array(
                Uint8Array.from(atob(m.audio_base64), (c) => c.charCodeAt(0))
                  .buffer,
              );
              if (pcm.some((v) => Math.abs(v) > 512)) info.speakingFrames++;
            }
            if (m.type === "client.system.pong" && m.event_id === 5)
              info.pongs++;
          }
          super.send(t);
        }
      };
      window.testMics = [];
      const ctx = new AudioContext({ sampleRate: 16000 });
      navigator.mediaDevices.getUserMedia = async (opts) => {
        if (opts.video) return camera(opts);
        await ctx.resume();
        const out = ctx.createMediaStreamDestination();
        window.testMics.push(out.stream.getAudioTracks()[0]);
        if (
          window.testMics.length === 1 ||
          (replay && window.testMics.length === 3)
        ) {
          const src = ctx.createOscillator();
          src.connect(out);
          src.start(ctx.currentTime + 0.2);
          src.stop(ctx.currentTime + 0.62);
        }
        window.say = async (data) => {
          const src = ctx.createBufferSource();
          src.buffer = await ctx.decodeAudioData(
            Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0)).buffer,
          );
          src.connect(out);
          src.start();
        };
        return out.stream;
      };
    },
    { cycle: cycleFor(exerciseId), id: exerciseId, replay },
  );
  await page.goto(app);
  await button("Settings").click();
  const toggle = page.getByRole("checkbox", { name: /Live conversation/ });
  await toggle.click();
  await expect(toggle).toBeChecked();
  await button("Close").click();
  assert.deepEqual(issued, ["status"]);
  const recoverySpeech = liveRecovery
    ? await clip("Stop the workout now.")
    : undefined;
  const speech = live
    ? [
        await clip("Please give me some encouragement."),
        await clip("Stop the workout now."),
      ]
    : [];
  await button("Start hands-free workout").click();
  await expect(page.locator(".tally b")).toHaveText("0", { timeout: 12000 });
  await page.evaluate(() => {
    window.startAt = performance.now();
  });
  await expect(page.locator(".tally b")).toHaveText("1", { timeout: 8000 });
  await page.evaluate(() => (window.commandGesture = "Victory"));
  await check.waitFor();
  await page.evaluate(() => (window.commandGesture = undefined));
  await page.waitForFunction(() => streamAudit.sent >= 3);
  assert.deepEqual(issued, ["status", "connect"]);
  await expect(check).toContainText("1 of 5 reps");
  if (live) {
    await page.waitForFunction(
      () => streamAudit.audio >= 2 && streamAudit.connected === 1,
    );
    // Let the opening greeting finish. Interrupt the reply to the first question.
    if (stopFirst) await page.waitForTimeout(5200);
    else {
      await page.waitForTimeout(3000);
      await page.evaluate((s) => window.say(s), speech[0]);
      await page.waitForFunction(() => streamAudit.heard > 0);
      const first = await page.evaluate(() => streamAudit.audio);
      await page.waitForFunction((n) => streamAudit.audio >= n + 4, first);
      await page.waitForTimeout(680);
      await page.waitForFunction(() =>
        document
          .querySelector(
            '[aria-label="Live coach conversation"] [role="status"]',
          )
          ?.textContent.includes("Interrupt"),
      );
    }
    await page.evaluate((s) => window.say(s), speech[1]);
  } else {
    const send = (m) => socket.send(JSON.stringify(m));
    send({
      type: "server.media.audio_chunk",
      audio_base64: Buffer.alloc(80000).toString("base64"),
    });
    await expect(check).toContainText("Interrupt any time");
    send({ type: "server.event.user_interrupt" });
    await expect(check).toContainText("Listening");
    send({ type: "server.event.transcription", role: "bot", content: "Stop" });
    await expect(check.locator("h2")).toHaveText("Stop");
    if (testGesture || handoff) {
      if (handoff) {
        send({
          type: "server.event.transcription",
          role: "user",
          content: replay ? "Show me that rep." : "How many left?",
        });
        await expect(
          page.getByRole("region", { name: "Hands-free check-in" }),
        ).toContainText(
          replay ? "Here's your last rep." : "You have 4 left in this set.",
        );
        if (replay) {
          const shown = page.getByRole("region", { name: "Last rep replay" });
          await expect(shown).toContainText("Rep 1");
          await expect(shown.locator(".current-pose")).toBeVisible();
          const panel = page.getByRole("region", {
            name: "Hands-free check-in",
          });
          assert.ok(
            await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          );
          const firstReplay = await shown.elementHandle();
          await page.waitForFunction(() => testMics.length === 4);
          assert.equal(
            await firstReplay.evaluate((el) => el.isConnected),
            false,
          );
          await expect(shown).toHaveCount(1);
          await expect(shown).toContainText("Rep 1");
          assert.equal(shortTurns, 2);
          if (process.env.FORMA_SHOTS)
            await panel.screenshot({
              path: process.env.FORMA_SHOTS + "/voice-replay.png",
            });
        }
        await page.waitForFunction(
          () => streamAudit.closed === 1 && testMics[1].readyState === "ended",
        );
      }
      await page.evaluate(() => {
        window.commandGesture = "Thumb_Down";
      });
    } else if (liveRecovery) {
      await page.evaluate((wav) => window.say(wav), recoverySpeech);
    } else if (lost) {
      // No provider speech-start or transcript. Simulate a short local utterance.
      const { wavClip } = await import("../src/interruptGuard.ts");
      const sample = new Int16Array(8000);
      for (let i = 0; i < sample.length; i++)
        sample[i] = Math.sin(i / 10) * 8000;
      const speech = Buffer.from(await wavClip([sample.buffer]).arrayBuffer());
      await page.evaluate((wav) => window.say(wav), speech.toString("base64"));
    } else
      send({
        type: "server.event.transcription",
        role: "user",
        content: "Stop",
      });
  }
  if (outage) {
    await expect(check).toHaveCount(0);
    await expect(page.locator(".finish")).toHaveCount(0);
    await expect(page.locator(".tally b")).toHaveText("1");
  } else {
    await expect(page.locator(".finish")).toBeVisible({
      timeout: live || liveRecovery ? 15000 : 5000,
    });
  }
  // The browser can acknowledge a network close after the finish UI appears.
  await page.waitForFunction(() => streamAudit.closed === 1, undefined, {
    timeout: live ? 15000 : 5000,
  });
  const report = await page.evaluate(() => ({
    ...window.streamAudit,
    micsOff:
      testMics.length >= 2 && testMics.every((t) => t.readyState === "ended"),
  }));
  assert.equal(report.micsOff, true);
  assert.equal(report.closed, 1);
  assert(
    report.audio > 0 &&
      report.sent >= 3 &&
      (testGesture || handoff || report.stops === 1 || checked > 0) &&
      report.connected === 1,
  );
  if (!live) assert.equal(report.pongs, 1);
  if (lost) {
    assert.equal(checked, 1);
    assert.equal(report.heard, 0);
    if (liveRecovery) console.log("Real Saaras recovered the missing stop.");
  }
  console.log("Independent checks", checked);
  assert.deepEqual(errors, []);
  console.log(
    (live ? "Live Sarvam" : "Simulated Sarvam") + " conversation passed",
    report,
  );
} catch (e) {
  const info = await page.evaluate(() => window.streamAudit).catch(() => null);
  console.error(
    await page.evaluate(() => ({
      ui: document.querySelector(".voice-status")?.textContent,
      tally: document.querySelector(".tally b")?.textContent,
      camera: document.querySelector(".camera")?.getAttribute("data-alignment"),
      mics: window.testMics.length,
      expired: !!document.querySelector(".finish"),
    })),
  );
  // Never include browser error text that could contain a signed URL.
  console.error(
    "Voice browser test halted",
    e.name,
    issued,
    errors,
    info,
    e.stack
      ?.split("\n")
      .find((row) => row.includes("voice-agent-browser.mjs"))
      ?.slice(-55),
  );
  process.exitCode = 1;
} finally {
  await browser.close();
}
