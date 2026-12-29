import test from "node:test";
import assert from "node:assert/strict";
import { segmentSpeech } from "../src/openMic.ts";
import { liveSetStream } from "../src/liveSetStream.ts";
import { handTestId, handTestName } from "../src/domain.ts";

async function fixture(
  t,
  anticipate,
  cancel,
  rejectStart = false,
  pipe,
  eligible,
) {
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
          assert.ok(this.when, "only stop sources that started");
          this.stopped = true;
        },
        start(when) {
          if (rejectStart) throw Error("Playback unavailable");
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
    undefined,
    cancel,
    pipe,
    eligible,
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

test("microphone and player keep a single turn across thinking pauses and transcript delays", async (t) => {
  const f = await fixture(t);
  let clips = 0,
    starts = 0;
  const detect = segmentSpeech(
    () => {
      starts++;
      f.stream.begin();
    },
    (frames) => {
      clips++;
      f.stream.finish(frames);
    },
    undefined,
    () => f.stream.thinking(),
  );
  function feed(n, loud = false) {
    for (let i = 0; i < n; i++) {
      const frame = new Int16Array(640).fill(loud ? 3500 : 0).buffer;
      detect(frame);
      f.stream.observe(frame);
    }
  }
  // Inject both early assistant text and audio, including when the first
  // user transcript arrives after the usual short-turn cutoff.
  for (const fragment of [
    "How should I",
    "Tell me about",
    "Could you explain the difference between",
    "What is the difference between running",
    "How does this compare to",
    "I was wondering whether",
    "I was wondering",
    "I'm curious",
    "Help me understand",
    "Is it true that",
    "In simple terms",
    "How would you describe",
    "How can I distinguish",
    "Out of curiosity",
    "Where does that",
    "Why would you",
    "What are the benefits of",
    "What do I do during",
    "How is this different from",
    "Can we do lunges rather than",
    "Can you",
    "What muscles do",
    "అంటే",
    "और फिर",
    "ஆனால்",
    "മറ്റും",
  ]) {
    for (const gap of [10, 15, 20, 25, 28]) {
      for (const latency of [3, 9, 14]) {
        if (latency >= gap) continue;
        const before = clips;
        feed(10, true);
        feed(latency);
        f.line("user", fragment);
        f.line("bot", "Stale response");
        f.chunk();
        feed(gap - latency);
        assert.equal(clips, before, fragment);
        assert.equal(f.played.length, before, fragment);
        feed(12, true);
        f.line(
          "user",
          fragment +
            (fragment.includes("between")
              ? " walking and cycling?"
              : " … finish?"),
        );
        f.line("bot", "Revised response");
        f.chunk();
        feed(20);
        assert.equal(clips, before + 1, fragment);
        assert.equal(starts, clips, fragment);
        assert.equal(f.played.length, clips, fragment);
        assert.equal(f.history.at(-1)[1], "Revised response");
      }
    }
  }
  assert.equal(clips, 364);
});

test("resumed speech cancels a pending contextual reply during the silence gate", async (t) => {
  let cancels = 0;
  const f = await fixture(t, undefined, () => cancels++);
  f.stream.begin();
  f.line("user", "How many left?");
  f.quiet();
  assert.equal(cancels, 0);
  f.stream.observe(new Int16Array(640).fill(3200).buffer);
  assert.equal(cancels, 1);
  f.line("user", "Stop.");
  assert.deepEqual(f.handled, ["How many left?", "Stop."]);
  assert.equal(f.played.length, 0);
});

test("a failed start does not commit an unheard response or stop an unstarted source", async (t) => {
  const f = await fixture(t, undefined, undefined, true);
  f.stream.begin();
  f.line("user", "What does cadence mean?");
  f.quiet();
  const clip = [new ArrayBuffer(1280)];
  f.stream.finish(clip);
  f.line("bot", "Steps per minute.");
  f.chunk();
  assert.deepEqual(f.history, []);
  assert.deepEqual(f.retries, [[clip, "What does cadence mean?"]]);
});

test("unsupported claims wait for quiet, retry once with text, and yield to a revision", async (t) => {
  const f = await fixture(t);
  f.stream.begin();
  const q = "Why practice balance?";
  f.line("user", q);
  f.line("bot", "It prevents injuries.");
  f.chunk();
  assert.deepEqual(f.retries, []);
  f.quiet();
  f.line("bot", "Completely safe.");
  f.chunk();
  f.stream.finish([new ArrayBuffer(1280)]);
  assert.deepEqual(f.retries, [[[], q]]);
  assert.equal(f.played.length, 0);
  f.stream.begin();
  f.line("user", "Can you tell me about");
  f.line("bot", "Your workout is paused.");
  f.quiet();
  f.line("user", "Can you tell me about skipping?");
  f.line("bot", "It is a jumping exercise.");
  f.chunk();
  assert.equal(f.retries.length, 1);
  assert.equal(f.played.length, 1);
});

async function racing(t) {
  const jobs = [];
  const pipe = (text, signal, push) =>
    new Promise((resolve, reject) =>
      jobs.push({ text, signal, push, resolve, reject }),
    );
  const f = await fixture(
    t,
    undefined,
    undefined,
    false,
    pipe,
    (q) => q !== "How many left?",
  );
  const ask = (q = "Explain cadence.", a = "Steps per minute.") => {
    f.stream.begin();
    f.line("user", q);
    f.line("bot", a);
  };
  return { ...f, jobs, ask, pcm: new Uint8Array(3200).fill(6) };
}
test("direct speech can prepare during quiet, never overlap or replay agent speech", async (t) => {
  const f = await racing(t);
  f.ask();
  assert.equal(f.jobs[0].text, "Steps per minute.");
  f.jobs[0].push(f.pcm);
  f.chunk();
  assert.equal(f.played.length, 0);
  f.quiet();
  assert.equal(f.played.length, 1);
  f.chunk();
  f.jobs[0].push(f.pcm);
  assert.equal(f.played.length, 2);
  assert.equal(f.history.length, 1);
  f.emit("event.user_interrupt");
  assert.ok(f.jobs[0].signal.aborted);
  assert.ok(f.played.every((p) => p.stopped));
  f.jobs[0].push(f.pcm);
  assert.equal(f.played.length, 2);
});
test("agent speech wins against slow or failed synthesis and repeated losses back off", async (t) => {
  const f = await racing(t);
  for (let i = 0; i < 2; i++) {
    f.ask();
    f.quiet();
    f.jobs[i].push(new Uint8Array(3200));
    f.chunk();
    assert.ok(f.jobs[i].signal.aborted);
    f.jobs[i].push(f.pcm);
    assert.equal(f.played.length, i + 1);
  }
  for (let i = 0; i < 5; i++) {
    f.ask();
    f.quiet();
    f.chunk();
  }
  assert.equal(f.jobs.length, 2);
  f.ask();
  f.quiet();
  f.jobs[2].reject(Error("offline"));
  await new Promise((resolve) => setImmediate(resolve));
  f.chunk();
  assert.equal(f.played.length, 8);
});
test("no speculative audio for local facts, unfinished questions, unsafe claims or revised turns", async (t) => {
  const f = await racing(t);
  f.ask("How many left?");
  f.quiet();
  f.ask("Could you tell me about");
  f.quiet();
  f.ask("Why practice balance?", "It prevents injuries.");
  f.quiet();
  assert.equal(f.jobs.length, 0);
  f.ask();
  f.jobs[0].push(f.pcm);
  f.line("user", "Explain stride length.");
  assert.ok(f.jobs[0].signal.aborted);
  f.line("bot", "The distance covered.");
  f.jobs[1].push(f.pcm);
  f.quiet();
  assert.deepEqual(f.history, [
    ["Explain stride length.", "The distance covered."],
  ]);
  f.ac.abort();
  assert.ok(f.jobs[1].signal.aborted);
});

test("resuming before quiet cancels even fully synthesized audio, including late responses", async (t) => {
  const f = await racing(t);
  for (let gap = 0; gap < 10; gap++) {
    f.ask();
    const job = f.jobs.at(-1);
    for (let j = 0; j < gap; j++) f.stream.observe(new ArrayBuffer(1280));
    job.push(f.pcm);
    job.resolve();
    await new Promise((resolve) => setImmediate(resolve));
    f.emit("event.user_speech_start");
    job.push(f.pcm);
    f.quiet();
    assert.equal(f.played.length, 0);
  }
  f.ask("What is cadence?", "సమాధానం");
  f.quiet();
  f.chunk();
  assert.equal(f.jobs.length, 10);
  assert.equal(f.played.length, 1);
});

test("the selected stream stays exclusive across different arrival orders", async (t) => {
  for (const directAt of [0, 4, 9, 10, 12, 15])
    for (const agentAt of [0, 5, 8, 10, 13, 15]) {
      const f = await racing(t);
      f.ask();
      const job = f.jobs[0];
      for (let i = 0; i <= 16; i++) {
        if (i === directAt) job.push(f.pcm);
        if (i === agentAt) f.chunk();
        f.stream.observe(new ArrayBuffer(1280));
        assert.equal(
          f.played.length,
          i >= 9 && i >= Math.min(directAt, agentAt) ? 1 : 0,
        );
      }
      assert.equal(f.history.length, 1);
      f.ac.abort();
    }
});

test("rejected hand instructions never reach playback or turn history", async (t) => {
  const f = await fixture(t);
  for (const line of [
    "Let's keep going with exercise 53.",
    "Keep your thumb wrapped inside the fist for a safer, stronger grip.",
  ]) {
    f.stream.begin();
    f.line("user", "Can you elaborate?");
    f.line("bot", line);
    f.chunk();
    f.quiet();
    f.stream.finish([new ArrayBuffer(1280)]);
  }
  assert.equal(f.retries.length, 2);
  assert.deepEqual(f.history, []);
  assert.equal(f.played.length, 0);
});
