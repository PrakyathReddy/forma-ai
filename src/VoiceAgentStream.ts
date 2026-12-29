import { interruptGuard } from "./interruptGuard.ts";
import { moves, type Lang } from "./domain.ts";
import { apiPost, VoiceLimitError } from "./voice.ts";
import { trainerQuestion, replayRequested } from "./trainer.ts";
import { evidenceQuestion } from "./evidenceVoice.ts";
import { isCueQuestion } from "./cueQuestion.ts";
import { voiceCommand } from "./voiceIntent.ts";
import { exercise, type Workout } from "./workout.ts";
import type { CheckIn, Decision } from "./checkIn.ts";

// Sarvam's Voice Agents wire protocol uses language names, not Model API codes.
export const names: Record<Lang, string> = {
  "en-IN": "English",
  "te-IN": "Telugu",
  "hi-IN": "Hindi",
  "ta-IN": "Tamil",
  "kn-IN": "Kannada",
  "bn-IN": "Bengali",
  "mr-IN": "Marathi",
  "gu-IN": "Gujarati",
  "ml-IN": "Malayalam",
  "pa-IN": "Punjabi",
  "od-IN": "Odia",
};
export type LivePhase = "connecting" | "opening" | "listening" | "speaking";
export type VoiceAgentProps = {
  work: Workout;
  check: CheckIn;
  decide: (result: Decision) => void;
  fallback: (initialQuestion?: string) => void;
};

export async function ticket(action: "connect" | "status", signal: AbortSignal) {
  signal.throwIfAborted();
  const post = await apiPost({ action });
  const response = await fetch("/api/voice-agent", {
    ...post,
    cache: "no-store",
    signal,
  });
  if (response.status === 429) throw new VoiceLimitError();
  if (!response.ok) throw new Error("No live coach");
  return response.json();
}

export async function voiceAgentReady(signal?: AbortSignal) {
  try {
    if (
      !navigator.mediaDevices?.getUserMedia ||
      !window.WebSocket ||
      !window.AudioContext ||
      !window.AudioWorkletNode
    )
      return false;
    const timeout = AbortSignal.timeout(4500);
    const { ready } = await ticket(
      "status",
      signal ? AbortSignal.any([signal, timeout]) : timeout,
    );
    return !signal?.aborted && ready === true;
  } catch {
    return false;
  }
}

// A spoken answer from the model can never resume the set or change the plan.
// Only a user transcript may leave this conversation. Route questions that
// need rep evidence and changes that need approval back to the normal loop.
export function voiceTurn(
  text: string,
  { lang, repAnswer, evidence }: CheckIn,
  work: Workout,
): Decision | "handoff" | undefined {
  const command = voiceCommand(text);
  if (command === "stop") return { kind: "stop" };
  if (command === "mute")
    return {
      kind: "pause",
      mute: true,
      message: "Voice and hands-free replies are off.",
    };
  if (command === "pause")
    return {
      kind: "pause",
      message: "Conversation ended. Counting is paused.",
    };
  if (command === "resume" && (!work.deadline || work.deadline > Date.now()))
    return { kind: "continue", next: { ...work, rest: 0 } };
  const question = trainerQuestion(text, lang);
  if (
    command === "rest" ||
    (command === null &&
      (replayRequested(text) ||
        question === "count" ||
        ((repAnswer || evidence) && evidenceQuestion(text)) ||
        (repAnswer && (question === "form" || isCueQuestion(text))) ||
        /\b(?:skip|instead|shorter|time left|seconds?|minutes?|more time|change (?:the|my) (?:plan|workout|exercise)|break|no jumping|adjust my workout)\b|నిమిష|విరామ|मिनट|सेकंड/iu.test(
          text,
        )))
  )
    return "handoff";
}

