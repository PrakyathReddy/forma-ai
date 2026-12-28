import { createHash, randomBytes } from "node:crypto";
import express from "express";
import { validSyncData } from "./src/syncData.ts";
import { createRemoteJWKSet, jwtVerify } from "jose";

const googleKeys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
  { timeoutDuration: 5000 },
);
const challengeSeconds = 600;
const sessionSeconds = 8 * 3600;
const nowSeconds = () => Math.floor(Date.now() / 1000);
const random = () => randomBytes(32).toString("base64url");
const digest = (s) => createHash("sha256").update(s).digest("base64url");

// Loopback development only. Restarting the server signs everyone out.
export function localSessions() {
  const records = new Map();
  function get(key) {
    const record = records.get(key);
    if (record?.expires > nowSeconds()) return record;
    records.delete(key);
  }
  return {
    get,
    take(key) {
      const value = get(key);
      records.delete(key);
      return value;
    },
    put(key, value) {
      for (const k of records.keys()) get(k);
      if (records.size >= 2048) throw Error("Too many sessions");
      records.set(key, value);
    },
  };
}

// A cookie is an opaque lookup key. Never persist a Google credential or a
// bearer cookie in the store. Ambiguous or malformed cookies are ignored.
function lookup(req, name, kind) {
  const pairs = (req.get("cookie") || "")
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.startsWith(name + "="));
  if (pairs.length !== 1) return;
  const token = pairs[0].slice(name.length + 1);
  if (/^[\w-]{43}$/.test(token)) return kind + "/" + digest(token);
}

async function identity(credential, challenge, clientId, keys) {
  const { payload } = await jwtVerify(credential, keys, {
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    algorithms: ["RS256"],
    audience: clientId,
    requiredClaims: ["iat", "exp", "sub", "nonce"],
    maxTokenAge: "10m",
    clockTolerance: 5,
  });
  if (
    payload.aud !== clientId ||
    (payload.azp !== undefined && payload.azp !== clientId) ||
    payload.nonce !== challenge.nonce ||
    typeof payload.sub !== "string" ||
    !payload.sub ||
    payload.sub.length > 255 ||
    payload.email_verified !== true ||
    typeof payload.email !== "string" ||
    !payload.email ||
    payload.email.length > 320
  )
    return null;
  // Use the stable Google subject for partitioning, never the email or name.
  return {
    id: digest("forma/google/" + clientId + "/" + payload.sub),
    email: payload.email,
    name:
      typeof payload.name === "string" ? payload.name.trim().slice(0, 120) : "",
  };
}

