import { currentVoice } from "./voicePreference.ts";
import type { CoachContext, CoachReply } from "./memory";
import type { Lang, Plan } from "./domain";
import type { Limits } from "./backup";

export async function apiPost(data: object, protocol = location.protocol) {
  const body = data instanceof Blob ? data : JSON.stringify(data);
  const headers: Record<string, string> = {
    "X-Forma": "1",
    "Content-Type":
      body instanceof Blob ? body.type.split(";")[0] : "application/json",
  };
  // CloudFront signs Lambda URL requests using the exact payload digest.
  if (protocol === "https:") {
    const bytes =
      body instanceof Blob
        ? await body.arrayBuffer()
        : new TextEncoder().encode(body);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    headers["x-amz-content-sha256"] = Array.from(
      new Uint8Array(digest),
      (byte) => byte.toString(16).padStart(2, "0"),
    ).join("");
  }
  return { method: "POST", headers, body };
}

export class VoiceLimitError extends Error {
  constructor() {
    super("Voice request limit reached. Try again later.");
  }
}

async function send(path: string, data: object, signal?: AbortSignal) {
  signal?.throwIfAborted();
  // Keep personal lifting targets out of coaching and translation requests.
  const request =
    path === "coach" || path === "preview"
      ? JSON.parse(
          JSON.stringify(data, (key, value) =>
            key === "kg" ? undefined : value,
          ),
        )
      : data;
  const voice = currentVoice();
  const post = await apiPost(
    (path === "speak" || path === "adjust") && voice !== "Shubh"
      ? { ...request, voice }
      : request,
  );
  signal?.throwIfAborted();
  const response = await fetch("/api/" + path, { ...post, signal });
  if (response.status === 429) throw new VoiceLimitError();
  if (!response.ok)
    throw Error(
      (await response.json().catch(() => null))?.error ||
        "Coach unavailable. Please try again.",
    );
  return response;
}
export async function opening(
  currentId: number,
  lang: Lang,
  signal: AbortSignal,
): Promise<string> {
  return (
    await (
      await send("coach", { kind: "opening", currentId, lang }, signal)
    ).json()
  ).line;
}
export async function listen(
  blob: Blob,
  signal?: AbortSignal,
): Promise<string> {
  return (await (await send("listen", blob, signal)).json()).text;
}

export type Adjustment = {
  query?: import("./liveQuestions").Lookup;
  audio?: string;
  zoom?: import("./cameraZoom").ZoomAction;
  kind:
    | "lookup"
    | "camera"
    | "adjust"
    | "rest"
    | "stop"
    | "clarify"
    | "answer"
    | "observation";
  breakSeconds?: number;
  limits: Limits;
  timed: boolean;
  reply: string;
};
export async function adjust(
  text: string,
  lang: Lang,
  currentId: number,
  prior: Limits,
  signal?: AbortSignal,
  handsFree = false,
  dialogue?: [string, string][],
  spoken = false,
  camera = false,
): Promise<Adjustment> {
  return (
    await send(
      "adjust",
      {
        text,
        lang,
        currentId,
        prior,
        handsFree,
        dialogue,
        ...(spoken ? { spoken } : {}),
        ...(camera ? { camera } : {}),
      },
      signal,
    )
  ).json();
}
export async function ask(
  text: string,
  plan: Plan,
  lang: Lang,
  summary?: string,
  context?: CoachContext,
): Promise<CoachReply> {
  return (await send("coach", { text, lang, plan, summary, context })).json();
}
let controller: AbortController | undefined;
export function speechBusy() {
  return !!controller;
}
export function quiet() {
  controller?.abort();
}

