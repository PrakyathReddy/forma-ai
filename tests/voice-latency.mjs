// Synthetic English turns, live Sarvam calls. No physical microphone or camera.
import { chromium } from "@playwright/test";
import { vision } from "./handPractice.mjs";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
if (!process.argv.includes("--live"))
  throw Error("Pass --live to use Sarvam credits");
const root = process.env.FORMA_URL || "http://127.0.0.1:5180/";
assert.match(
  root,
  /^https?:\/\/(?:127\.0\.0\.1:\d+|localhost:\d+|forma\.beyondmatter\.ai)\/$/,
);
const cache = process.env.VOICE_FIXTURES;
assert.ok(cache, "Set VOICE_FIXTURES to a private temporary folder");
mkdirSync(cache, { recursive: true });
const prompts = [
  "What muscles do squats work?",
  "Which muscles do push ups work?",
  "What does a lunge work?",
  "What is a warm up?",
  "Why stretch after a workout?",
  "What is a plank?",
  "What does cardio mean?",
  "What is a bicep curl?",
  "Can you tell me about",
  "the benefits of walking?",
  "What muscles do",
  "pull ups work?",
];
const second = process.argv.includes("--second");
const fresh = process.argv.includes("--fresh");
const unseen = process.argv.includes("--unseen");
const holdout = process.argv.includes("--holdout");
const novel =
  holdout || unseen || process.argv.includes("--novel") || second || fresh;
if (novel)
  prompts.splice(
    0,
    prompts.length,
    "Explain the difference between strength and endurance.",
    "Why would someone use a resistance band?",
    "Can you tell me what tempo means in lifting?",
    "How does a reverse lunge differ from a split squat?",
    "Where am I at with these reps, how many more till I'm through this set?",
    "How many have I managed to do so far?",
    "What have you got lined up for me after these?",
    "Is there a simple way to remember what eccentric means?",
    "Could you explain the difference between",
    "mobility and flexibility?",
    "Can you tell me about",
    "the benefits of rowing?",
  );
if (second)
  prompts.splice(
    0,
    prompts.length,
    "How can a beginner practice balance at home?",
    "Describe a suitcase carry in plain English.",
    "Are resistance bands useful when traveling?",
    "Why is grip strength important for climbing?",
    "Do I still have many repetitions to go?",
    "Remind me what number I'm on.",
    "What's coming up after this exercise?",
    "When would you use a neutral grip?",
    "What's the difference between a squat",
    "and a hip hinge?",
    "How do I",
    "warm up before a walk?",
  );
if (fresh)
  prompts.splice(
    0,
    prompts.length,
    "Why do some runners train on hills?",
    "Teach me the basics of a farmer's walk.",
    "What does time under tension mean?",
    "Do swimmers benefit from strength training?",
    "Where does that put me in the current set?",
    "Could I get a quick update on my rep tally?",
    "Do we move on to something else after this one?",
    "How can I tell a push from a pull exercise?",
    "Could you describe the difference between",
    "isometric and dynamic exercise?",
    "What are the benefits of",
    "a slow walk after dinner?",
  );
if (unseen)
  prompts.splice(
    0,
    prompts.length,
    "Help me understand how a deadlift differs from a squat.",
    "Could you give me an example of that?",
    "I am curious about the purpose of a rowing machine.",
    "Why is it useful to practice balance?",
    "How can I distinguish a hinge from a squat?",
    "What is the role of the calves in running?",
    "Is it true that walking uphill takes more effort?",
    "In simple terms, what does cadence mean?",
    "I was wondering about",
    "the difference between a sprint and a jog?",
    "How would you explain",
    "the purpose of a cool down?",
  );
if (holdout)
  prompts.splice(
    0,
    prompts.length,
    "What makes a chin up different from a pull up?",
    "Can you explain that in simple terms?",
    "How would you describe a goblet squat to a beginner?",
    "Why do sprinters use starting blocks?",
    "What does a spotter do in a gym?",
    "Can cycling help build stamina?",
    "Which muscles are involved in a calf raise?",
    "What is the point of keeping a training diary?",
    "What is the difference between",
    "a static stretch and a dynamic stretch?",
    "Could you tell me about",
    "the role of the arms in a sprint?",
  );
