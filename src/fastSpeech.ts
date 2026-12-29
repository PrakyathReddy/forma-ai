import { apiPost } from "./voice.ts";

export type SpeechPipe = (
  text: string,
  signal: AbortSignal,
  chunk: (pcm: Uint8Array) => void,
) => Promise<void>;

// Fetch chunks have no relation to sample boundaries. Carry the odd low byte
// and coalesce tiny network fragments before scheduling 16 kHz mono PCM.
export const streamShubh: SpeechPipe = async (text, signal, chunk) => {
  const post = await apiPost({ text });
  signal.throwIfAborted();
  const res = await fetch("/api/speech-stream", {
    ...post,
    signal,
    cache: "no-store",
  });
  if (
    !res.ok ||
    !res.body ||
    res.headers.get("content-type")?.split(";")[0] !== "audio/pcm"
  ) {
    await res.body?.cancel();
    throw Error("Speech stream unavailable");
  }
  const reader = res.body.getReader();
  let pending: Uint8Array = new Uint8Array(),
    total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      total += value.length;
      if (total > 960000) throw Error("Speech too long");
      const bytes = new Uint8Array(pending.length + value.length);
      bytes.set(pending);
      bytes.set(value, pending.length);
      let at = 0;
      while (bytes.length - at >= 1280) {
        const n = Math.min(16000, (bytes.length - at) & ~1);
        chunk(bytes.subarray(at, at + n));
        at += n;
      }
      pending = bytes.slice(at);
    }
    if (!total || pending.length % 2) throw Error("Incomplete speech");
    if (pending.length) chunk(pending);
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
};
