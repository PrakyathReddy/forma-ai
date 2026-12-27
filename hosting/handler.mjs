import express from "express";
import serverless from "serverless-http";
import { SarvamAIClient } from "sarvamai";
import { addApi, audioTypes } from "../api.mjs";

const routes = new Set([
  "/api/coach",
  "/api/preview",
  "/api/speak",
  "/api/listen",
  "/api/adjust",
]);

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
export function createHandler(getClient) {
  return async (event, context) => {
    const { headers, rawPath, body, isBase64Encoded } = event;
    if (
      event.version !== "2.0" ||
      event.requestContext?.http?.method !== "POST" ||
      !routes.has(rawPath) ||
      event.rawQueryString ||
      headers?.origin !== "https://forma.beyondmatter.ai" ||
      headers["x-forma"] !== "1"
    )
      return reject(403, "Request not allowed.");

    const type = headers["content-type"]?.split(";")[0].trim();
    const audio = rawPath === "/api/listen";
    if (
      headers["content-encoding"] ||
      (audio ? !audioTypes.includes(type) : type !== "application/json")
    )
      return reject(415, "Unsupported content type.");
    if (typeof body !== "string" || !body)
      return reject(400, "Missing request body.");
    const size = Buffer.byteLength(body, isBase64Encoded ? "base64" : "utf8");
    if (size > (audio ? 3 * 1024 * 1024 : 12 * 1024))
      return reject(413, "Request too large.");

    try {
      const client = await getClient(event);
      const app = express();
      addApi(app, client);
      const dispatch = serverless(app, { binary: ["audio/wav"] });
      const response = await dispatch(event, context);
      response.headers["cache-control"] = "no-store";
      return response;
    } catch (err) {
      if (err?.statusCode === 429)
        return reject(429, "Usage limit reached. Please try again later.");
      if (err?.statusCode === 403) return reject(403, "Request not allowed.");
      return reject(503, "Coach temporarily unavailable.");
    }
  };
}

export const handler = createHandler(async (event) => {
  const { authorize } = await import("./access.mjs");
  const apiSubscriptionKey = await authorize(event);
  if (!apiSubscriptionKey) throw new Error("Coach unavailable.");
  return new SarvamAIClient({ apiSubscriptionKey });
});
