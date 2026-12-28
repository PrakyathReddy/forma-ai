import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { addDocument } from "../document.mjs";
import { moves } from "../src/domain.ts";
import {
  checkDraft,
  draftExercise,
  sharedRounds,
} from "../src/documentRows.ts";

const row = {
  exercise: "Barbell Squat",
  sets: "2",
  reps: "10",
  load: "20 kg",
  rest: "45 s",
  uncertain: [],
};
const candidate = (patch = {}) => draftExercise({ ...row, ...patch }, []);
test("document plan matches complete names and current profile IDs", () => {
  const squat = candidate(),
    push = candidate({ exercise: "Push ups", reps: "8", load: "" });
  assert.equal(sharedRounds([push, squat]), "2");
  assert.deepEqual(checkDraft([push, squat], "2", "Strength").plan, {
    title: "Strength",
    rounds: 2,
    items: [
      { id: 1, reps: 8 },
      {
        id: moves.findIndex((m) => m.slug === "barbell-squat"),
        reps: 10,
        kg: 20,
      },
    ],
  });
  assert.equal(candidate({ exercise: "squat" }).id, "");
  const unavailable = draftExercise(
    { ...row, exercise: "Barbell bench press" },
    [{ name: "Barbell Bench Press", id: "barbell-bench-press" }],
  );
  assert.equal(unavailable.guideOnly, true);
  assert.equal(unavailable.id, "");
  assert.ok(!checkDraft([push, unavailable], "2", "Strength").plan);
  unavailable.include = false;
  assert.equal(
    checkDraft([push, unavailable], "2", "Strength").plan.items.length,
    1,
  );
});
test("low confidence, ranges, per-side and units require explicit review", () => {
  const unclear = candidate({
    uncertain: ["exercise", "sets", "load", "reps"],
  });
  assert.deepEqual(
    [unclear.id, unclear.reps, unclear.kg, sharedRounds([unclear])],
    ["", "", "", ""],
  );
  for (const reps of ["8–10", "10 each", "20 sec", "200", "0", "1e1", "AMRAP"])
    assert.equal(candidate({ reps }).reps, "");
  for (const load of [
    "35 lbs",
    "15 each",
    "15 kg per side",
    "10",
    "0.001 kg",
    "1100 kg",
  ])
    assert.equal(candidate({ load }).kg, "");
  assert.equal(candidate({ load: "12.5 KG" }).kg, "12.5");
  assert.equal(candidate({ exercise: "Push-up" }).kg, "");
  assert.equal(sharedRounds([candidate(), candidate({ sets: "4" })]), "");
  assert.equal(sharedRounds([candidate({ sets: "5" })]), "");
  assert.equal(
    checkDraft([candidate(), candidate()], "1", "Combined").plan,
    undefined,
  );
  for (const changes of [
    { id: String(moves.length) },
    { kg: "12.345" },
    { kg: "-2" },
    { id: "0", kg: "20" },
    { reps: "-8" },
    { reps: "31" },
  ])
    assert.equal(
      checkDraft([{ ...candidate(), ...changes }], "2", "Plan").plan,
      undefined,
    );
});

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aS0AAAAASUVORK5CYII=",
  "base64",
);
async function local(t, docAi, key = randomBytes(32)) {
  const app = express();
  app.use(express.json({ limit: "12kb" }));
  addDocument(app, { docAi }, {}, key);
  app.use((err, req, res, next) => res.sendStatus(err.status || 500));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/api/document";
  return {
    upload: (file = png, type = "image/png; lang=te-IN") =>
      fetch(url, {
        method: "POST",
        body: file,
        headers: { "Content-Type": type },
      }),
    status: (ticket, extra = {}) =>
      fetch(url + "/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket, ...extra }),
      }),
  };
}
test("only explicit supported files reach the extractor", async (t) => {
  let calls = 0;
  const api = await local(t, {
    async extract() {
      calls++;
    },
  });
  assert.equal((await api.upload(Buffer.from("wrong"))).status, 400);
  assert.equal((await api.upload(png, "audio/mp4")).status, 400);
  assert.equal((await api.upload(png, "image/png; lang=other")).status, 400);
  assert.equal(
    (await api.upload(Buffer.alloc(3 * 1024 * 1024 + 1))).status,
    413,
  );
  for (const file of [
    "%PDF-1.4 /Type /Page /Count 1 /Encrypt 3 0 R %%EOF",
    "%PDF-1.4 /Type /Page /Type /Page /Count 2 %%EOF",
  ])
    assert.equal((await api.upload(file, "application/pdf")).status, 400);
  assert.equal(calls, 0);
});
test("only server-issued receipts can poll a job across app instances", async (t) => {
  const key = randomBytes(32);
  const id = "synthetic_workout_01";
  let calls = 0,
    state = "running";
  const docAi = {
    async extract(req) {
      assert.equal(req.file[0].name, "workout.png");
      assert.equal(req.language, "te-IN");
      assert.equal(JSON.parse(req.schema).properties.exercises.type, "array");
      return { job_id: id, status: "pending" };
    },
    async getStatus(job) {
      calls++;
      assert.equal(job, id);
      return { job_id: id, pipeline: "extract", status: state };
    },
    async getResults(job) {
      assert.equal(job, id);
      return {
        job_id: id,
        status: "completed",
        result: { exercises: [{ ...row, private: "omit" }] },
        annotations: {
          exercises: [
            {
              exercise: { confidence: 0.96 },
              sets: { confidence: 0.94 },
              reps: { confidence: 0.3 },
              load: { confidence: 0.91 },
            },
          ],
        },
        source_map: { private: "omit" },
      };
    },
  };
  const api = await local(t, docAi, key);
  const submitted = await api.upload();
  assert.equal(submitted.status, 202);
  const { ticket } = await submitted.json();
  assert.ok(ticket && !ticket.includes(id));
  const worker = await local(t, docAi, key);
  assert.equal((await worker.status(id)).status, 400);
  assert.equal((await worker.status(ticket, { job_id: id })).status, 400);
  assert.equal((await (await local(t, docAi)).status(ticket)).status, 400);
  assert.equal(calls, 0);
  assert.equal((await worker.status(ticket)).status, 202);
  state = "partially_completed";
  assert.equal((await worker.status(ticket)).status, 422);
  state = "completed";
  const out = await worker.status(ticket);
  assert.equal(out.status, 200);
  assert.deepEqual(await out.json(), {
    rows: [{ ...row, uncertain: ["reps", "rest"] }],
  });
});

