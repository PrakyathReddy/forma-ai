// Optional local Sarvam integration check. Uses API credits for Bulbul
// and Saaras. No physical devices, recorded users or stored media.
import { chromium, expect } from "@playwright/test";
import { vision } from "./handPractice.mjs";
import assert from "node:assert/strict";
const app = new URL(process.env.FORMA_URL || "http://127.0.0.1:5180/");
assert.ok(
  app.protocol === "http:" && ["127.0.0.1", "localhost"].includes(app.hostname),
);
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || "chrome",
});
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const said = [],
    api = [];
  await p.route(
    /\/(?:@mediapipe_tasks-vision|vision_bundle-[\w-]+)\.js(?:\?.*)?$/,
    (r) => r.fulfill({ contentType: "text/javascript", body: vision }),
  );
  await p.route("**/api/**", (r) => {
    const url = new URL(r.request().url());
    if (
      url.origin !== app.origin ||
      !["/api/speak", "/api/listen"].includes(url.pathname)
    )
      return r.abort();
    if (url.pathname === "/api/speak")
      said.push(r.request().postDataJSON().text);
    return r.continue();
  });
  p.on("response", (r) => {
    if (r.url().endsWith("/api/listen")) {
      api.push(r.status());
    }
  });
  // Exercise short reply windows on browsers without AudioWorklet support.
  await p.addInitScript(() => {window.AudioWorkletNode = undefined;});
  await p.goto(app.origin + "/?test=hand");
  const start = p.getByRole("button", {
    name: "Start hands-free",
    exact: true,
  });
  await start.waitFor();
  await p.evaluate(async () => {
    const clips = [],
      audio = new AudioContext();
    window.tracks = [];
    window.framesSeen = 0;
    window.gesture = "Open_Palm";
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        async getUserMedia({ video }) {
          let stream;
          if (video) {
            const c = document.createElement("canvas");
            c.width = c.height = 360;
            const ctx = c.getContext("2d");
            stream = c.captureStream(24);
            const timer = setInterval(
              () =>
                stream.active ? ctx.fillRect(0, 0, 1, 1) : clearInterval(timer),
              40,
            );
          } else {
            const clip = clips.shift();
            if (!clip) throw Error("Unexpected reply window");
            await audio.resume();
            const source = audio.createBufferSource(),
              dest = audio.createMediaStreamDestination();
            source.buffer = clip;
            source.connect(dest);
            source.start(audio.currentTime + 0.28);
            stream = dest.stream;
          }
          window.tracks.push(...stream.getTracks());
          return stream;
        },
      },
    });
    for (const text of ["Start.", "How did I do?", "Yes.", "Done."]) {
      const r = await fetch("/api/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Forma": "1" },
        body: JSON.stringify({ lang: "en-IN", text }),
      });
      if (!r.ok) throw Error("Synthetic reply unavailable " + r.status);
      clips.push(await audio.decodeAudioData(await r.arrayBuffer()));
    }
  });
  const show = async (g) =>
    p.evaluate((g) => {
      window.gesture = g;
    }, g);
  const cue = async (s) =>
    expect(p.locator(".camera span")).toHaveText(s, { timeout: 40000 });
  const reps = async (n) =>
    expect(p.locator(".hand-count b, .practice-summary strong b")).toHaveText(
      String(n),
    );
  await p.evaluate(() => {
    window.coachRates = [];
    const play = HTMLAudioElement.prototype.play;
    HTMLAudioElement.prototype.play = function () {
      this.addEventListener(
        "playing",
        () => {
          window.coachRates.push([this.playbackRate, this.preservesPitch]);
        },
        { once: true },
      );
      return play.call(this);
    };
  });
  const started = performance.now();
  await start.click();
  for (let n = 1; n <= 5; n++) {
    await cue("Make a loose fist");
    await show("Closed_Fist");
    await cue("Open your hand again");
    await show("Open_Palm");
    await reps(n);
    if (n === 2) {
      await p.locator(".voice-check").waitFor();
      await p
        .locator(".voice-check")
        .waitFor({ state: "hidden", timeout: 45000 });
    }
  }
  await start.waitFor({ timeout: 30000 });
  await p.waitForFunction(() =>
    window.tracks.every((t) => t.readyState === "ended"),
  );
  const times = await p
    .locator(".practice-summary .measured strong")
    .allTextContents();
  assert.equal(times.length, 5);
  assert.ok(
    said.some((x) => x.includes("about " + times[1].slice(0, -1) + " seconds")),
  );
  assert.deepEqual(api, [200, 200, 200, 200]);
  const rates = await p.evaluate(() => window.coachRates);
  assert.ok(
    rates.length >= 4 && rates.every(([rate, pitch]) => rate === 1.15 && pitch),
  );
  console.log(
    "Practice elapsed",
    Math.round(performance.now() - started),
    "ms",
  );
  console.log(
    "Three simulated squeezes, four synthesized replies, spoken rep timing and media release passed.",
  );
} finally {
  await browser.close();
}