const counts = process.argv.includes("--counts");
assert.ok(
  [
    holdout,
    unseen,
    fresh,
    second,
    counts,
    process.argv.includes("--novel"),
  ].filter(Boolean).length <= 1,
);
if (counts)
  prompts.splice(
    0,
    prompts.length,
    "How many left?",
    "How many more reps?",
    "How many are left?",
    "How many reps left?",
  );
const clips = [];
for (const text of prompts) {
  const file =
    cache + "/" + createHash("sha256").update(text).digest("hex") + ".wav";
  try {
    clips.push(readFileSync(file).toString("base64"));
    continue;
  } catch {}
  const r = await fetch("http://127.0.0.1:5180/api/speak", {
    method: "POST",
    headers: { "X-Forma": "1", "Content-Type": "application/json" },
    body: JSON.stringify({ text, lang: "en-IN" }),
  });
  assert.ok(r.ok);
  const data = Buffer.from(await r.arrayBuffer());
  writeFileSync(file, data);
  clips.push(data.toString("base64"));
}
const rounds = Number(process.env.ROUNDS || 3);
assert.ok(Number.isInteger(rounds) && rounds >= 1 && rounds <= 10);
const b = await chromium.launch({
  channel: "chrome",
  args: ["--use-fake-device-for-media-stream"],
});

