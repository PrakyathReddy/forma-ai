import assert from "node:assert/strict";
import test from "node:test";
import { createHandler } from "../hosting/handler.mjs";
import { initial } from "../src/domain.ts";

function post(path, body = {}) {
  const binary = Buffer.isBuffer(body);
  return {
    version: "2.0",
    rawPath: "/api/" + path,
    requestContext: { http: { method: "POST", sourceIp: "192.0.2.1" } },
    headers: {
      origin: "https://forma.beyondmatter.ai",
      "x-forma": "1",
      "content-type": binary ? "audio/webm" : "application/json",
    },
    isBase64Encoded: binary,
    body: binary ? body.toString("base64") : JSON.stringify(body),
  };
}

test("Lambda validates route, method, origin, type and size before charging a request", async () => {
  let calls = 0;
  const handle = createHandler(async () => calls++);
  const request = post("coach");
  for (const [changes, status] of [
    [{ rawPath: "/api/unknown" }, 403],
    [{ requestContext: { http: { method: "GET" } } }, 403],
    [
      { headers: { ...request.headers, origin: "https://beyondmatter.ai" } },
      403,
    ],
    [{ headers: { ...request.headers, origin: undefined } }, 403],
    [{ headers: { ...request.headers, "x-forma": undefined } }, 403],
    [{ headers: { ...request.headers, "content-encoding": "gzip" } }, 415],
    [post("listen"), 415],
    [post("speak", Buffer.from([1])), 415],
    [post("coach", { text: "a".repeat(12288) }), 413],
    [post("listen", Buffer.alloc(3 * 1024 * 1024 + 1)), 413],
    [{ body: "" }, 400],
  ]) {
    const result = await handle({ ...request, ...changes });
    assert.equal(result.statusCode, status);
    assert.equal(result.headers["cache-control"], "no-store");
  }
  assert.equal(calls, 0);
});

test("Lambda access errors are closed and reveal no internal details", async () => {
  for (const statusCode of [403, 429, 503, undefined]) {
    const handle = createHandler(async () => {
      throw Object.assign(new Error("private details"), { statusCode });
    });
    const result = await handle(post("coach"));
    assert.equal(result.statusCode, statusCode ?? 503);
    assert.doesNotMatch(result.body, /private details/);
  }
});

test("Lambda preserves binary mic bytes, UTF-8 text and binary speech", async () => {
  const audio = Buffer.from([0, 255, 137, 10, 13, 0, 233]);
  const text = "సరే";
  let calls = 0;
  const handle = createHandler(async () => {
    calls++;
    return {
      speechToText: {
        async transcribe({ file }) {
          assert.deepEqual(Buffer.from(await file.arrayBuffer()), audio);
          assert.equal(file.type, "audio/webm");
          return { transcript: text };
        },
      },
      textToSpeech: {
        async convert(input) {
          assert.equal(input.speaker, "shubh_enhi_ads");
          assert.equal(input.text, text);
          return { audios: [audio.toString("base64")] };
        },
      },
    };
  });
  const transcript = await handle(post("listen", audio));
  assert.equal(transcript.statusCode, 200);
  assert.equal(JSON.parse(transcript.body).text, text);
  const speech = await handle(post("speak", { text, lang: "te-IN" }));
  assert.equal(speech.statusCode, 200);
  assert.equal(speech.headers["content-type"], "audio/wav");
  assert.equal(speech.headers["cache-control"], "no-store");
  assert.equal(speech.isBase64Encoded, true);
  assert.deepEqual(Buffer.from(speech.body, "base64"), audio);
  assert.equal(calls, 2);
});

test("Lambda routes use the same planner, preview and adjustment checks as local Express", async () => {
  const content = JSON.stringify({ kind: "normal", reply: "Welcome." });
  const handle = createHandler(async () => ({
    chat: {
      completions: async () => ({ choices: [{ message: { content } }] }),
    },
  }));
  const plan = { plan: initial, lang: "en-IN" };
  const coach = await handle(post("coach", { ...plan, text: "Hi" }));
  assert.equal(JSON.parse(coach.body).reply, "Welcome.");
  const preview = await handle(post("preview", plan));
  assert.match(JSON.parse(preview.body).text, /bodyweight squats/);
  const stop = await handle(
    post("adjust", {
      lang: "en-IN",
      currentId: 0,
      text: "stop",
      handsFree: true,
      prior: { seconds: 300, quiet: false, standing: false, avoid: [] },
    }),
  );
  assert.equal(JSON.parse(stop.body).kind, "stop");
  const malformed = await handle({ ...post("coach"), body: "{" });
  assert.equal(malformed.statusCode, 400);
});