test("Function URL preserves Document AI file bytes and protects job receipt", async () => {
  const { createHandler } = await import("../hosting/handler.mjs");
  const job_id = "synthetic_pdf_002";
  const apiSubscriptionKey = randomBytes(32);
  let received;
  const handle = createHandler(async () => ({
    apiSubscriptionKey,
    client: {
      docAi: {
        async extract(req) {
          received = Buffer.from(await req.file[0].arrayBuffer());
          return { job_id, status: "pending" };
        },
        async getStatus(job) {
          assert.equal(job, job_id);
          return { job_id, status: "running" };
        },
      },
    },
  }));
  const headers = { origin: "https://forma.beyondmatter.ai", "x-forma": "1" };
  const request = {
    version: "2.0",
    rawPath: "/api/document",
    requestContext: { http: { method: "POST", sourceIp: "192.0.2.1" } },
    headers: { ...headers, "content-type": "image/png; lang=en-IN" },
    body: png.toString("base64"),
    isBase64Encoded: true,
  };
  const start = await handle(request);
  assert.equal(start.statusCode, 202);
  assert.deepEqual(received, png);
  assert.doesNotMatch(start.body, /synthetic_pdf_002/);
  assert.equal(start.headers["cache-control"], "no-store");
  const poll = await handle({
    ...request,
    rawPath: "/api/document/status",
    headers: { ...headers, "content-type": "application/json" },
    body: start.body,
    isBase64Encoded: false,
  });
  assert.equal(poll.statusCode, 202);
  assert.equal(JSON.parse(poll.body).pending, true);
  assert.equal(
    (
      await handle({
        ...request,
        body: Buffer.alloc(3 * 1024 * 1024 + 1).toString("base64"),
      })
    ).statusCode,
    413,
  );
});
