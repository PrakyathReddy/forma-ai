import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import test from "node:test";
import { localSessions } from "../auth.mjs";
import { createHandler } from "../hosting/handler.mjs";
import { initial } from "../src/domain.ts";

test("Lambda v2 maps the session cookie to an account and syncs large UTF-8 snapshots across workers", async () => {
  const origin = "https://forma.beyondmatter.ai",
    account = "member";
  const store = localSessions();
  const token = randomBytes(32).toString("base64url");
  const key =
    "session/" + createHash("sha256").update(token).digest("base64url");
  store.put(key, {
    user: { id: account },
    expires: Math.floor(Date.now() / 1000) + 120,
    origin,
  });

  let saved = { revision: 0, reset: 0, data: null };
  const workouts = {
    get(id) {
      assert.equal(id, account);
      return saved;
    },
    put(id, expected, data) {
      assert.equal(id, account);
      if (expected !== saved.revision) return null;
      return (saved = { revision: expected + 1, reset: 0, data });
    },
  };
  async function post(
    fields,
    status,
    cookies = ["__Host-forma-session=" + token],
  ) {
    const handler = createHandler(null, () => ({
      clientId: "123-sync-test.apps.googleusercontent.com",
      store,
      workouts,
    }));
    const json = JSON.stringify({ account, ...fields });
    const result = await handler({
      version: "2.0",
      rawPath: "/api/auth/sync",
      requestContext: { http: { method: "POST" } },
      headers: { origin, "x-forma": "1", "content-type": "application/json" },
      cookies,
      isBase64Encoded: true,
      body: Buffer.from(json).toString("base64"),
    });
    assert.equal(result.statusCode, status);
    assert.equal(result.headers["cache-control"], "no-store");
    if (status === 200) return JSON.parse(result.body);
  }

  const data = {
    plan: initial,
    memory: null,
    restDay: null,
    inProgress: null,
    activity: Array.from({ length: 160 }, (_, i) => ({
      sessionId: "set-" + i,
      date: 1000 - i,
      title: "తెలుగు",
      seconds: 30,
      sets: 1,
      reps: 3,
      complete: true,
    })),
  };
  assert.ok(Buffer.byteLength(JSON.stringify(data)) > 12 * 1024);
  await post({}, 401, []);
  await post({ account: "different-member", revision: 0, data }, 403);
  assert.deepEqual(await post({ revision: 0, data }, 200), {
    revision: 1,
    reset: 0,
  });
  await post({ revision: 0, data: null }, 409);
  assert.deepEqual(await post({}, 200), { revision: 1, reset: 0, data });
  store.take(key);
  await post({}, 401);
});