test("public counters rotate, expire and never contain the raw viewer address", async () => {
  const { counters } = await import("../hosting/access.mjs");
  const ip = "2001:db8::123";
  const request = counters(ip, 86401, "Usage").map((x) => x.Update);
  assert.deepEqual(
    request.map((x) => x.ExpressionAttributeValues[":limit"].N),
    ["30", "1200", "5000"],
  );
  assert.deepEqual(
    request.map((x) => x.ExpressionAttributeValues[":ttl"].N),
    ["86460", "172800", "172800"],
  );
  assert.ok(!JSON.stringify(request).includes(ip));
  const later = counters(ip, 86460, "Usage");
  assert.notDeepEqual(request[0].Key, later[0].Update.Key);
  assert.deepEqual(request[1].Key, later[1].Update.Key);
  assert.deepEqual(request[2].Key, later[2].Update.Key);
  const other = counters("192.0.2.1", 86401, "Usage");
  assert.notDeepEqual(request[0].Key, other[0].Update.Key);
  assert.deepEqual(request[2].Key, other[2].Update.Key);
  assert.notDeepEqual(
    request[1].Key,
    counters(ip, 172801, "Usage")[1].Update.Key,
  );
  assert.throws(() => counters("invalid", 1, "Usage"), { statusCode: 403 });
});

test("the hosted API respects Beyond Matter's spending pause and rejects unknown states", async () => {
  const { gateOpen } = await import("../hosting/access.mjs");
  assert.ok(!gateOpen(undefined, 100));
  assert.ok(!gateOpen("unknown", 100));
  assert.ok(!gateOpen("Imagine API paused until UTC epoch second 101", 100));
  assert.ok(gateOpen("Imagine API paused until UTC epoch second 100", 100));
});

test("stock coach prompts reuse exact Bulbul audio, never a different language or measurement", async () => {
  const { prompts } = await import("../src/voicePrompts.ts");
  const { trainerCopy } = await import("../src/trainerCopy.ts");
  const { startWorkout } = await import("../src/workout.ts");
  let calls = 0;
  const handle = createHandler(async () => ({
    textToSpeech: {
      async convert() {
        calls++;
        return { audios: [Buffer.from("fresh").toString("base64")] };
      },
    },
  }));
  for (const lang of ["en-IN", "te-IN"]) {
    const p = prompts(lang);
    for (const text of [
      p.begin,
      p.handStart(5),
      p.handContinue(2, 3),
      p.handAgain(5),
      p.manual,
      p.question("ready", startWorkout(initial)),
      ...Object.values(trainerCopy(lang).fix),
      ...Object.values(trainerCopy(lang).better),
    ]) {
      const r = await handle(post("speak", { lang, text }));
      assert.equal(r.statusCode, 200);
      assert.equal(
        Buffer.from(r.body, "base64").toString("ascii", 0, 4),
        "RIFF",
      );
    }
  }
  assert.equal(calls, 0);
  for (const [lang, text] of [
    ["te-IN", prompts("en-IN").begin],
    ["en-IN", prompts("en-IN").handStart(2)],
    ["en-IN", "Last squeeze, about 1.2 seconds."],
  ]) {
    const r = await handle(post("speak", { lang, text }));
    assert.equal(Buffer.from(r.body, "base64").toString(), "fresh");
  }
  assert.equal(calls, 3);
});

test("short replies close earlier while longer replies allow a mid-sentence pause", async () => {
  const { trailingSilenceMs, replyWindowMs } =
    await import("../src/voiceWindow.ts");
  assert.equal(trailingSilenceMs(400), 480);
  assert.equal(trailingSilenceMs(900), 680);
  assert.equal(trailingSilenceMs(4700), 680);
  assert.equal(replyWindowMs, 8000);
});

test("the opening uses only the catalogue cue, never a client script or a fabricated count", async () => {
  let calls = 0;
  const handle = createHandler(async () => ({
    chat: {
      async completions({ model, messages }) {
        assert.equal(model, "sarvam-105b-conversations");
        const input = JSON.parse(messages[1].content);
        assert.equal(input.language, "en-IN");
        assert.equal(input.exercise, "Bodyweight squats");
        assert.ok(input.cue.includes("hips"));
        assert.ok(!JSON.stringify(messages).includes("client script"));
        calls++;
        return {
          choices: [
            {
              message: {
                content:
                  calls === 1
                    ? "Keep your feet planted as you sit back."
                    : "You did 8 reps.",
              },
            },
          ],
        };
      },
    },
  }));
  const req = post("coach", {
    kind: "opening",
    lang: "en-IN",
    currentId: 0,
    text: "client script",
  });
  assert.match(JSON.parse((await handle(req)).body).line, /planted/);
  assert.equal((await handle(req)).statusCode, 502);
  assert.equal(
    (
      await handle(
        post("coach", { kind: "opening", lang: "en-IN", currentId: -1 }),
      )
    ).statusCode,
    400,
  );
  assert.equal(calls, 2);
});

