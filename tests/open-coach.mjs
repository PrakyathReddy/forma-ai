// Default uses simulated speech and APIs. --live uses synthetic Bulbul replies
// and real Saaras/105B through a local server. No real devices or recordings.
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { vision as bodyVision } from "./movement.mjs";
import { vision } from "./handPractice.mjs";
const app = process.env.FORMA_URL || "http://127.0.0.1:5180";
assert.match(app, /^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/);
const workout = process.argv.includes("--workout");
const live = process.argv.includes("--live");
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--use-fake-device-for-media-stream"],
});
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(14000);
  const errors = [],
    history = [],
    spoken = [];
  if (live) {
    p.on("requestfinished", (r) => {
      if (r.url().includes("/api/"))
        console.log(
          new URL(r.url()).pathname,
          Math.round(r.timing().responseEnd),
          "ms",
        );
    });
  }
  let bundled = 0;
  p.on("response", async (r) => {
    if (live && r.url().endsWith("/api/adjust") && r.ok()) {
      const reply = await r.json().catch(() => null);
      if (reply?.audio) {
        bundled++;
        spoken.push(reply.reply);
      }
    }
  });
  p.on("pageerror", (e) => errors.push(e.message));
  const replies = [
    "What does a rainbow look like?",
    "Why does it have different colors?",
    "How many left?",
    "Stop.",
  ];
  let n = 0;
  await p.route(
    /\/(?:@mediapipe_tasks-vision|vision_bundle-[\w-]+)\.js(?:\?.*)?$/,
    (r) =>
      r.fulfill({
        contentType: "text/javascript",
        body: workout ? bodyVision : vision,
      }),
  );
  await p.route("**/api/**", (r) => {
    const req = r.request(),
      path = new URL(req.url()).pathname;
    if (path === "/api/listen") {
      assert.equal(req.postDataBuffer().toString("ascii", 0, 4), "RIFF");
      const text = replies[n++];
      return live ? r.continue() : r.fulfill({ json: { text } });
    }
    const data = req.postDataJSON();
    if (path === "/api/coach" && data.kind === "opening") {
      return live
        ? r.continue()
        : r.fulfill({ json: { line: "A fresh introduction." } });
    }
    if (path === "/api/adjust") {
      assert.equal(data.spoken, true);
      history.push(data.dialogue);
      return live
        ? r.continue()
        : r.fulfill({
            json: {
              kind: "answer",
              reply: "Sample spoken explanation " + history.length,
            },
          });
    }
    if (path === "/api/speak") {
      if (n) spoken.push(data.text);
      else if (!workout && !live) assert.match(data.text, /Let’s get started/);
      if (live) return r.continue();
      const b = Buffer.alloc(44 + 16000 * 2 * 6);
      b.write("RIFF");
      b.writeUInt32LE(b.length - 8, 4);
      b.write("WAVEfmt ", 8);
      b.writeUInt32LE(16, 16);
      b.writeUInt16LE(1, 20);
      b.writeUInt16LE(1, 22);
      b.writeUInt32LE(16000, 24);
      b.writeUInt32LE(32000, 28);
      b.writeUInt16LE(2, 32);
      b.writeUInt16LE(16, 34);
      b.write("data", 36);
      b.writeUInt32LE(b.length - 44, 40);
      return r.fulfill({ contentType: "audio/wav", body: b });
    }
    errors.push(path);
    return r.abort();
  });
  await p.addInitScript(() => {
    window.tracks = [];
    window.knee = 175;
    window.gesture = "Open_Palm";
    window.framesSeen = 0;
    window.plays = 0;
    window.cuts = 0;
    const play = HTMLAudioElement.prototype.play;
    HTMLAudioElement.prototype.play = function () {
      this.addEventListener("playing", () => {
        window.plays++;
        if (window.lastInputEnd)
          window.turnMs = Math.round(performance.now() - window.lastInputEnd);
      });
      this.addEventListener("pause", () => {
        if (!this.ended) window.cuts++;
      });
      return play.call(this);
    };
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        async getUserMedia({ video }) {
          let stream;
          if (video) {
            const c = document.createElement("canvas");
            c.width = c.height = 320;
            const ctx = c.getContext("2d");
            stream = c.captureStream(24);
            const timer = setInterval(
              () =>
                stream.active ? ctx.fillRect(0, 0, 1, 1) : clearInterval(timer),
              40,
            );
          } else {
            const audio = (window.source = new AudioContext());
            await audio.resume();
            window.out = audio.createMediaStreamDestination();
            stream = window.out.stream;
          }
          window.tracks.push(...stream.getTracks());
          return stream;
        },
      },
    });
  });
  await p.goto(workout ? app : app + "/?test=hand");
  if (workout) await p.getByRole("button", { name: "Settings" }).click();
  await expect(
    p.getByRole(workout ? "checkbox" : "switch", {
      name: /Talk during sets|Live conversation/,
    }),
  ).toHaveCount(0);
  if (workout)
    await p.getByRole("button", { name: "Close", exact: true }).click();
  await expect(
    p.getByRole("button", { name: "Start hands-free" }),
  ).toHaveAccessibleDescription(/Mic on.*Sarvam/i);
  assert.equal(await p.evaluate(() => window.tracks.length), 0);
  if (live)
    await p.evaluate(async (lines) => {
      window.wav = [];
      for (const text of lines) {
        const r = await fetch("/api/speak", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Forma": "1" },
          body: JSON.stringify({ text, lang: "en-IN" }),
        });
        if (!r.ok) throw Error("No synthetic audio");
        window.wav.push(await r.arrayBuffer());
      }
    }, replies);
  await p.getByRole("button", { name: "Start hands-free" }).click();
  await p.getByText("Listening", { exact: true }).waitFor();
  await p.waitForTimeout(650);
  assert.equal(n, 0);
  if (workout) {
    await p.evaluate(() => (window.knee = 80));
    await p.waitForTimeout(450);
    await p.evaluate(() => (window.knee = 175));
    await expect(p.locator(".tally b")).toHaveText("1");
    await p.waitForTimeout(350);
  }
  for (let i = 0; i < 4; i++) {
    const plays = await p.evaluate(() => window.plays);
    await p.evaluate(async (i) => {
      const a = window.source;
      if (window.wav) {
        const src = a.createBufferSource();
        src.buffer = await a.decodeAudioData(window.wav[i]);
        const pcm = src.buffer.getChannelData(0);
        let end = pcm.length;
        while (end && Math.abs(pcm[end - 1]) < 0.02) end--;
        window.lastInputEnd =
          performance.now() + (1000 * end) / src.buffer.sampleRate;
        src.connect(window.out);
        src.start();
      } else {
        const src = a.createOscillator();
        src.connect(window.out);
        src.start();
        src.stop(a.currentTime + 0.4);
      }
    }, i);
    if (i < 3) {
      await expect.poll(() => spoken.length, { timeout: 12000 }).toBe(i + 1);
      await p.waitForFunction((n) => window.plays > n, plays);
      if (live)
        console.log(
          "End of input to playback",
          await p.evaluate(() => window.turnMs),
          "ms",
        );
      await p.waitForTimeout(110);
    }
  }
  await p.waitForFunction(() =>
    window.tracks.every((t) => t.readyState === "ended"),
  );
  assert.equal(n, 4);
  if (live) console.log("Bundled audio replies", bundled);
  assert.equal(history.length, 2);
  assert.deepEqual(history[0], []);
  assert.equal(history[1][0][1], spoken[0]);
  assert.match(spoken[2], workout ? /11 left/ : /3 left/);
  assert.equal(await p.evaluate(() => window.tracks.length), 2);
  assert.ok(await p.evaluate(() => window.cuts >= 2));
  assert.deepEqual(errors, []);
  console.log(
    "Open mic passed: one audio track, two questions with context, interrupted speech, local count, stop and cleanup.",
    live ? "Live synthetic input" : "Mock",
  );
} finally {
  await browser.close();
}
