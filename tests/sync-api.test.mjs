import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { generateKeyPair, SignJWT } from "jose";
import { createAuth, localSessions } from "../auth.mjs";
import { localWorkoutStore } from "../sync-store.mjs";
import { initial } from "../src/domain.ts";
import { logWorkout, record, startWorkout } from "../src/workout.ts";

const clientId = "123-sync-test.apps.googleusercontent.com";
const { privateKey, publicKey } = await generateKeyPair("RS256");
const absent = { revision: 0, reset: 0, data: null };
const snapshot = {
  plan: initial,
  memory: null,
  restDay: 20600,
  activity: [logWorkout(record(startWorkout(initial), "all"), 123456)],
  inProgress: record(startWorkout(initial), "camera"),
};

async function fixture(t) {
  const app = express();
  const workouts = localWorkoutStore(":memory:");
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    workouts.close();
  });
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  app.use(
    "/api/auth",
    createAuth({
      clientId,
      origin,
      secure: false,
      keys: publicKey,
      store: localSessions(),
      workouts,
    }),
  );

  async function post(path, cookie = "", body = {}, expected = 200) {
    const response = await fetch(origin + "/api/auth/" + path, {
      method: "POST",
      headers: {
        origin,
        cookie,
        "X-Forma": "1",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, expected);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const text = await response.text();
    if (!response.ok) {
      assert.ok(!text.includes(snapshot.inProgress.id));
      return;
    }
    const nextCookie = response.headers
      .getSetCookie()
      .find((c) => !c.includes("Max-Age=0"));
    return { body: JSON.parse(text), cookie: nextCookie?.split(";")[0] };
  }

  async function login(subject) {
    const challenge = await post("challenge");
    // Different subjects deliberately share a test email. Only the verified
    // subject defines the profile, including after a browser switches users.
    const credential = await new SignJWT({
      nonce: challenge.body.nonce,
      email: "member@example.invalid",
      email_verified: true,
    })
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer("https://accounts.google.com")
      .setAudience(clientId)
      .setSubject(subject)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);
    const { cookie, body } = await post("google", challenge.cookie, {
      credential,
    });
    const account = body.user.id;
    return {
      account,
      sync: async (fields = {}, expected = 200) =>
        (await post("sync", cookie, { account, ...fields }, expected))?.body,
      logout: () => post("logout", cookie),
    };
  }
  return { login, post };
}

test("workout access follows the active session and rejects stale account writes", async (t) => {
  const { login, post } = await fixture(t);
  const a = await login("member-a");
  const b = await login("member-b");
  const otherDevice = await login("member-a");
  assert.notEqual(a.account, b.account);
  const pending = { account: a.account, revision: 0, data: snapshot };
  await post("sync", "", pending, 401);
  await b.sync(pending, 403);
  assert.deepEqual(await b.sync(), absent);
  assert.deepEqual(await a.sync(), absent);
  await a.sync(pending);
  await b.sync({ account: a.account }, 403);
  assert.deepEqual(await b.sync(), absent);
  await a.logout();
  await a.sync({}, 401);
  await a.sync({ revision: 1, data: null }, 401);
  assert.deepEqual(await otherDevice.sync(), {
    revision: 1,
    reset: 0,
    data: JSON.parse(JSON.stringify(snapshot)),
  });
});

test("two devices see the same revisions, conflicts and deletion barrier", async (t) => {
  const { login } = await fixture(t);
  const phone = await login("member-a"),
    laptop = await login("member-a");
  assert.equal(phone.account, laptop.account);
  assert.deepEqual(await phone.sync({ revision: 0, data: snapshot }), {
    revision: 1,
    reset: 0,
  });
  const current = await laptop.sync({ revision: 0 });
  assert.equal(current.data.inProgress.count, 1);
  assert.equal(
    current.data.activity[0].sessionId,
    snapshot.activity[0].sessionId,
  );
  assert.deepEqual(await laptop.sync({ revision: 1 }), {
    revision: 1,
    reset: 0,
  });
  const updated = {
    ...current.data,
    inProgress: record(current.data.inProgress, "manual"),
  };
  assert.deepEqual(await laptop.sync({ revision: 1, data: updated }), {
    revision: 2,
    reset: 0,
  });
  await phone.sync({ revision: 1, data: snapshot }, 409);
  assert.deepEqual(await phone.sync(), {
    revision: 2,
    reset: 0,
    data: updated,
  });
  assert.deepEqual(await phone.sync({ revision: 2, data: null }), {
    revision: 3,
    reset: 3,
  });
  await laptop.sync({ revision: 2, data: updated }, 409);
  assert.deepEqual(await laptop.sync(), { revision: 3, reset: 3, data: null });
  assert.deepEqual(await phone.sync({ revision: 3, data: snapshot }), {
    revision: 4,
    reset: 3,
  });
  assert.equal((await laptop.sync({ revision: 2 })).reset, 3);
});

test("invalid revisions and unsupported fields never enter workout storage", async (t) => {
  const { login } = await fixture(t);
  const device = await login("member");
  const write = { revision: 0, data: snapshot };
  for (const invalid of [
    { data: snapshot },
    { data: null },
    { revision: -1 },
    { revision: 1.5 },
    { revision: "0" },
    { ...write, owner: device.account },
    { ...write, data: { ...snapshot, audio: "not allowed" } },
    {
      ...write,
      data: { ...snapshot, inProgress: { ...snapshot.inProgress, frames: [] } },
    },
    {
      ...write,
      data: {
        ...snapshot,
        activity: [{ ...snapshot.activity[0], transcript: "not allowed" }],
      },
    },
    {
      ...write,
      data: {
        ...snapshot,
        activity: [snapshot.activity[0], snapshot.activity[0]],
      },
    },
  ])
    await device.sync(invalid, 400);
  assert.deepEqual(await device.sync(), absent);
});
