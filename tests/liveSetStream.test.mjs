import test from "node:test";
import assert from "node:assert/strict";
import { liveSetStream } from "../src/liveSetStream.ts";
import { handTestId, handTestName } from "../src/domain.ts";

async function fixture(t, anticipate) {
  let socket;
  const ac = new AbortController(),
    sent = [],
    played = [],
    handled = [],
    retries = [],
    history = [];
  const globals = {
    location: { protocol: "http:" },
    document: { hidden: false },
    window: globalThis,
    fetch: async (url, req) => {
      assert.equal(url, "/api/voice-agent");
      assert.deepEqual(JSON.parse(req.body), { action: "connect" });
      return Response.json({
        url: "wss://apps.sarvam.ai/voice?ticket=fixture",
      });
    },
    WebSocket: class {
      static OPEN = 1;
      readyState = 1;
      bufferedAmount = 0;
      constructor() {
        socket = this;
      }
      send(raw) {
        sent.push(JSON.parse(raw));
      }
      close() {
        this.readyState = 3;
      }
    },
  };
  for (const [key, value] of Object.entries(globals)) {
    const prior = globalThis[key];
    globalThis[key] = value;
    t.after(() => (globalThis[key] = prior));
  }
  t.after(() => ac.abort());
  const audio = {
    currentTime: 1,
    destination: {},
    createBuffer(_, n, hz) {
      return { duration: n / hz, getChannelData: () => new Float32Array(n) };
    },
    createBufferSource() {
      return {
        connect() {},
        disconnect() {},
        stop() {
          this.stopped = true;
        },
        start(when) {
          this.when = when;
          played.push(this);
        },
      };
    },
  };
  const stream = liveSetStream(
    audio,
    "en-IN",
    handTestId,
    ac.signal,
    (text) => {
      handled.push(text);
      return !["How many left?", "Stop."].includes(text);
    },
    (...args) => retries.push(args),
    () => {},
    (...args) => history.push(args),
    anticipate,
  );
  await new Promise((resolve) => setImmediate(resolve));
  socket.onopen();
  const emit = (type, fields = {}) =>
    socket.onmessage?.({
      data: JSON.stringify({ type: "server." + type, ...fields }),
    });
  emit("action.interaction_connected");
  const chunk = () =>
    emit("media.audio_chunk", {
      audio_base64: Buffer.alloc(3200, 5).toString("base64"),
      sample_rate: 16000,
    });
  const line = (role, content) =>
    emit("event.transcription", { role, content });
  const quiet = () => {
    for (let i = 0; i < 10; i++) stream.observe(new ArrayBuffer(1280));
  };
  return {
    ac,
    socket,
    sent,
    played,
    handled,
    retries,
    history,
    stream,
    emit,
    chunk,
    line,
    quiet,
  };
}
test("continuous PCM uses a signed session, suppresses greeting and schedules consecutive audio immediately", async (t) => {
  const f = await fixture(t);
  assert.deepEqual(f.sent[0].agent_variables, { exercise_name: handTestName });
  f.stream.push(new ArrayBuffer(256));
  assert.equal(Buffer.from(f.sent[1].audio_base64, "base64").length, 256);
  f.line("bot", "Your set is paused.");
  f.chunk();
  assert.equal(f.played.length, 0);
  f.stream.begin();
  f.line("user", "What muscles?");
  f.chunk();
  f.emit("event.user_interrupt");
  f.line("user", "What muscles do squats work?");
  f.line("bot", "Quads and glutes.");
  assert.deepEqual(f.handled, []);
  f.quiet();
  f.chunk();
  f.chunk();
  assert.equal(f.played.length, 2);
  assert.ok(f.played[0].when < 1.02);
  assert.ok(Math.abs(f.played[1].when - f.played[0].when - 0.1) < 0.001);
  f.stream.finish([new ArrayBuffer(1280)]);
  f.stream.begin();
  assert.ok(f.played.every((p) => p.stopped));
  f.line("user", "What muscles do squats work? How many left?");
  f.quiet();
  f.line("bot", "Wrong count");
  f.chunk();
  assert.deepEqual(f.handled, [
    "What muscles do squats work?",
    "How many left?",
  ]);
  assert.equal(f.history.length, 1);
  assert.equal(f.played.length, 2);
  f.line("user", "Stop.");
  assert.equal(f.handled.at(-1), "Stop.");
  f.ac.abort();
  assert.equal(f.socket.readyState, 3);
});
test("dropped stream reuses the unanswered clip once and hidden tabs release the socket", async (t) => {
  const f = await fixture(t);
  f.stream.begin();
  f.quiet();
  const clip = [new ArrayBuffer(1280)];
  assert.equal(f.stream.finish(clip), true);
  f.socket.onerror();
  assert.equal(f.socket.readyState, 3);
  assert.equal(f.retries.length, 1);
  assert.equal(f.retries[0][0], clip);
  f.stream.begin();
  assert.equal(f.stream.active(), false);
});
test("hidden set never sends a microphone frame", async (t) => {
  const f = await fixture(t);
  document.hidden = true;
  f.stream.push(new ArrayBuffer(256));
  assert.equal(f.socket.readyState, 3);
  assert.equal(f.sent.length, 1);
});

