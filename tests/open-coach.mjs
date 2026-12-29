// Default uses simulated speech and APIs. --live uses synthetic Bulbul replies
// and real Saaras/105B through a local server. No real devices or recordings.
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { vision as bodyVision } from "./movement.mjs";
import { vision } from "./handPractice.mjs";
const app = process.env.FORMA_URL || "http://127.0.0.1:5180";
assert.match(app, /^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/);
const retry = process.argv.includes("--retry");
const workout = process.argv.includes("--workout");
const streaming = process.argv.includes("--stream");
const live = process.argv.includes("--live");
if (streaming && !live)
  throw Error("Use --stream with --live to run the paid local check.");
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--use-fake-device-for-media-stream"],
});
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const alternate = process.argv.includes("--alternate");
  if (alternate)
    await p.addInitScript(() =>
      localStorage.setItem("forma.coachVoice", "Ishita"),
    );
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
  const replies = streaming
    ? [
        "What muscles do squats work?",
        "Which muscles do push ups work?",
        "How many left?",
        "Stop the workout now.",
      ]
    : [
        "What does a rainbow look like?",
        "Why does it have different colors?",
        "How many left?",
        "Stop.",
      ];
  if (retry) {
    assert.ok(!live);
    replies.splice(
      0,
      4,
      "Maybe",
      "Can you help me?",
      "How many left?",
      "Stop.",
    );
  }
  const handHelp = process.argv.includes("--hand-help");
  if (handHelp) {
    assert.ok(!live && !workout && !retry);
    replies.splice(
      0,
      4,
      "Okay, can we get started?",
      "Should I keep my thumb outside the fist or inside the fist, which is better?",
      "What should I do now?",
      "Stop.",
    );
  }
  const questions = process.argv.includes("--questions");
  if (questions) {
    assert.ok(!live && !streaming && !retry);
    replies.splice(
      0,
      4,
      "Coach, remind me how many have I done so far?",
      "And in total?",
      "Where am I at with this set, how many until I finish?",
      "Stop.",
    );
  }
  const zoom = process.argv.includes("--zoom");
  if (zoom) {
    assert.ok(!live && !alternate && !streaming);
    replies.splice(
      0,
      4,
      "Can you come a little closer?",
      "A bit more.",
      "The other way.",
      "You need to go back a little.",
      "Adjust camera.",
      "Restore the original view.",
      "Can you make the camera shot tighter around me?",
      "Stop.",
    );
  }
  let socket;
  const mockStream =
    (alternate || zoom || questions || handHelp) &&
    !live &&
    process.argv.includes("--mock-stream");
  if (mockStream)
    await p.routeWebSocket("wss://apps.sarvam.ai/**", (ws) => {
      socket = ws;
      ws.onMessage((raw) => {
        if (JSON.parse(raw).type === "client.action.interaction_start")
          ws.send(
            JSON.stringify({ type: "server.action.interaction_connected" }),
          );
      });
    });
  let n = 0;
  let stockRequests = 0;
  let startedTurns = false;
  if (streaming && !workout)
    await p.route(/\.wav(?:\?.*)?$/, async (r) => {
      stockRequests++;
      await new Promise((resolve) => setTimeout(resolve, 1200));
      await r.continue();
    });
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
    if (mockStream && path === "/api/voice-agent")
      return r.fulfill({ json: { url: "wss://apps.sarvam.ai/mock?test=1" } });
    if (path === "/api/voice-agent")
      return streaming && live
        ? r.continue()
        : r.fulfill({ status: 503, json: {} });
    if (path === "/api/listen") {
      assert.equal(req.postDataBuffer().toString("ascii", 0, 4), "RIFF");
      // The interruption guard may recheck short clips independently.
      if (mockStream) return r.fulfill({ json: { text: "" } });
      const text = replies[n++];
      return live ? r.continue() : r.fulfill({ json: { text } });
    }
    const data = req.postDataJSON();
    if (alternate && ["/api/speak", "/api/adjust"].includes(path))
      assert.equal(data.voice, "Ishita");
    if (path === "/api/coach" && data.kind === "encouragement")
      return r.fulfill({ json: {} });
    if (path === "/api/coach" && data.kind === "opening") {
      return live
        ? r.continue()
        : r.fulfill({ json: { line: "A fresh introduction." } });
    }
    if (path === "/api/adjust") {
      assert.equal(data.spoken, true);
      if (zoom) {
        assert.equal(data.camera, true);
        assert.match(data.text, /tighter/);
        return r.fulfill({ json: { kind: "camera", zoom: "in" } });
      }
      history.push(data.dialogue);
      if (questions) {
        assert.match(data.text, /until I finish/);
        return r.fulfill({ json: { kind: "lookup", query: "remaining" } });
      }
      if (retry)
        return r.fulfill({ status: 503, json: { error: "Temporary failure" } });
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
      if (
        n ||
        streaming ||
        (mockStream && history.length) ||
        ((questions || handHelp) && startedTurns)
      )
        spoken.push(data.text);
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
    window.streamTimes = [];
    window.agentPlays = 0;
    window.sockets = [];
    const Socket = window.WebSocket;
    window.WebSocket = class extends Socket {
      constructor(...args) {
        super(...args);
        if (!String(args[0]).startsWith("wss://apps.sarvam.ai/")) return;
        window.sockets.push(this);
        this.addEventListener("message", (e) => {
          const m = JSON.parse(e.data);

          if (
            m.type === "server.event.transcription" &&
            m.role === "user" &&
            m.status !== "pending"
          )
            window.transcripts = (window.transcripts || 0) + 1;
        });
      }
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (
      when = 0,
      offset = 0,
      ...rest
    ) {
      if (this.context !== window.source) window.agentPlays++;
      if (
        this.context !== window.source &&
        window.lastInputEnd &&
        window.measure &&
        window.transcripts > window.before &&
        performance.now() >= window.lastInputEnd
      ) {
        const samples = this.buffer.getChannelData(0);
        let i = Math.floor(offset * this.buffer.sampleRate);
        while (i < samples.length && Math.abs(samples[i]) < 0.02) i++;
        if (i < samples.length) {
          const delay =
            Math.max(0, when - this.context.currentTime) +
            i / this.buffer.sampleRate -
            offset +
            (this.context.baseLatency || 0) +
            (this.context.outputLatency || 0);
          window.streamTimes.push(
            Math.round(performance.now() + 1000 * delay - window.lastInputEnd),
          );
          window.measure = false;
        }
      }
      return start.call(this, when, offset, ...rest);
    };
    const stop = AudioBufferSourceNode.prototype.stop;
    AudioBufferSourceNode.prototype.stop = function (...args) {
      if (this.context !== window.source) window.cuts++;
      return stop.apply(this, args);
    };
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
  await p.waitForTimeout(streaming ? 4200 : 650);
  assert.equal(n, 0);
  if (workout) {
    await p.evaluate(() => (window.knee = 80));
    await p.waitForTimeout(450);
    await p.evaluate(() => (window.knee = 175));
    await expect(p.locator(".tally b")).toHaveText("1");
    await p.waitForTimeout(350);
  }
  const zoomBtn = p.getByRole("button", { name: "Camera zoom", exact: true });
  async function checkZoom(scale) {
    await expect(zoomBtn).toHaveText(scale + "×");
    await p.waitForTimeout(310);
    const [video, overlay] = await p
      .locator(".camera video,.camera canvas")
      .evaluateAll((nodes) =>
        nodes.map((el) => {
          const m = new DOMMatrix(getComputedStyle(el).transform);
          return [m.a, m.d, m.e, m.f, el.clientWidth, el.clientHeight];
        }),
      );
    assert.deepEqual(video, overlay);
    assert.ok(
      Math.abs(video[0] + scale) < 0.01 && Math.abs(video[1] - scale) < 0.01,
      JSON.stringify(video),
    );
  }
  if (zoom) {
    await checkZoom(1);
    const h = (await p.locator(".camera").boundingBox()).height;
    await p
      .locator("main.session")
      .evaluate((el) => el.classList.add("checking"));
    assert.equal((await p.locator(".camera").boundingBox()).height, h);
    await p
      .locator("main.session")
      .evaluate((el) => el.classList.remove("checking"));
    for (const [label, scale] of [
      ["Zoom in", 1.25],
      ["Reset zoom", 1],
    ]) {
      await zoomBtn.click();
      await p.getByRole("button", { name: label, exact: true }).click();
      await checkZoom(scale);
    }
  }
  startedTurns = true;
  for (let i = 0; i < replies.length; i++) {
    const plays = await p.evaluate(() => window.plays);
    await p.evaluate(async (i) => {
      const a = window.source;
      if (window.wav) {
        const src = a.createBufferSource();
        src.buffer = await a.decodeAudioData(window.wav[i]);
        const pcm = src.buffer.getChannelData(0);
        let end = pcm.length;
        while (end && Math.abs(pcm[end - 1]) < 0.02) end--;
        window.measure = true;
        window.before = window.transcripts || 0;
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
    if (mockStream) {
      await p.waitForTimeout(360);
      const send = (data) => socket.send(JSON.stringify(data));
      send({
        type: "server.event.transcription",
        role: "user",
        content: replies[i],
        status: "final",
      });
      if (i < 2) {
        send({
          type: "server.event.transcription",
          role: "bot",
          content: "Wrong speaker",
          status: "final",
        });
        send({
          type: "server.media.audio_chunk",
          audio_base64: Buffer.alloc(1600, 60).toString("base64"),
          sample_rate: 16000,
        });
      }
    }
    if (zoom) {
      if (i < replies.length - 1) {
        if (!mockStream) await expect.poll(() => n).toBe(i + 1);
        await checkZoom([1.25, 1.5, 1.25, 1, workout ? 1 : 1.7, 1, 1.25][i]);
      }
      continue;
    }
    if (streaming && i < 2) {
      await p.waitForFunction((i) => window.streamTimes.length > i, i);
      console.log(
        "Stream end to scheduled audible output",
        await p.evaluate(() => window.streamTimes.at(-1)),
        "ms",
      );
      await p.waitForTimeout(i === 0 ? 4400 : 850);
    } else if (i < 3) {
      const preparedLookup = mockStream && questions && i !== 1 && !workout;
      if (!streaming && !preparedLookup)
        await expect.poll(() => spoken.length, { timeout: 12000 }).toBe(i + 1);
      await p.waitForFunction((n) => window.plays > n, plays);
      if (preparedLookup) {
        const line = await p
          .getByRole("status")
          .filter({ hasText: i === 0 ? /done 0 of 5/ : /5 left/ })
          .innerText();
        assert.equal(spoken.length, i);
        spoken.push(line);
      }
      if (streaming)
        await expect(
          p
            .getByRole("status")
            .filter({ hasText: workout ? /11 left/ : /5 left/ }),
        ).toBeVisible();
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
  if (zoom) {
    assert.equal(history.length, 0);
    assert.equal(await p.evaluate(() => window.agentPlays), 0);
    if (mockStream)
      assert.equal(await p.evaluate(() => window.transcripts), replies.length);
    else assert.equal(n, replies.length);
  } else if (streaming) {
    console.log(
      "transcripts",
      await p.evaluate(() => window.transcripts),
      "clip checks",
      n,
    );
    await p.waitForFunction(
      () =>
        window.sockets.length &&
        window.sockets.every((s) => s.readyState === 3),
    );

    if (!workout) {
      assert.equal(stockRequests, 3);
      assert.ok(!spoken.some((line) => line.includes("5 left in this set")));
    }
    assert.equal(history.length, 0);
    assert.ok(await p.evaluate(() => window.transcripts >= 2));
  } else {
    if (mockStream) {
      assert.equal(await p.evaluate(() => window.agentPlays), 0);
      assert.equal(await p.evaluate(() => window.transcripts), 4);
    } else assert.equal(n, 4);
    if (live) console.log("Bundled audio replies", bundled);
    if (handHelp) {
      assert.equal(history.length, 0);
      assert.match(spoken[0], /open palm.*loose fist/);
      assert.match(spoken[1], /thumb outside/);
      assert.equal(spoken[2], spoken[0]);
      console.log(
        "Hand instructions, thumb position and repeat guidance passed",
      );
    } else if (questions) {
      assert.equal(history.length, 1);
      assert.match(spoken[0], workout ? /done 1 of 12/ : /done 0 of 5/);
      assert.match(spoken[1], workout ? /Total reps, 1/ : /Total reps, 0/);
    } else if (retry) {
      assert.ok(history.length >= 1);
      assert.match(spoken[0], /say it again/);
      assert.match(spoken[1], /say it again/);
    } else {
      assert.equal(history.length, 2);
      assert.deepEqual(history[0], []);
      assert.equal(history[1][0][1], spoken[0]);
    }
    if (!handHelp) assert.match(spoken[2], workout ? /11 left/ : /5 left/);
  }
  assert.equal(await p.evaluate(() => window.tracks.length), 2);
  if (!zoom) assert.ok(await p.evaluate(() => window.cuts >= 2));
  assert.deepEqual(errors, []);
  console.log(
    zoom
      ? "Camera zoom passed: stable frame, matched overlay, voice commands and cleanup."
      : retry
        ? "Unclear speech and network failure recovered, then answered count and released the mic on stop."
        : "Open mic passed: one audio track, two questions with context, interrupted speech, local count, stop and cleanup.",
    live ? "Live synthetic input" : "Mock",
  );
} finally {
  await browser.close();
}