// Regular cues return when playback starts. A voice turn must hear the actual
// end of the prompt before it can open the microphone, even on slow devices.
function playSpeech(
  text: string,
  lang: Lang,
  turn?: AbortSignal,
  maxStartMs?: number,
  audioReply?: string | Blob,
  started?: () => void,
) {
  turn?.throwIfAborted();
  quiet();
  const ac = (controller = new AbortController());
  return new Promise<void>((resolve, reject) => {
    let player: HTMLAudioElement | undefined;
    const cancel = () => ac.abort();
    const timer = turn
      ? window.setTimeout(
          () => ac.abort(new DOMException("Voice timed out.", "TimeoutError")),
          30000,
        )
      : undefined;
    // Don't start a time-sensitive correction after its useful window.
    // Once audio is playing, let the existing rep/stage cancellation own it.
    const stale =
      maxStartMs === undefined
        ? undefined
        : window.setTimeout(cancel, maxStartMs);
    function finish(error?: unknown) {
      window.clearTimeout(stale);
      window.clearTimeout(timer);
      turn?.removeEventListener("abort", cancel);
      ac.signal.onabort = null;
      if (controller === ac) controller = undefined;
      if (player) {
        player.onended = player.onerror = player.onpause = null;
        player.pause();
        URL.revokeObjectURL(player.src);
        player = undefined;
      }
      if (error) reject(error);
      else resolve();
    }
    ac.signal.onabort = () => finish(turn ? ac.signal.reason : undefined);
    turn?.addEventListener("abort", cancel, { once: true });
    async function play() {
      const blob =
        audioReply instanceof Blob
          ? audioReply
          : audioReply
            ? new Blob(
                [Uint8Array.from(atob(audioReply), (c) => c.charCodeAt(0))],
                { type: "audio/wav" },
              )
            : await (await send("speak", { text, lang }, ac.signal)).blob();
      if (ac.signal.aborted) return;
      const audio = (player = new Audio());
      if (started)
        audio.addEventListener(
          "playing",
          () => {
            if (!ac.signal.aborted) started();
          },
          { once: true },
        );
      audio.onended = () => finish();
      audio.onerror = () => finish(new Error("Voice playback failed."));
      audio.onpause = () => {
        if (!audio.ended) finish(new Error("Voice interrupted."));
      };
      audio.src = URL.createObjectURL(blob);
      audio.preservesPitch = true;
      audio.defaultPlaybackRate = audio.playbackRate = 1.15;
      await audio.play();
      window.clearTimeout(stale);
      if (!turn) resolve();
    }
    void play().catch(finish);
  });
}

export function speak(text: string, lang: Lang) {
  return playSpeech(text, lang);
}

export async function speakAndWait(
  text: string,
  lang: Lang,
  signal: AbortSignal,
  maxStartMs?: number,
  audioReply?: string | Blob,
  started?: () => void,
): Promise<void> {
  return playSpeech(text, lang, signal, maxStartMs, audioReply, started);
}

export async function preview(plan: Plan, lang: Lang): Promise<string> {
  return (await (await send("preview", { plan, lang })).json()).text;
}

// Keep optional interjections off the critical path for questions and cues.
// Only the language and a hypothetical finish milestone go to the model.
export function prepareEncouragement(
  lang: Lang,
  remaining: number,
  signal: AbortSignal,
) {
  const left = remaining >= 4 && Math.random() < 0.5 ? 2 : 1;
  type Clip = { line: string; audio: Blob };
  let question: string | undefined;
  const clips: { middle?: Clip; finish?: Clip } = {};
  let requested = false;
  async function load() {
    const limit = AbortSignal.any([signal, AbortSignal.timeout(7000)]);
    const lines = await (
      await send("coach", { kind: "encouragement", lang, left }, limit)
    ).json();
    question = lines.break;
    await Promise.allSettled(
      (["finish", "middle"] as const).map(async (key) => {
        const line = lines[key];
        if (!line || (key === "middle" && remaining < 5)) return;
        const audio = await (
          await send("speak", { text: line, lang }, limit)
        ).blob();
        if (
          !limit.aborted &&
          audio.type.startsWith("audio/") &&
          audio.size > 44
        )
          clips[key] = { line, audio };
      }),
    );
  }
  function prepare() {
    if (requested || signal.aborted || remaining < 2) return;
    requested = true;
    void load().catch(() => {});
  }
  const take = (repsLeft: number) => {
    const key =
      repsLeft === left
        ? "finish"
        : repsLeft >= left + 2 && repsLeft <= Math.ceil(remaining * 0.65)
          ? "middle"
          : undefined;
    if (!key || signal.aborted || controller) return;
    const clip = clips[key];
    delete clips[key];
    return clip;
  };
  return { prepare, take, question: () => question, busy: () => !!controller };
}