test("Eager holds early audio, drops it on a thinking pause and plays the revised answer only", async (t) => {
  const f = await fixture(t);
  f.stream.begin();
  f.line("user", "Could you explain how to");
  f.line("bot", "Premature.");
  f.chunk();
  f.quiet();
  f.quiet();
  assert.equal(f.stream.thinking(), true);
  assert.deepEqual(f.played, []);
  assert.deepEqual(f.handled, []);
  f.stream.observe(new Int16Array(640).fill(3500).buffer);
  f.line("user", "Could you explain how to start?");
  f.line("bot", "Show your open hand.");
  f.chunk();
  assert.equal(f.played.length, 0);
  f.quiet();
  assert.equal(f.played.length, 1);
  assert.deepEqual(f.history, [
    ["Could you explain how to start?", "Show your open hand."],
  ]);
});
test("a late isolated count overrides a merged transcript without playing two answers", async (t) => {
  const f = await fixture(t);
  f.stream.begin();
  f.line("user", "Which muscle? How many?");
  f.quiet();
  f.stream.countRequest("How many left?");
  f.line("bot", "An unrelated reply.");
  f.chunk();
  f.stream.countRequest("How many left?");
  assert.deepEqual(f.handled, ["Which muscle? How many?", "How many left?"]);
  assert.deepEqual(f.played, []);
});
test("missing speech recovers just that turn, then the next question can still stream", async (t) => {
  const f = await fixture(t);
  f.stream.begin();
  f.quiet();
  f.stream.finish([new ArrayBuffer(1280)]);
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(f.retries.length, 1);
  f.stream.begin();
  f.line("user", "How do I start?");
  f.quiet();
  f.line("bot", "Open your palm.");
  f.chunk();
  assert.equal(f.played.length, 1);
  assert.equal(f.socket.readyState, 1);
});

test("a late unfinished transcript extends the pause without playing the early answer", async (t) => {
  const f = await fixture(t);
  f.stream.begin();
  f.quiet();
  assert.equal(f.stream.thinking(), true);
  f.line("user", "How should I...");
  f.line("bot", "Start.");
  f.chunk();
  f.quiet();
  assert.equal(f.stream.thinking(), true);
  assert.deepEqual(f.handled, []);
  assert.deepEqual(f.played, []);
  f.stream.observe(new Int16Array(640).fill(2500).buffer);
  f.line("user", "How should I breathe?");
  f.line("bot", "Breathe naturally.");
  f.chunk();
  f.quiet();
  assert.deepEqual(f.history, [
    ["How should I breathe?", "Breathe naturally."],
  ]);
});

test("warming a count never confirms it and stop wins during the quiet window", async (t) => {
  const warm = [];
  const f = await fixture(t, (text) => warm.push(text));
  f.stream.begin();
  f.line("user", "How many left?");
  assert.deepEqual(warm, ["How many left?"]);
  assert.deepEqual(f.handled, []);
  f.line("user", "Stop.");
  f.quiet();
  assert.deepEqual(f.handled, ["Stop."]);
  assert.deepEqual(f.played, []);
});
