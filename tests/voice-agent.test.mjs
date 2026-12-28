import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import { voiceAgentConfigured, addVoiceAgent } from "../voice-agent.mjs";
import { voiceTurn } from "../src/VoiceAgentStream.ts";
import { startWorkout } from "../src/workout.ts";
import { initial } from "../src/domain.ts";

const settings = {
  SARVAM_VOICE_ORG_ID: "org",
  SARVAM_VOICE_WORKSPACE_ID: "wk",
  SARVAM_VOICE_APP_ID: "coach",
  SARVAM_VOICE_VERSION: "2",
};
const turn = {
  reason: "manual",
  lang: "en-IN",
  repAnswer: "I did not see enough of your last rep.",
};
const work = { ...startWorkout(initial), count: 3, rest: 10 };

test("only a fully specified Voice Agents workspace can offer a live conversation", () => {
  assert.equal(voiceAgentConfigured({}), false);
  assert.equal(voiceAgentConfigured(settings), false);
  assert.equal(
    voiceAgentConfigured(settings, async () => {}),
    true,
  );
  for (const [key, value] of [
    ["SARVAM_VOICE_VERSION", "12.3"],
    ["SARVAM_VOICE_ORG_ID", "../x"],
    ["SARVAM_VOICE_APP_ID", ""],
    ["SARVAM_VOICE_WORKSPACE_ID", "a/b"],
  ]) {
    assert.equal(
      voiceAgentConfigured({ ...settings, [key]: value }, async () => {}),
      false,
    );
  }
});

test("Voice Agent signs a fresh anonymous ticket server-side, rejects untrusted hosts and never forwards the workspace key", async (t) => {
  const prior = Object.fromEntries(
    Object.keys(settings).map((k) => [k, process.env[k]]),
  );
  Object.assign(process.env, settings);
  t.after(() => {
    for (const [k, v] of Object.entries(prior))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  });
  const key = randomUUID();
  const app = express();
  app.use(express.json());
  addVoiceAgent(app, null, { voiceAgentKey: async () => key });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.on("listening", resolve));
  t.after(() => server.close());
  const request = globalThis.fetch;
  const post = async (body) =>
    request(`http://127.0.0.1:${server.address().port}/api/voice-agent`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  let calls = 0,
    auth = false,
    target,
    redirect;
  let reply = {
    url: "wss://apps.sarvam.ai/api/app-runtime/orgs/org/workspaces/wk/apps/coach/socket?ticket=ephemeral%2Flive",
    reference_id: "ref",
  };
  t.mock.method(globalThis, "fetch", async (url, opt) => {
    calls++;
    auth = opt.headers["X-API-Key"] === key;
    target = String(url);
    redirect = opt.redirect;
    return Response.json(reply);
  });
  assert.deepEqual(await (await post({ action: "status" })).json(), {
    ready: true,
  });
  assert.equal(
    (await post({ action: "connect", url: "https://example.org" })).status,
    400,
  );
  assert.equal((await post({ action: "start" })).status, 400);
  assert.equal(calls, 0);
  const r = await post({ action: "connect" });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");
  const body = await r.json();
  assert.deepEqual(Object.keys(body), ["url"]);
  assert(!body.url.includes(key));
  assert(body.url.startsWith(reply.url + "&"));
  assert(auth);
  assert.equal(
    target,
    "https://apps.sarvam.ai/api/app-runtime/orgs/org/workspaces/wk/apps/coach/url?interaction_type=call&version=2",
  );
  assert.equal(redirect, "error");
  const params = new URL(body.url).searchParams;
  assert.equal(params.get("interaction_type"), "call");
  assert.equal(params.get("input_sample_rate"), "16000");
  assert.equal(params.get("output_sample_rate"), "16000");
  assert.equal(params.get("user_identifier_type"), "custom");
  const another = await (await post({ action: "connect" })).json();
  assert.notEqual(
    params.get("user_identifier"),
    new URL(another.url).searchParams.get("user_identifier"),
  );
  reply = {
    url:
      "wss://apps.sarvam.ai/api/app-runtime/orgs/org/workspaces/wk/apps/coach/token/" +
      randomUUID(),
    reference_id: "r",
  };
  const pathOnly = await (await post({ action: "connect" })).json();
  assert(pathOnly.url.startsWith(reply.url + "?"));
  for (const url of [
    null,
    "wss://apps.sarvam.ai/unsigned",
    "ws://apps.sarvam.ai/?x=y",
    "wss://apps.sarvam.ai.example.org/?ticket=t",
    "wss://id@apps.sarvam.ai/?x=y",
    "wss://apps.sarvam.ai/?user_identifier=user",
    "wss://apps.sarvam.ai/?ticket=" + key,
  ]) {
    reply = { url, reference_id: "ref" };
    const failed = await post({ action: "connect" });
    assert.equal(failed.status, 503);
    assert(!(await failed.text()).includes(key));
  }
});

test("voice conversation hands measured questions and adjustments to the local coach, never treating yes as permission to resume", () => {
  for (const text of [
    "Show me my last rep.",
    "ఆ రెప్ చూపించు",
    "Why did you say that?",
    "ఈసారి better గా ఉందా?",
    "Did I fix it?",
    "इस बार better था?",
    "How was that rep?",
    "How many left?",
    "I have just 90 seconds",
    "Give me a break",
    "నాకు ఒక నిమిషం ఉంది",
    "No jumping, please.",
  ])
    assert.equal(voiceTurn(text, turn, work), "handoff", text);
  for (const text of [
    "Okay",
    "Yes",
    "Don't resume",
    "Resume?",
    "I could use some encouragement.",
    "Can you encourage me?",
  ])
    assert.equal(voiceTurn(text, turn, work), undefined, text);
  assert.equal(
    voiceTurn("How was that rep?", { ...turn, repAnswer: undefined }, work),
    undefined,
  );
  assert.equal(
    voiceTurn("How many reps left?", { ...turn, repAnswer: undefined }, work),
    "handoff",
  );
  assert.equal(
    voiceTurn("Resume", turn, { ...work, deadline: Date.now() - 1 }),
    undefined,
  );
  assert.deepEqual(voiceTurn("Resume", turn, work), {
    kind: "continue",
    next: { ...work, rest: 0 },
  });
  assert.equal(voiceTurn("Pause", turn, work).kind, "pause");
  assert.equal(voiceTurn("Stop listening", turn, work).mute, true);
  for (const text of [
    "Stop",
    "Stop the workout",
    "Yes, I feel dizzy",
    "ఆపండి",
    "रुकें",
  ])
    assert.deepEqual(voiceTurn(text, turn, work), { kind: "stop" });
  assert.equal(work.count, 3);
  assert.equal(work.rest, 10);
});
