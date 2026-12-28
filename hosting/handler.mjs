import { documentTypes } from "../document.mjs";
import express from "express";
import serverless from "serverless-http";
import { SarvamAIClient } from "sarvamai";
import { addApi, audioTypes } from "../api.mjs";
import { hostedWorkouts, syncBodyLimit } from "./workouts.mjs";

const routes = new Set([
  "/api/coach",
  "/api/preview",
  "/api/speak",
  "/api/listen",
  "/api/adjust",
  "/api/prepare",
  "/api/explain",
  "/api/dictate",
  "/api/voice-agent",
  "/api/document",
  "/api/document/status",
]);
const authRoutes = new Set([
  "/api/auth/challenge",
  "/api/auth/google",
  "/api/auth/session",
  "/api/auth/logout",
  "/api/auth/sync",
]);
const origin = "https://forma.beyondmatter.ai";

function reject(statusCode, error) {
  return {
    statusCode,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
    body: JSON.stringify({ error }),
  };
}

// CloudFront signs the Lambda URL request. The URL's Host belongs to AWS,
// so check the browser origin against the public site independently.
export function createHandler(getClient, getAuth) {
  return async (event, context) => {
    const { headers, rawPath, body, isBase64Encoded } = event;
    const auth = getAuth && authRoutes.has(rawPath);
    if (
      event.version !== "2.0" ||
      event.requestContext?.http?.method !== "POST" ||
      (!auth && !routes.has(rawPath)) ||
      event.rawQueryString ||
      headers?.origin !== origin ||
      headers["x-forma"] !== "1"
    )
      return reject(403, "Request not allowed.");

    const type = headers["content-type"]?.split(";")[0].trim();
    const audio = rawPath === "/api/listen" || rawPath === "/api/dictate";
    const document = rawPath === "/api/document";
    if (
      headers["content-encoding"] ||
      (audio
        ? !audioTypes.includes(type)
        : document
          ? !documentTypes.includes(type)
          : type !== "application/json")
    )
      return reject(415, "Unsupported content type.");
    if (typeof body !== "string" || !body)
      return reject(400, "Missing request body.");
    const size = Buffer.byteLength(body, isBase64Encoded ? "base64" : "utf8");
    const limit =
      rawPath === "/api/auth/sync"
        ? syncBodyLimit
        : audio || document
          ? 3 * 1024 * 1024
          : 12 * 1024;
    if (size > limit) return reject(413, "Request too large.");

    try {
      const app = express();
      if (auth) {
        const { createAuth } = await import("../auth.mjs");
        const { clientId, store, workouts } = await getAuth(event);
        app.disable("x-powered-by");
        app.use(
          "/api/auth",
          createAuth({ clientId, store, workouts, origin, secure: true }),
        );
      } else {
        const service = await getClient(event);
        if (service.client && service.apiSubscriptionKey) {
          const services = process.env.VOICE_KEY_PATH
            ? { voiceAgentKey: (await import("./access.mjs")).voiceAgentKey }
            : {};
          addApi(app, service.client, service.apiSubscriptionKey, services);
        } else addApi(app, service);
      }
      const dispatch = serverless(app, { binary: ["audio/wav"] });
      const response = await dispatch(event, context);
      response.headers["cache-control"] = "no-store";
      // Function URLs expect all Set-Cookie values in the v2 cookies array.
      if (response.headers["set-cookie"]) {
        response.cookies.push(response.headers["set-cookie"]);
        delete response.headers["set-cookie"];
      }
      return response;
    } catch (err) {
      if (err?.statusCode === 429)
        return reject(429, "Usage limit reached. Please try again later.");
      if (err?.statusCode === 403) return reject(403, "Request not allowed.");
      return reject(
        503,
        auth ? "Sign-in unavailable." : "Coach temporarily unavailable.",
      );
    }
  };
}

async function getClient(event) {
  const { authorize } = await import("./access.mjs");
  const apiSubscriptionKey = await authorize(event);
  if (!apiSubscriptionKey) throw new Error("Coach unavailable.");
  return {
    client: new SarvamAIClient({ apiSubscriptionKey }),
    apiSubscriptionKey,
  };
}

async function getAuth(event) {
  const { authStore } = await import("./sessions.mjs");
  return {
    clientId: process.env.GOOGLE_WEB_CLIENT_ID,
    store: await authStore(event),
    workouts:
      event.rawPath === "/api/auth/sync" && process.env.WORKOUTS
        ? await hostedWorkouts(process.env.WORKOUTS)
        : undefined,
  };
}

export const handler = createHandler(
  getClient,
  process.env.GOOGLE_WEB_CLIENT_ID && process.env.SESSIONS
    ? getAuth
    : undefined,
);