export function createAuth({
  clientId,
  store,
  workouts,
  origin,
  secure = true,
  keys = googleKeys,
}) {
  const router = express.Router({ caseSensitive: true, strict: true });
  const prefix = secure ? "__Host-forma-" : "forma-local-";
  const sid = prefix + "session";
  const proof = prefix + "challenge";
  const flags =
    "HttpOnly; SameSite=Strict; " +
    (secure ? "Secure; Path=/" : "Path=/api/auth");
  const cookie = (name, value, seconds) =>
    name + "=" + value + "; Max-Age=" + seconds + "; " + flags;
  const clear = (name) => cookie(name, "", 0);
  const configured = /^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(
    clientId || "",
  );
  const unavailable = (res) =>
    res
      .status(503)
      .json({ error: "Sign-in is unavailable. Please try again." });
  const denied = (res) =>
    res.status(401).json({
      error: "Sign-in expired or could not be verified. Please try again.",
    });

  router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    const from = req.get("origin");
    if (
      req.method !== "POST" ||
      req.get("x-forma") !== "1" ||
      !from ||
      ![origin].flat().includes(from) ||
      (!secure && from !== "http://" + req.get("host")) ||
      req.url.includes("?") ||
      (req.get("sec-fetch-site") && req.get("sec-fetch-site") !== "same-origin")
    )
      return res.sendStatus(403);
    if (!req.is("application/json") || req.get("content-encoding"))
      return res.sendStatus(415);
    if (!configured) return unavailable(res);
    next();
  });
  async function signedIn(req) {
    const key = lookup(req, sid, "session");
    const session = key && (await store.get(key));
    if (
      session &&
      session.expires > nowSeconds() &&
      session.origin === req.get("origin")
    )
      return session;
  }

  // Reject unsigned requests before parsing the larger workout payload. The
  // expected account catches tabs still open after a switch on another tab.
  router.post(
    "/sync",
    async (req, res, next) => {
      const session = await signedIn(req);
      if (!session) return res.sendStatus(401);
      if (!workouts) return res.sendStatus(503);
      res.locals.owner = session.user.id;
      next();
    },
    express.json({ limit: 1024 * 1024 + 4096, inflate: false }),
    async (req, res) => {
      const owner = res.locals.owner;
      const { account, revision, data } = req.body ?? {};
      if (account !== owner) return res.sendStatus(403);
      if (
        Object.keys(req.body).some(
          (k) => !["account", "revision", "data"].includes(k),
        ) ||
        (revision !== undefined &&
          (!Number.isSafeInteger(revision) || revision < 0))
      )
        return res.sendStatus(400);
      if (data === undefined) {
        const current = await workouts.get(owner);
        return res.json(
          current.revision === revision
            ? { revision, reset: current.reset }
            : current,
        );
      }
      if (revision === undefined || (data !== null && !validSyncData(data)))
        return res.sendStatus(400);
      // A cleared profile retains a revision marker so a stale browser cannot
      // unknowingly recreate the uploaded copy.
      const next = await workouts.put(owner, revision, data);
      if (!next) return res.sendStatus(409);
      return res.json({ revision: next.revision, reset: next.reset });
    },
  );
  router.use(express.json({ limit: "12kb", inflate: false }));

  router.post("/challenge", async (req, res) => {
    const old = lookup(req, proof, "challenge");
    if (old) await store.take(old);
    const token = random(),
      nonce = random();
    await store.put("challenge/" + digest(token), {
      nonce,
      origin: req.get("origin"),
      expires: nowSeconds() + challengeSeconds,
    });
    res.set("Set-Cookie", [cookie(proof, token, challengeSeconds)]);
    res.json({ clientId, nonce });
  });
  router.post("/google", async (req, res) => {
    const key = lookup(req, proof, "challenge");
    res.set("Set-Cookie", [clear(proof)]);
    const challenge = key && (await store.take(key));
    const credential = req.body?.credential;
    if (
      !challenge ||
      !(challenge.expires > nowSeconds()) ||
      challenge.origin !== req.get("origin") ||
      typeof credential !== "string" ||
      !credential ||
      credential.length > 10000
    )
      return denied(res);
    let user;
    try {
      user = await identity(credential, challenge, clientId, keys);
    } catch (err) {
      if (
        err.code === "ERR_JWKS_TIMEOUT" ||
        err.code === "ERR_JOSE_GENERIC" ||
        err instanceof TypeError
      )
        return unavailable(res);
      return denied(res);
    }
    if (!user) return denied(res);
    const old = lookup(req, sid, "session");
    if (old) await store.take(old);
    const token = random();
    const session = {
      user,
      origin: req.get("origin"),
      expires: nowSeconds() + sessionSeconds,
    };
    await store.put("session/" + digest(token), session);
    res.set("Set-Cookie", [clear(proof), cookie(sid, token, sessionSeconds)]);
    res.json({ user, expires: session.expires });
  });
  router.post("/session", async (req, res) => {
    const session = await signedIn(req);
    if (!session) return res.json({ user: null });
    res.json({ user: session.user, expires: session.expires });
  });
  router.post("/logout", async (req, res) => {
    const key = lookup(req, sid, "session");
    const pending = lookup(req, proof, "challenge");
    if (key) await store.take(key);
    if (pending) await store.take(pending);
    res.set("Set-Cookie", [clear(sid), clear(proof)]);
    res.json({ user: null });
  });
  router.use((req, res) => res.sendStatus(404));
  router.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed") return res.sendStatus(400);
    if (err.type === "entity.too.large" || err.statusCode === 413)
      return res.sendStatus(413);
    // Never send credentials, errors from Google, or storage details to logs.
    return unavailable(res);
  });
  return router;
}
