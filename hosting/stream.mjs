import { authorize } from "./access.mjs";
import { validSpeech, renderSpeech, pcmHeaders } from "../speech-stream.mjs";
import { pipeline } from "node:stream/promises";

export async function openSpeech(event, access = authorize) {
  const { headers, body } = event;
  if (
    event.version !== "2.0" ||
    event.requestContext?.http?.method !== "POST" ||
    event.rawPath !== "/api/speech-stream" ||
    event.rawQueryString ||
    headers?.origin !== "https://forma.beyondmatter.ai" ||
    headers["x-forma"] !== "1" ||
    headers["content-type"]?.split(";")[0] !== "application/json" ||
    headers["content-encoding"] ||
    event.isBase64Encoded ||
    typeof body !== "string" ||
    Buffer.byteLength(body) > 4096
  )
    return { statusCode: 403 };
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    return { statusCode: 400 };
  }
  if (!validSpeech(data)) return { statusCode: 400 };
  try {
    const key = await access(event);
    const stream = await renderSpeech(data, key, AbortSignal.timeout(12000));
    return { statusCode: 200, stream };
  } catch (error) {
    return { statusCode: error?.statusCode === 429 ? 429 : 503 };
  }
}
export const handler = globalThis.awslambda?.streamifyResponse(
  async (event, output) => {
    const { statusCode, stream } = await openSpeech(event);
    const response = awslambda.HttpResponseStream.from(output, {
      statusCode,
      headers: stream
        ? pcmHeaders
        : { "cache-control": "no-store", "content-type": "text/plain" },
    });
    // Await the error body too. Returning a writable drops the status on Lambda.
    await pipeline(stream ?? [Buffer.from("Unavailable")], response);
  },
);
