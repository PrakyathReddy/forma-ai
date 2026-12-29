import { replaceHandReply } from "./handGuidance.ts";
import { VoiceLimitError } from "./voice.ts";
import type { SpeechPipe } from "./fastSpeech.ts";
import { names, ticket } from "./VoiceAgentStream.ts";
import { handTestId, handTestName, moves, type Lang } from "./domain.ts";
import { voiceCommand } from "./voiceIntent.ts";

// Give a trailing conjunction or a half-formed question room to continue.
// A complete question can play as soon as the short quiet window has elapsed.
export function needsMoreSpeech(text: string) {
  const tail = text
    .trim()
    .toLowerCase()
    .replace(/[.?!,।…]+$/u, "")
    .trim();
  // A recognizer may finalize only the subject of a question during a gap.
  if (/^(?:in simple terms|in plain english)$/.test(tail)) return true;
  if (
    /\b(?:what|where|how|why|when) (?:does|did|would|should|can|could) (?:it|this|that|i|we|they|you)$/.test(
      tail,
    )
  )
    return true;
  if (
    /\b(?:i was wondering|i(?: am|['’]?m) curious|help me understand|give me an example of|the purpose of|is it true that|how would you describe|how can i distinguish|out of curiosity)$/.test(
      tail,
    )
  )
    return true;
  if (
    /\b(?:difference|differences|comparison) between\b(?!.*\b(?:and|versus|vs)\b)/.test(
      tail,
    )
  )
    return true;
  return /(?:^|\s)(?:of|during|from|instead of|rather than|between|versus|compared to|such as|whether|explain|difference between|and|or|but|because|if|when|while|the|a|an|my|to|with|about|for|uh|um|like|i was|can you|could you|how do i|what if i|what muscles do|i want|i need|how should i|what is the|do you think|could i|tell me|can i|what are|what is|is it|let me think|give me a second|అంటే|ఇంకా|మరి|और|अगर|लेकिन|मतलब|तो|और फिर|ஆனால்|மற்றும்|ಆದರೆ|ಮತ್ತು|কিন্তু|আর|पण|आणि|પણ|અને|ਪਰ|ਅਤੇ|പക്ഷേ|മറ്റും|എന്നാൽ|କିନ୍ତୁ|ଏବଂ)$/iu.test(
    tail,
  );
}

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
  anticipate?: (text: string) => void,
  connected?: () => void,
  cancelAnswer?: () => void,
  synthesize?: SpeechPipe,
  mayStream?: (text: string) => boolean,
  onLimit?: (error: VoiceLimitError) => void,
) {
  let socket: WebSocket | undefined;
  let ready = false,
    ended = false,
    claimed = false,
    received = false;
  let previous = "",
    draft = "",
    rejected = false,
    quietPackets = 0;
  let question = "",
    reply = "",
    started = false;
  let frames: ArrayBuffer[] | undefined;
  let deadline = 0,
    connectTimer = 0,
    renewTimer = 0,
    next = 0;
  let queued: [string | Uint8Array, number][] = [];
  let reconnects = 0;
  const playing = new Set<AudioBufferSourceNode>();
  let attempt: AbortController | undefined;
  let attempted = false;
  let direct = false,
    losses = 0,
    cooldown = 0;
  function cancelSpeech() {
    attempted = false;
    attempt?.abort();
    attempt = undefined;
  }
  function raceSpeech() {
    // Only prepare an eligible final transcript. The real route and quiet
    // gate still run in commit before either stream may play.
    // Avoid paying for a second path on every turn of a slow connection.
    if (
      !synthesize ||
      (!question &&
        (received ||
          !draft ||
          needsMoreSpeech(draft) ||
          !mayStream?.(draft))) ||
      !reply ||
      started ||
      attempted ||
      lang !== "en-IN" ||
      reply.length > 240 ||
      /[^\x00-\x7f’‘“”–—…]/.test(reply)
    )
      return;
    attempted = true;
    if (cooldown > 0) {
      cooldown--;
      return;
    }
    const controller = (attempt = new AbortController());
    const timeout = AbortSignal.timeout(12500);
    const job = AbortSignal.any([controller.signal, timeout]);
    void synthesize(reply, job, (bytes) => {
      if (
        job.aborted ||
        attempt !== controller ||
        ended ||
        signal.aborted ||
        document.hidden
      )
        return;
      play(bytes, 16000);
    })
      .catch(() => {
        if (attempt === controller) cooldown = 5;
      })
      .finally(() => {
        if (attempt !== controller) return;
        attempt = undefined;
        if (direct) question = reply = "";
      });
  }
  function silence() {
    cancelSpeech();
    direct = false;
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
    queued = [];
    silence();
    frames = undefined;
    rejected = false;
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
  function recoverTurn() {
    if (ended || signal.aborted || document.hidden) return;
    const clip = frames,
      text = question;
    const retry = claimed && !started && (!received || text);
    const speaking = started;
    reset();
    if (retry && clip) fallback(clip, text || undefined);
    else if (speaking) status("Listening");
  }
  function connectionFailed(error: unknown) {
    if (ended || signal.aborted) return;
    if (error instanceof VoiceLimitError && onLimit) {
      close();
      onLimit(error);
    } else fail();
  }
  function fail() {
    if (ended) return;
    const retrySocket =
      ready && reconnects < 2 && !document.hidden && !signal.aborted;
    disconnect();
    recoverTurn();
    if (!retrySocket) return close();
    // Keep the existing microphone and local coach alive while reconnecting.
    reconnects++;
    renewTimer = window.setTimeout(() => {
      if (ended || document.hidden || signal.aborted) return close();
      void connect().catch(connectionFailed);
    }, 1000 * reconnects);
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
  function retryConfirmedQuestion() {
    if (!question || !rejected) return;
    const text = question;
    clearTimeout(deadline);
    question = reply = "";
    queued = [];
    fallback(frames ?? [], text);
  }
  function commit() {
    if (
      !claimed ||
      received ||
      !draft ||
      quietPackets < (needsMoreSpeech(draft) ? 30 : 10)
    )
      return;
    const text = draft;
    previous = text;
    received = true;
    clearTimeout(deadline);
    if (!route(text)) {
      cancelSpeech();
      queued = [];
      reply = "";
      return;
    }
    question = text;
    if (rejected) return retryConfirmedQuestion();
    deadline = window.setTimeout(recoverTurn, 2500);
    const early = queued;
    queued = [];
    try {
      for (const [data, rate] of early) play(data, rate);
      raceSpeech();
      if (direct && !attempt) question = reply = "";
    } catch {
      fail();
    }
  }
  function play(data: string | Uint8Array, rate: number) {
    if (started && direct !== (typeof data !== "string")) return;
    if (!reply || !data) return;
    // Preserve the beginning of an eager reply while the caller may still
    // be thinking. Never play these packets if the utterance is revised.
    if (!question) {
      if (!received && draft && queued.length < 48 && data.length <= 32000)
        queued.push([data, rate]);
      return;
    }
    if (
      ![8000, 16000, 22050, 24000].includes(rate) ||
      next - audio.currentTime > (typeof data === "string" ? 10 : 30)
    )
      throw Error();
    const raw =
      typeof data === "string"
        ? Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
        : data;
    if (!raw.length || raw.length % 2 || raw.length > 320000) throw Error();
    const buffer = audio.createBuffer(1, raw.length / 2, rate);
    const channel = buffer.getChannelData(0);
    let onset = channel.length;
    for (let i = 0; i < channel.length; i++) {
      const word = raw[i * 2] | (raw[i * 2 + 1] << 8);
      channel[i] = ((word << 16) >> 16) / 32768;
      if (onset === channel.length && Math.abs(channel[i]) > 0.008) onset = i;
    }
    if (!started && onset === channel.length) return;
    const offset = started ? 0 : Math.max(0, onset / rate - 0.008);

    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.destination);
    source.onended = () => {
      playing.delete(source);
      source.disconnect();
      if (!playing.size && !ended) status("Listening");
    };
    next = Math.max(next, audio.currentTime + 0.004);
    // A rejected start must never leave an unstarted node in silence().
    try {
      source.start(next, offset);
    } catch (error) {
      source.disconnect();
      throw error;
    }
    playing.add(source);
    if (!started) {
      direct = typeof data !== "string";
      if (direct) losses = 0;
      else if (attempt) {
        cancelSpeech();
        if (++losses >= 2) {
          cooldown = 5;
          losses = 0;
        }
      }
      started = true;
      clearTimeout(deadline);
      remember(question, reply);
      status(reply);
    }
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
        connected?.();
        clearTimeout(connectTimer);
        return;
      }
      if (
        m.type === "server.event.user_interrupt" ||
        m.type === "server.event.user_speech_start"
      ) {
        if (claimed && (!frames || direct || attempt)) {
          if (draft) cancelAnswer?.();
          clearTimeout(deadline);
          silence();
          queued = [];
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
            cancelSpeech();
            queued = [];
            reply = question = "";
            received = false;
            rejected = false;
            draft = text;
            if (quietPackets < 10) anticipate?.(text);
          }
          commit();
        } else if (m.role === "bot" && draft && !started && !rejected) {
          if (reply === text) return;
          cancelSpeech();
          queued = [];
          // Never let an early bot transcript bypass the user's quiet window.
          // Route unsupported guarantees back through the contextual coach.
          if (
            replaceHandReply(move, text, lang) ||
            /\b(?:set is paused|workout is paused|say resume|how much time|prevents injuries|guarantees? (?:safety|results)|completely safe|no risk of injury)\b/i.test(
              text,
            )
          ) {
            rejected = true;
            reply = "";
            queued = [];
            return retryConfirmedQuestion();
          }
          reply = text;
          raceSpeech();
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
        !direct &&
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
      // Rotate a three-minute session between turns, never mid-sentence.
      const renew = () => {
        if (ended || document.hidden || signal.aborted) return close();
        if (playing.size || (claimed && !received) || question) {
          renewTimer = window.setTimeout(renew, 1000);
          return;
        }
        disconnect();
        reset();
        void connect().catch(connectionFailed);
      };
      renewTimer = window.setTimeout(renew, 165000);
    };
  }
  signal.addEventListener("abort", close, { once: true });
  void connect().catch(connectionFailed);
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
      if (claimed && !received && frames) recoverTurn();
      reset();
      claimed = ready;
    },
    observe(data: ArrayBuffer) {
      if (!claimed || frames) return;
      let energy = 0;
      for (const n of new Int16Array(data)) energy += n * n;
      if (energy > 640 * 500 * 500) {
        if (quietPackets >= 6 && draft) {
          // Speech can resume after commit but before segmentSpeech closes
          // the clip. Cancel deferred replies as well as streamed audio.
          cancelAnswer?.();
          clearTimeout(deadline);
          silence();
          queued = [];
          draft = reply = question = "";
          received = started = false;
        }
        quietPackets = 0;
      } else quietPackets++;
      commit();
    },
    // A separately recognized count question may have been joined to the
    // previous turn by the agent. Prefer the tracker and silence stale audio.
    countRequest(text: string) {
      if (!claimed || (received && !question)) return;
      clearTimeout(deadline);
      silence();
      queued = [];
      question = reply = "";
      received = true;
      route(text);
    },
    active: () => claimed,
    // Keep collecting frames while a late transcript could still reveal a
    // thinking pause. A complete transcript can commit immediately as usual.
    thinking: () =>
      claimed &&
      !received &&
      (draft ? needsMoreSpeech(draft) : quietPackets < 20),
    finish(clip: ArrayBuffer[] | null) {
      if (!claimed) return false;
      if (!clip) {
        reset();
        return false;
      }
      frames = clip;
      commit();
      if (!received) {
        // Include time already spent waiting on recognition in this budget.
        const wait = quietPackets >= 20 && !draft ? 220 : 450;
        deadline = window.setTimeout(recoverTurn, wait);
      }
      return true;
    },
  };
}