export function streamConversation(
  { work, check, decide, fallback }: VoiceAgentProps,
  signal: AbortSignal,
  phase: (next: LivePhase) => void,
  transcript: (role: "user" | "bot", text: string) => void,
) {
  const move = moves[exercise(work).id];
  const endAt = Math.min(Date.now() + 60000, work.deadline ?? Infinity);
  let socket: WebSocket | undefined,
    stream: MediaStream | undefined,
    audio: AudioContext | undefined;
  let capture: AudioWorkletNode | undefined;
  let closed = false,
    joined = false,
    connected = false,
    requestingMic = false,
    talking = false,
    nextAudio = 0;
  let connectTimer: number, limitTimer: number;
  const playing = new Set<AudioBufferSourceNode>();
  const net = new AbortController();
  const guard = interruptGuard((action) => {
    if (!active()) return;
    close();
    decide(
      action === "stop"
        ? { kind: "stop" }
        : {
            kind: "pause",
            mute: action === "mute",
            message:
              action === "mute"
                ? "Voice and hands-free replies are off."
                : "Your workout is paused.",
          },
    );
  });

  function interrupt() {
    for (const node of playing) {
      node.onended = null;
      node.stop();
      node.disconnect();
    }
    playing.clear();
    nextAudio = 0;
  }
  function close() {
    if (closed) return;
    closed = true;
    guard.close();
    net.abort();
    signal.removeEventListener("abort", close);
    window.removeEventListener("pagehide", pause);
    document.removeEventListener("visibilitychange", hide);
    window.clearTimeout(connectTimer);
    window.clearTimeout(limitTimer);
    if (capture) {
      capture.port.close();
      capture.disconnect();
    }
    stream?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    interrupt();
    if (audio) void audio.close().catch(() => {});
    if (socket) {
      socket.onmessage = socket.onerror = socket.onclose = socket.onopen = null;
      socket.close();
    }
  }
  function pause() {
    if (closed) return;
    close();
    decide({
      kind: "pause",
      message: "Live conversation ended. Your workout is paused.",
    });
  }
  function hide() {
    if (document.hidden) pause();
  }
  function fail() {
    if (closed) return;
    if (joined || requestingMic || document.hidden || Date.now() >= endAt)
      return pause();
    close();
    fallback();
  }
  function active() {
    if (!closed && (document.hidden || Date.now() >= endAt)) pause();
    return !closed;
  }
  function send(type: string, fields: object = {}) {
    if (!active()) return;
    if (socket?.readyState !== WebSocket.OPEN || socket.bufferedAmount > 64000)
      return fail();
    try {
      socket.send(
        JSON.stringify({
          type: "client." + type,
          origin: "client",
          timestamp: Date.now() / 1000,
          ...fields,
        }),
      );
    } catch {
      fail();
    }
  }
  function play(input: string, rate: number) {
    if (!audio || talking || !input) return;
    const raw = atob(input);
    if (
      !raw.length ||
      raw.length % 2 ||
      raw.length > 320000 ||
      nextAudio - audio.currentTime > 15
    )
      throw new Error();
    const buffer = audio.createBuffer(1, raw.length / 2, rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const word = raw.charCodeAt(2 * i) | (raw.charCodeAt(2 * i + 1) << 8);
      data[i] = ((word << 16) >> 16) / 32768;
    }
    const part = audio.createBufferSource();
    part.buffer = buffer;
    part.connect(audio.destination);
    part.onended = () => {
      playing.delete(part);
      part.disconnect();
      if (!closed && !playing.size) phase("listening");
    };
    playing.add(part);
    if (nextAudio <= audio.currentTime) nextAudio = audio.currentTime + 0.12;
    part.start(nextAudio);
    nextAudio += buffer.duration;
    phase("speaking");
  }
  function handle(e: MessageEvent) {
    if (!active()) return;
    try {
      if (typeof e.data !== "string" || e.data.length > 500000)
        throw new Error();
      const m = JSON.parse(e.data);
      if (m.origin && m.origin !== "server") return;
      if (m.type === "server.system.ping")
        return send("system.pong", { event_id: m.event_id });
      if (m.type === "server.action.interaction_end" || m.status === "failed")
        return fail();
      if (m.type === "server.action.interaction_connected" && !connected) {
        if (!capture || !stream || !audio || audio.state !== "running")
          throw new Error();
        connected = true;
        window.clearTimeout(connectTimer);
        phase("listening");
        return;
      }
      if (!joined) return;
      switch (m.type) {
        case "server.event.user_speech_start":
        case "server.event.user_interrupt":
          talking = true;
          interrupt();
          phase("listening");
          return;
        case "server.event.user_speech_end":
          talking = false;
          return;
        case "server.media.audio_chunk":
          if (m.audio_base64) {
            if (
              typeof m.audio_base64 !== "string" ||
              (m.sample_rate && ![8000, 16000, 22050].includes(m.sample_rate))
            )
              throw new Error();
            play(m.audio_base64, m.sample_rate ?? 16000);
          }
          return;
        case "server.event.transcription": {
          if (
            typeof m.content !== "string" ||
            m.status === "pending" ||
            !["bot", "user"].includes(m.role)
          )
            return;
          const text = m.content.trim();
          if (!text) return;
          if (m.role === "user") {
            guard.received();
            talking = false;
            const result = voiceTurn(text, check, work);
            if (result) {
              close();
              return result === "handoff" ? fallback(text) : decide(result);
            }
          }
          transcript(m.role, text.slice(0, 550));
        }
      }
    } catch {
      fail();
    }
  }
  async function open() {
    const { url } = await ticket("connect", net.signal);
    if (!active()) return;
    const address = new URL(url);
    if (
      address.origin !== "wss://apps.sarvam.ai" ||
      address.username ||
      address.password ||
      !address.search ||
      address.hash
    )
      throw new Error();
    audio = new AudioContext({ sampleRate: 16000 });
    if (audio.sampleRate !== 16000) throw new Error();
    if (audio.state !== "running") await audio.resume();
    if (!active()) return;
    await audio.audioWorklet.addModule(
      new URL("./VoiceAgentPCM.js?no-inline", import.meta.url),
    );
    if (!active()) return;
    capture = new AudioWorkletNode(audio, "forma-voice-pcm", {
      channelCount: 1,
      channelCountMode: "explicit",
    });
    capture.onprocessorerror = pause;
    capture.port.onmessage = ({ data }) => {
      if (!active() || !joined) return;
      guard.push(data);
      send("media.audio_chunk", {
        audio_base64: btoa(String.fromCharCode(...new Uint8Array(data))),
        format: "audio/wav",
        sample_rate: 16000,
      });
    };
    requestingMic = true;
    phase("opening");
    const mic = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    if (!active()) {
      mic.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = mic;
    const track = mic.getAudioTracks()[0];
    if (!track || track.readyState !== "live") return pause();
    track.onended = pause;
    requestingMic = false;
    socket = new WebSocket(url);
    socket.onopen = () => {
      if (!active() || !audio || !capture || !stream) return;
      // Follow the Web SDK's startup order. Some sessions only send the
      // interaction_connected acknowledgement after the first PCM packet.
      send("action.interaction_start", {
        agent_variables: { exercise_name: move.name },
        initial_language_name: names[check.lang],
      });
      if (!active()) return;
      joined = true;
      try {
        audio.createMediaStreamSource(stream).connect(capture);
        capture.connect(audio.destination);
        phase("listening");
      } catch {
        pause();
      }
    };
    socket.onmessage = handle;
    socket.onclose = socket.onerror = fail;
  }
  if (signal.aborted) return;
  if (
    !move ||
    check.reason !== "manual" ||
    work.limits.quiet ||
    document.hidden ||
    Date.now() >= endAt
  )
    return pause();
  signal.addEventListener("abort", close, { once: true });
  window.addEventListener("pagehide", pause);
  document.addEventListener("visibilitychange", hide);
  limitTimer = window.setTimeout(pause, endAt - Date.now());
  connectTimer = window.setTimeout(fail, 12000);
  void open().catch(fail);
}