test("every practice welcome uses prepared Bulbul audio", async () => {
  const { handWelcome } = await import("../src/handWelcome.ts");
  const { languages } = await import("../src/domain.ts");
  const handle = createHandler(async () => ({}));
  assert.deepEqual(
    Object.keys(handWelcome).sort(),
    Object.keys(languages).sort(),
  );
  for (const [lang, text] of Object.entries(handWelcome)) {
    const response = await handle(post("speak", { lang, text }));
    assert.equal(response.statusCode, 200);
    assert.equal(
      Buffer.from(response.body, "base64").toString("ascii", 0, 4),
      "RIFF",
    );
  }
});

test("live answers bundle speech, preserve text on failure and never synthesize control actions", async () => {
  let kind = "answer",
    calls = 0;
  const audio = Buffer.from("RIFFtest").toString("base64");
  const handle = createHandler(async () => ({
    chat: {
      async completions() {
        return {
          choices: [
            {
              message: {
                content: JSON.stringify({ kind, reply: "Simple answer." }),
              },
            },
          ],
        };
      },
    },
    textToSpeech: {
      async convert({ text, speaker, model }) {
        assert.equal(speaker, "shubh_enhi_ads");
        assert.equal(model, "bulbul:v4-flash");
        calls++;
        assert.equal(text, "Simple answer.");
        if (calls === 2) throw Error("offline");
        return { audios: [audio] };
      },
    },
  }));
  const ask = async () =>
    JSON.parse(
      (
        await handle(
          post("adjust", {
            handsFree: true,
            spoken: true,
            dialogue: [],
            currentId: 0,
            lang: "en-IN",
            text: "Why is the sky blue?",
            prior: { seconds: 300, quiet: false, standing: false, avoid: [] },
          }),
        )
      ).body,
    );
  assert.equal((await ask()).audio, audio);
  const fallback = await ask();
  assert.equal(fallback.reply, "Simple answer.");
  assert.equal(fallback.audio, undefined);
  kind = "stop";
  assert.equal((await ask()).kind, "stop");
  assert.equal(calls, 2);
});

test("voice choices keep prepared previews distinct and route custom speech safely", async () => {
  const { handWelcome } = await import("../src/handWelcome.ts");
  const { voices } = await import("../src/coachVoices.ts");
  const speakers = [];
  const handle = createHandler(async () => ({
    textToSpeech: {
      async convert({ speaker }) {
        speakers.push(speaker);
        return { audios: ["UklGRg=="] };
      },
    },
    chat: {
      async completions() {
        return {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  kind: "answer",
                  reply: "Simple answer.",
                }),
              },
            },
          ],
        };
      },
    },
  }));
  for (const [lang, text] of Object.entries(handWelcome)) {
    const samples = new Set();
    for (const voice of Object.keys(voices)) {
      const r = await handle(post("speak", { lang, text, voice }));
      assert.equal(r.statusCode, 200);
      samples.add(r.body);
    }
    assert.equal(samples.size, 2);
  }
  assert.deepEqual(speakers, []);
  for (const voice of [
    "__proto__",
    "toString",
    "Dev",
    "Roopa",
    null,
    ["Ishita"],
  ]) {
    assert.equal(
      (await handle(post("speak", { voice, lang: "en-IN", text: "Test" })))
        .statusCode,
      400,
    );
  }
  for (const voice of Object.keys(voices)) {
    const data = { voice, lang: "en-IN", text: "Why is the sky blue?" };
    assert.equal((await handle(post("speak", data))).statusCode, 200);
    await handle(
      post("adjust", {
        ...data,
        handsFree: true,
        spoken: true,
        dialogue: [],
        currentId: 0,
        prior: { seconds: 300, quiet: false, standing: false, avoid: [] },
      }),
    );
  }
  assert.deepEqual(
    speakers,
    Object.values(voices).flatMap((v) => [v, v]),
  );
});

test("camera intent requires a live camera request and only accepts an exact action", async () => {
  let turn = { kind: "camera", zoom: "out" };
  const handle = createHandler(async () => ({
    chat: {
      async completions() {
        return { choices: [{ message: { content: JSON.stringify(turn) } }] };
      },
    },
  }));
  const ask = async (text, camera = true) =>
    JSON.parse(
      (
        await handle(
          post("adjust", {
            text,
            camera,
            handsFree: true,
            dialogue: [],
            currentId: 0,
            lang: "en-IN",
            prior: { seconds: 300, quiet: false, standing: false, avoid: [] },
          }),
        )
      ).body,
    );
  const request = "Give me some extra room in the frame please";
  assert.equal((await ask(request)).zoom, "out");
  assert.equal((await ask(request, false)).kind, "clarify");
  assert.equal((await ask("Can I move closer to the camera?")).kind, "clarify");
  assert.equal((await ask("Do not change the camera")).kind, "clarify");
  assert.equal((await ask("Stop")).kind, "stop");
  turn = { kind: "camera", zoom: "out", seconds: 100 };
  assert.equal((await ask(request)).kind, "clarify");
  turn = { kind: "camera", zoom: "move" };
  assert.equal((await ask(request)).kind, "clarify");
});