try {
  for (let round = 0; round < rounds; round++) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    p.setDefaultTimeout(16000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route(
      /\/(?:@mediapipe_tasks-vision|vision_bundle-[\w-]+)\.js(?:\?.*)?$/,
      (r) => r.fulfill({ contentType: "text/javascript", body: vision }),
    );

    await p.addInitScript(() => {
      window.novel = location.hash === "#novel";
      window.tracks = [];
      if (window.novel) {
        const request = window.fetch;
        window.fetch = async (...args) => {
          const row = window.row;
          const path = String(args[0]).split("/").pop();
          if (
            !row ||
            !["adjust", "speak", "listen", "speech-stream"].includes(path)
          )
            return request(...args);
          row[path] = Math.round(performance.now() - window.lastInputEnd);
          const response = await request(...args);
          row[path + "End"] = Math.round(
            performance.now() - window.lastInputEnd,
          );
          if (path === "adjust")
            response
              .clone()
              .json()
              .then((r) => (row.intent = r.query ?? r.kind))
              .catch(() => {});
          return response;
        };
      }

      window.sockets = [];
      const Socket = window.WebSocket;
      window.WebSocket = class extends Socket {
        constructor(...args) {
          super(...args);
          if (!String(args[0]).startsWith("wss://apps.sarvam.ai/")) return;
          window.sockets.push(this);
          this.addEventListener("message", (e) => {
            const m = JSON.parse(e.data);
            if (window.row) {
              const ms = Math.round(performance.now() - window.lastInputEnd);
              if (
                m.type === "server.event.transcription" &&
                m.status !== "pending"
              ) {
                if (m.role === "user") {
                  window.row.user = ms;
                  if (window.novel) window.row.heard = m.content;
                  delete window.row.bot;
                  delete window.row.packet;
                  delete window.row.signal;
                } else if (m.role === "bot") {
                  window.row.bot ??= ms;
                  if (window.novel) window.row.answer = m.content;
                }
              }
              if (
                m.type === "server.media.audio_chunk" &&
                window.row.bot != null
              ) {
                if (m.audio_base64) window.lastAgentPCM = atob(m.audio_base64);
                window.row.packet ??= ms;
                if (window.row.signal == null && m.audio_base64) {
                  const data = atob(m.audio_base64);
                  for (let j = 0; j + 1 < data.length; j += 2) {
                    const word =
                      data.charCodeAt(j) | (data.charCodeAt(j + 1) << 8);
                    if (Math.abs((word << 16) >> 16) > 655) {
                      window.row.signal = ms;
                      break;
                    }
                  }
                }
              }
            }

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
        if (
          this.context !== window.source &&
          window.lastInputEnd &&
          window.measure &&
          window.transcripts > window.before
        ) {
          const samples = this.buffer.getChannelData(0);
          let i = Math.floor(offset * this.buffer.sampleRate);
          while (i < samples.length && Math.abs(samples[i]) < 0.02) i++;
          if (window.row) {
            const r = window.row;
            r.path ??=
              window.lastAgentPCM &&
              samples.length * 2 === window.lastAgentPCM.length &&
              samples.every(
                (n, i) =>
                  ((n * 32768) & 65535) ===
                  (window.lastAgentPCM.charCodeAt(2 * i) |
                    (window.lastAgentPCM.charCodeAt(2 * i + 1) << 8)),
              )
                ? "agent"
                : "dedicated";
            r.scheduled ??= Math.round(performance.now() - window.lastInputEnd);
            r.hardware ??= Math.round(
              1000 * (this.context.baseLatency + this.context.outputLatency),
            );
            r.leading = Math.round(
              1000 *
                (Math.max(0, when - this.context.currentTime) +
                  i / this.buffer.sampleRate -
                  offset),
            );
          }
          if (i < samples.length) {
            const delay =
              Math.max(0, when - this.context.currentTime) +
              i / this.buffer.sampleRate -
              offset +
              (this.context.baseLatency || 0) +
              (this.context.outputLatency || 0);
            window.row.first = Math.round(
              performance.now() + 1000 * delay - window.lastInputEnd,
            );

            window.measure = false;
          }
        }
        return start.call(this, when, offset, ...rest);
      };
      window.gesture = "Open_Palm";
      window.framesSeen = 0;
      const play = HTMLAudioElement.prototype.play;
      HTMLAudioElement.prototype.play = function () {
        this.addEventListener("playing", () => {
          if (window.measure && window.row) {
            window.row.countConfirmed = document.body.textContent.includes(
              "You have 5 left in this set.",
            );
            if (window.novel)
              window.row.line = [
                ...document.querySelectorAll('[role="status"]'),
              ]
                .map((e) => e.innerText)
                .join(" ")
                .slice(-210);
            window.row.html = Math.round(
              performance.now() - window.lastInputEnd,
            );
            window.measure = false;
          }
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
                  stream.active
                    ? ctx.fillRect(0, 0, 1, 1)
                    : clearInterval(timer),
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

    await p.goto(root + "?test=hand" + (novel ? "#novel" : ""));
    await p.getByRole("button", { name: "Start hands-free" }).click();
    await p.waitForFunction(() =>
      window.sockets.some((s) => s.readyState === 1),
    );
    await p.waitForTimeout(4200);
    for (let i = 0; i < (counts ? 8 : 10); i++) {
      const id = counts ? i % 4 : i < 8 ? (i + round * 3) % 8 : 8 + (i - 8) * 2;
      const gap = i < 8 ? 0 : [450, 750, 1000][(round + i - 8) % 3];
      await p.evaluate(
        async ({ clips, gap }) => {
          const a = window.source;
          const parts = await Promise.all(
            clips.map(async (wav) => {
              const buf = await a.decodeAudioData(
                Uint8Array.from(atob(wav), (c) => c.charCodeAt(0)).buffer,
              );
              const pcm = buf.getChannelData(0);
              let start = 0,
                end = pcm.length;
              while (end && Math.abs(pcm[end - 1]) < 0.02) end--;
              while (start < end && Math.abs(pcm[start]) < 0.02) start++;
              return {
                buf,
                begin: start / buf.sampleRate,
                end: end / buf.sampleRate,
              };
            }),
          );
          let t = a.currentTime + 0.1;
          window.row = {};
          window.measure = true;
          window.before = window.transcripts || 0;
          for (const part of parts) {
            const src = a.createBufferSource();
            src.buffer = part.buf;
            src.connect(window.out);
            const offset = Math.max(0, part.begin - 0.04);
            src.start(t, offset, part.end - offset + 0.04);
            t += part.end - offset;
            window.lastInputEnd =
              performance.now() + 1000 * (t - a.currentTime);
            t += gap / 1000 - 0.04;
          }
        },
        { clips: clips.slice(id, id + (gap ? 2 : 1)), gap },
      );
      await p.waitForFunction(
        () =>
          performance.now() > window.lastInputEnd &&
          (!window.measure || performance.now() - window.lastInputEnd > 4500),
      );
      const row = await p.evaluate(() => {
        const result = window.row;
        window.row = null;
        window.measure = false;
        return result;
      });
      console.log(JSON.stringify({ round, id, gap, ...row }));
      await p.waitForTimeout(4800);
    }
    await p.evaluate(() => (window.gesture = "Thumb_Down"));
    await p.waitForFunction(
      () =>
        window.tracks.every((t) => t.readyState === "ended") &&
        window.sockets.every((s) => s.readyState === 3),
    );
    assert.deepEqual(errors, []);
    await p.close();
  }
} finally {
  await b.close();
}
