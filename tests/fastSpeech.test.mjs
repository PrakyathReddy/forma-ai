import test from "node:test";
import assert from "node:assert/strict";
import { streamShubh } from "../src/fastSpeech.ts";
import { openSpeech } from "../hosting/stream.mjs";
const event = {
  version: "2.0",
  rawPath: "/api/speech-stream",
  headers: {
    origin: "https://forma.beyondmatter.ai",
    "x-forma": "1",
    "content-type": "application/json",
  },
  requestContext: { http: { method: "POST" } },
  body: JSON.stringify({ text: "Explain cadence." }),
};
test("speech worker checks origin, exact payload, limits and quota before synthesis", async (t) => {
  let calls = 0;
  const access = async () => {
    calls++;
    throw Object.assign(Error(), { statusCode: 429 });
  };
  for (const change of [
    { rawPath: "/api/coach" },
    { headers: {} },
    { body: "{" },
    { body: '{"text":"Hi","speaker":"other"}' },
    { body: JSON.stringify({ text: "a".repeat(551) }) },
    { body: "" },
    { isBase64Encoded: true },
    { rawQueryString: "abc" },
  ]) {
    assert.ok(
      [400, 403].includes(
        (await openSpeech({ ...event, ...change }, access)).statusCode,
      ),
    );
  }
  assert.equal(calls, 0);
  assert.equal((await openSpeech(event, access)).statusCode, 429);
  assert.equal(calls, 1);
});
test("stream worker preserves text and voice, rejects unexpected content", async (t) => {
  const stream = new ReadableStream({
    start(c) {
      c.enqueue(new Uint8Array(4000));
      c.close();
    },
  });
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.sarvam.ai/text-to-speech/stream");
    assert.deepEqual(JSON.parse(options.body), {
      text: "Explain cadence.",
      speaker: "shubh_enhi_ads",
      model: "bulbul:v4-flash",
      output_audio_codec: "linear16",
      speech_sample_rate: 16000,
      pace: 1.15,
      language_code: "en-IN",
    });
    return new Response(stream, { headers: { "content-type": "audio/pcm" } });
  });
  const result = await openSpeech(event, async () => true);
  assert.equal(result.statusCode, 200);
  assert.equal(result.stream, stream);
  globalThis.fetch.mock.mockImplementation(async () => new Response("error"));
  assert.equal((await openSpeech(event, async () => true)).statusCode, 503);
});
test("PCM reader keeps split samples intact, starts before EOF and fails on incomplete samples", async (t) => {
  globalThis.location = { protocol: "http:" };
  t.after(() => delete globalThis.location);
  const raw = Uint8Array.from({ length: 40002 }, (_, i) => i % 256);
  let source;
  const feed = new ReadableStream({
    start(c) {
      source = c;
    },
  });
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(feed, { headers: { "content-type": "audio/pcm" } }),
  );
  const chunks = [];
  const done = streamShubh("Cadence.", new AbortController().signal, (c) =>
    chunks.push(c),
  );
  source.enqueue(raw.slice(0, 1));
  source.enqueue(raw.slice(1, 3333));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(chunks.length, 1);
  source.enqueue(raw.slice(3333));
  source.close();
  await done;
  assert.ok(chunks.every((c) => !(c.length % 2)));
  assert.deepEqual(Buffer.concat(chunks), Buffer.from(raw));
  globalThis.fetch.mock.mockImplementation(
    async () =>
      new Response(new Uint8Array(3), {
        headers: { "content-type": "audio/pcm" },
      }),
  );
  await assert.rejects(
    streamShubh("Again.", new AbortController().signal, () => {}),
    /Incomplete/,
  );
});

test("hosted streaming rejection flushes its status before the handler resolves", async (t) => {
  const { Writable } = await import("node:stream");
  let meta,
    finished = false;
  globalThis.awslambda = {
    streamifyResponse: (fn) => fn,
    HttpResponseStream: {
      from: (out, info) => {
        meta = info;
        return out;
      },
    },
  };
  t.after(() => delete globalThis.awslambda);
  const { handler } = await import("../hosting/stream.mjs?test-runtime");
  const output = new Writable({
    write(chunk, enc, cb) {
      assert.equal(chunk.toString(), "Unavailable");
      setImmediate(() => {
        finished = true;
        cb();
      });
    },
  });
  assert.equal(await handler({ ...event, body: "{}" }, output), undefined);
  assert.equal(meta.statusCode, 400);
  assert.equal(meta.headers["content-type"], "text/plain");
  assert.ok(finished);
});
