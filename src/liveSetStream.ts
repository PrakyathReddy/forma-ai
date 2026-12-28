import { names, ticket } from "./VoiceAgentStream.ts";
import { handTestId, handTestName, moves, type Lang } from "./domain.ts";
import { voiceCommand } from "./voiceIntent.ts";

// The microphone, local stop rules and camera remain owned by the active set.
// Never play the agent's greeting, unsolicited messages or a response to a
// measurement question. An eligible turn needs a final transcript first.
export function liveSetStream(
  audio: AudioContext,
  lang: Lang,
  move: number,
  signal: AbortSignal,
  route: (text: string) => boolean,
  fallback: (frames: ArrayBuffer[], text?: string) => void,
  status: (line: string) => void,
  remember: (text: string, reply: string) => void,
) {
  let socket: WebSocket | undefined;
  let ready = false,
    ended = false,
    claimed = false,
    received = false;
  let previous = "",
    draft = "",
    quietPackets = 0;
  let question = "",
    reply = "",
    started = false;
  let frames: ArrayBuffer[] | undefined;
  let deadline = 0,
    connectTimer = 0,
    renewTimer = 0,
    next = 0;
  const playing = new Set<AudioBufferSourceNode>();
  function silence() {
    for (const source of playing) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    playing.clear();
    next = 0;
  }
  function reset() {
    clearTimeout(deadline);
    silence();
    frames = undefined;
    claimed = received = started = false;
    draft = question = reply = "";
    quietPackets = 0;
  }
  function disconnect() {
    clearTimeout(connectTimer);
    clearTimeout(renewTimer);
    ready = false;
    if (socket) {
      socket.onmessage = socket.onerror = socket.onopen = socket.onclose = null;
      socket.close();
      socket = undefined;
    }
  }
  function close() {
    ended = true;
    disconnect();
    reset();
    signal.removeEventListener("abort", close);
  }
  function fail() {
    if (ended) return;
    const speaking = started;
    const retry = claimed && !started && (!received || question);
    const clip = frames,
      text = question;
    close();
    // If still mid-sentence, the local segmenter will deliver the full clip.
    if (!signal.aborted && !document.hidden && retry && clip)
      fallback(clip, text || undefined);
    else if (!signal.aborted && !document.hidden && speaking)
      status("Listening");
  }
  function send(type: string, fields: object) {
    if (
      !socket ||
      socket.readyState !== WebSocket.OPEN ||
      socket.bufferedAmount > 64000
    )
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
  // Streaming recognizers can revise a phrase as more words arrive. Wait
  // for local quiet and strip only a complete previous question on barge-in.
  function commit() {
    if (!claimed || received || !draft || quietPackets < 6) return;
    const text = draft;
    previous = text;
    received = true;
    clearTimeout(deadline);
    if (!route(text)) {
      reply = "";
      return;
    }
    question = text;
    deadline = window.setTimeout(fail, 2500);
  }
  function play(data: string, rate: number) {
    if (!question || !reply || !data) return;
    if (
      ![8000, 16000, 22050, 24000].includes(rate) ||
      next - audio.currentTime > 10
    )
      throw Error();
    const raw = atob(data);
    if (!raw.length || raw.length % 2 || raw.length > 320000) throw Error();
    const buffer = audio.createBuffer(1, raw.length / 2, rate);
    const channel = buffer.getChannelData(0);
    let onset = channel.length;
    for (let i = 0; i < channel.length; i++) {
      const word = raw.charCodeAt(i * 2) | (raw.charCodeAt(i * 2 + 1) << 8);
      channel[i] = ((word << 16) >> 16) / 32768;
      if (onset === channel.length && Math.abs(channel[i]) > 0.008) onset = i;
    }
    if (!started && onset === channel.length) return;
    const offset = started ? 0 : Math.max(0, onset / rate - 0.008);
    if (!started) {
      started = true;
      clearTimeout(deadline);
      remember(question, reply);
      status(reply);
    }
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.destination);
    source.onended = () => {
      playing.delete(source);
      source.disconnect();
      if (!playing.size && !ended) status("Listening");
    };
    playing.add(source);
    next = Math.max(next, audio.currentTime + 0.004);
    source.start(next, offset);
    next += buffer.duration - offset;
  }
  function message(e: MessageEvent) {
    if (signal.aborted || document.hidden) return close();
    try {
      if (typeof e.data !== "string" || e.data.length > 500000) throw Error();
      const m = JSON.parse(e.data);
      if (m.origin && m.origin !== "server") return;
      if (m.type === "server.system.ping")
        return send("system.pong", { event_id: m.event_id });
      if (m.type === "server.action.interaction_end" || m.status === "failed")
        return fail();
      if (m.type === "server.action.interaction_connected") {
        ready = true;
        clearTimeout(connectTimer);
        return;
      }
      if (
        m.type === "server.event.user_interrupt" ||
        m.type === "server.event.user_speech_start"
      ) {
        if (claimed && !frames) {
          clearTimeout(deadline);
          silence();
          draft = question = reply = "";
          started = received = false;
        }
        return;
      }
      if (
        m.type === "server.event.transcription" &&
        m.status !== "pending" &&
        typeof m.content === "string"
      ) {
        let text = m.content.trim();
        if (!text || text.length > 550) return;
        if (m.role === "user") {
          if (previous && text.startsWith(previous + " "))
            text = text.slice(previous.length).trim();
          if (["stop", "pause", "mute"].includes(voiceCommand(text) ?? "")) {
            reset();
            route(text);
            return;
          }
          if (!claimed || started || (received && !question)) return;
          if (draft !== text) {
            reply = question = "";
            received = false;
            draft = text;
          }
          commit();
        } else if (m.role === "bot" && draft && !started) {
          if (
            /\b(?:set is paused|workout is paused|say resume|how much time)\b/i.test(
              text,
            )
          )
            return fail();
          reply = text;
        }
      }
      if (
        m.type === "server.media.audio_chunk" &&
        typeof m.audio_base64 === "string"
      )
        play(m.audio_base64, m.sample_rate ?? 16000);
      if (
        m.type === "server.media.audio_chunk" &&
        m.status === "completed" &&
        started
      ) {
        question = reply = "";
      }
    } catch {
      fail();
    }
  }
  async function connect() {
    connectTimer = window.setTimeout(fail, 5000);
    const { url } = await ticket(
      "connect",
      AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    );
    if (ended || signal.aborted || document.hidden) return close();
    const u = new URL(url);
    if (
      u.origin !== "wss://apps.sarvam.ai" ||
      u.username ||
      u.password ||
      u.hash ||
      !u.search
    )
      throw Error();
    socket = new WebSocket(url);
    socket.onclose = socket.onerror = fail;
    socket.onmessage = message;
    socket.onopen = () => {
      send("action.interaction_start", {
        agent_variables: {
          exercise_name: move === handTestId ? handTestName : moves[move].name,
        },
        initial_language_name: names[lang],
      });
      // Renew a one-minute ticket only between turns during an active set.
      renewTimer = window.setTimeout(() => {
        if (ended || document.hidden || signal.aborted) return close();
        if (playing.size || (claimed && !received) || question) return;
        disconnect();
        reset();
        void connect().catch(fail);
      }, 54000);
    };
  }
  signal.addEventListener("abort", close, { once: true });
  void connect().catch(fail);
  return {
    push(data: ArrayBuffer) {
      if (ended || !socket || socket.readyState !== WebSocket.OPEN) return;
      if (signal.aborted || document.hidden) return close();
      send("media.audio_chunk", {
        audio_base64: btoa(String.fromCharCode(...new Uint8Array(data))),
        format: "audio/wav",
        sample_rate: 16000,
      });
    },
    begin() {
      if (claimed && !received && frames) fail();
      reset();
      claimed = ready;
    },
    observe(data: ArrayBuffer) {
      if (!claimed || frames) return;
      let energy = 0;
      for (const n of new Int16Array(data)) energy += n * n;
      quietPackets = energy > 640 * 500 * 500 ? 0 : quietPackets + 1;
      commit();
    },
    active: () => claimed,
    finish(clip: ArrayBuffer[] | null) {
      if (!claimed) return false;
      if (!clip) {
        reset();
        return false;
      }
      frames = clip;
      commit();
      if (!received) deadline = window.setTimeout(fail, 300);
      return true;
    },
  };
}
