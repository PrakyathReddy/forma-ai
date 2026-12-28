import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { generateKeyPair, SignJWT } from "jose";
import { createAuth, localSessions } from "../auth.mjs";

// Only the test process holds these keys. No Google SDK, account or network
// service is involved in signing or verifying these test identities.
const { privateKey, publicKey } = await generateKeyPair("RS256");
const clientId = "123-localtest.apps.googleusercontent.com";
const now = () => Math.floor(Date.now() / 1000);
function sign(nonce, claims = {}, key = privateKey) {
  return new SignJWT({
    iss: "https://accounts.google.com",
    aud: clientId,
    sub: "test-subject",
    email: "member@example.invalid",
    email_verified: true,
    name: "Test Member",
    iat: now(),
    exp: now() + 3600,
    nonce,
    ...claims,
  })
    .setProtectedHeader({ alg: "RS256" })
    .sign(key);
}

async function fixture(t, options = {}) {
  const app = express();
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port;
  const origin = options.secure ? "https://app.example.invalid" : url;
  app.use(
    "/api/auth",
    createAuth({
      secure: false,
      origin,
      store: localSessions(),
      clientId,
      keys: publicKey,
      ...options,
    }),
  );

  async function post(path, cookie = "", body = {}, headers = {}) {
    const response = await fetch(url + "/api/auth/" + path, {
      method: "POST",
      headers: {
        origin,
        "X-Forma": "1",
        "Content-Type": "application/json",
        cookie,
        ...headers,
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
    assert.equal(response.headers.get("cache-control"), "no-store");
    const cookies = response.headers.getSetCookie();
    const result = await response.text();
    return {
      status: response.status,
      data: response.ok ? JSON.parse(result) : null,
      cookies,
      cookie: cookies.find((c) => !c.includes("Max-Age=0"))?.split(";")[0],
    };
  }
  async function challenge(cookie) {
    const result = await post("challenge", cookie);
    assert.equal(result.status, 200);
    assert.equal(result.data.clientId, clientId);
    assert.match(result.data.nonce, /^[\w-]{43}$/);
    return { ...result, credential: await sign(result.data.nonce) };
  }
  return { post, challenge };
}

test("sign-in creates an opaque session, rotates it, and revokes it on logout", async (t) => {
  const { post, challenge } = await fixture(t);
  const first = await challenge();
  assert.match(first.cookies[0], /^forma-local-challenge=[\w-]{43}; /);
  const login = await post("google", first.cookie, {
    credential: first.credential,
  });
  assert.equal(login.status, 200);
  assert.match(login.cookie, /^forma-local-session=[\w-]{43}$/);
  for (const cookie of [...first.cookies, ...login.cookies]) {
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    assert.match(cookie, /Path=\/api\/auth(?:;|$)/);
    assert.doesNotMatch(cookie, /Domain=/i);
  }
  assert.ok(
    login.cookies.some((c) =>
      c.startsWith("forma-local-challenge=; Max-Age=0"),
    ),
  );
  const { user, expires } = login.data;
  assert.ok(expires > now());
  assert.match(user.id, /^[\w-]{43}$/);
  assert.deepEqual(user, {
    id: user.id,
    email: "member@example.invalid",
    name: "Test Member",
  });
  const session = async (cookie) => (await post("session", cookie)).data;
  assert.deepEqual(await session(login.cookie), { user, expires });
  assert.deepEqual(await session(login.cookie + "; " + login.cookie), {
    user: null,
  });

  const second = await challenge(login.cookie);
  const credential = await sign(second.data.nonce, {
    email: "renamed@example.invalid",
  });
  const next = await post("google", second.cookie + "; " + login.cookie, {
    credential,
  });
  assert.equal(next.data.user.id, user.id);
  assert.notEqual(next.cookie, login.cookie);
  assert.deepEqual(await session(login.cookie), { user: null });
  assert.deepEqual(await session(next.cookie), next.data);

  const pending = await challenge();
  const logout = await post("logout", next.cookie + "; " + pending.cookie);
  assert.deepEqual(logout.data, { user: null });
  assert.equal(logout.cookies.length, 2);
  for (const cookie of logout.cookies) assert.match(cookie, /Max-Age=0/);
  assert.deepEqual(await session(next.cookie), { user: null });
  assert.equal(
    (await post("google", pending.cookie, { credential: pending.credential }))
      .status,
    401,
  );
});

test("the hosted cookies are Secure and host-only, including on logout", async (t) => {
  const { post, challenge } = await fixture(t, { secure: true });
  const start = await challenge();
  const login = await post("google", start.cookie, {
    credential: start.credential,
  });
  assert.equal(login.status, 200);
  const logout = await post("logout", login.cookie);
  for (const cookie of [
    ...start.cookies,
    ...login.cookies,
    ...logout.cookies,
  ]) {
    assert.match(cookie, /^__Host-forma-(challenge|session)=/);
    assert.match(cookie, /; Secure(?:;|$)/);
    assert.match(cookie, /; Path=\/(?:;|$)/);
    assert.match(cookie, /; HttpOnly/);
    assert.match(cookie, /; SameSite=Strict/);
    assert.doesNotMatch(cookie, /Domain=/i);
  }
});

test("a challenge is bound to its browser and consumed once across simultaneous submissions", async (t) => {
  const { post, challenge } = await fixture(t);
  const { cookie, credential } = await challenge();
  const submit = (proof) => post("google", proof, { credential });
  assert.equal((await submit("")).status, 401);
  assert.equal((await submit(cookie + "; " + cookie)).status, 401);
  const other = await challenge();
  assert.equal((await submit(other.cookie)).status, 401);
  assert.equal(
    (await post("google", other.cookie, { credential: other.credential }))
      .status,
    401,
  );
  const attempts = await Promise.all([submit(cookie), submit(cookie)]);
  assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 401]);
  assert.equal((await submit(cookie)).status, 401);
});

test("expiry is enforced server-side even when old cookies are presented", async (t) => {
  const { post, challenge } = await fixture(t);
  const pending = await challenge();
  const start = await challenge();
  const login = await post("google", start.cookie, {
    credential: start.credential,
  });
  const clock = Date.now();
  const time = t.mock.method(Date, "now", () => clock + 601_000);
  assert.equal(
    (await post("google", pending.cookie, { credential: pending.credential }))
      .status,
    401,
  );
  assert.deepEqual((await post("session", login.cookie)).data, login.data);
  time.mock.mockImplementation(() => login.data.expires * 1000);
  assert.deepEqual((await post("session", login.cookie)).data, { user: null });
});

test("only a fresh Google token for this client, nonce and verified identity is accepted", async (t) => {
  const { post, challenge } = await fixture(t);
  const other = await generateKeyPair("RS256");
  for (const [claims, key] of [
    [{ iss: "https://example.invalid" }],
    [{ aud: "another-client" }],
    [{ aud: [clientId, "another-client"] }],
    [{ azp: "another-client" }],
    [{ nonce: "wrong" }],
    [{ exp: now() - 60 }],
    [{ iat: now() - 700 }],
    [{ iat: now() + 60 }],
    [{ sub: "" }],
    [{ email_verified: false }],
    [{ email_verified: "true" }],
    [{}, other.privateKey],
  ]) {
    const { data, cookie } = await challenge();
    const credential = await sign(data.nonce, claims, key);
    const result = await post("google", cookie, { credential });
    assert.equal(result.status, 401, Object.keys(claims)[0] || "signature");
    assert.equal(result.cookie, undefined);
  }
});

test("auth requires same-origin JSON requests and a configured client", async (t) => {
  const { post } = await fixture(t);
  for (const [headers, status] of [
    [{ origin: "" }, 403],
    [{ origin: "https://example.invalid" }, 403],
    [{ "sec-fetch-site": "same-site" }, 403],
    [{ "X-Forma": "" }, 403],
    [{ "Content-Type": "text/plain" }, 415],
    [{ "Content-Encoding": "gzip" }, 415],
  ]) {
    assert.equal((await post("challenge", "", {}, headers)).status, status);
  }
  assert.equal((await post("session?query")).status, 403);
  assert.equal((await post("google", "", "{")).status, 400);
  assert.equal(
    (await post("google", "", { credential: "x".repeat(13000) })).status,
    413,
  );
  const disabled = await fixture(t, { clientId: undefined });
  assert.equal((await disabled.post("challenge")).status, 503);
});
