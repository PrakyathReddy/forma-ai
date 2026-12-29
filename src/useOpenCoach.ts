import { handGuidance, handInstruction } from "./handGuidance";
import { streamShubh } from "./fastSpeech";
import {
  generalConversation,
  liveQuestion,
  liveAnswer,
  isLookup,
  type Lookup,
} from "./liveQuestions.ts";
import {
  zoomRequest,
  conflictingZoom,
  cameraCandidate,
  validZoom,
  type ZoomAction,
} from "./cameraZoom";
import type { ZoomHandle } from "./useCameraZoom";
import { maxFrameGapMs } from "./tracker";
import { movementCheck } from "./movementCheck";
import { prompts } from "./voicePrompts";
import { currentVoice } from "./voicePreference.ts";
import { prepareClip } from "./countAudio";
import { useLayoutEffect, useRef, useState } from "react";
import { handWelcome } from "./handWelcome";
import { liveSetStream, needsMoreSpeech } from "./liveSetStream";
import { segmentSpeech } from "./openMic";
import { wavClip } from "./interruptGuard";
import {
  VoiceLimitError,
  prepareEncouragement,
  adjust,
  listen,
  quiet,
  speakAndWait,
  opening,
} from "./voice";
import { voiceCommand, retryQuestion } from "./voiceIntent";
import {
  trainerQuestion,
  handTimingQuestion,
  replayRequested,
} from "./trainer";
import { trainerCopy } from "./trainerCopy";
import { evidenceQuestion } from "./evidenceVoice";
import { handTestId, type Lang } from "./domain";
import { exercise, type Workout } from "./workout";
import type { CheckIn, Decision } from "./checkIn";

// Older browsers can still use the same AI through short reply windows.
export function supportsConversation() {
  return (
    typeof AudioWorkletNode !== "undefined" &&
    typeof AudioContext !== "undefined" &&
    "audioWorklet" in AudioContext.prototype
  );
}

type Options = {
  zoomHandle: ZoomHandle;
  active: boolean;
  encourage?: boolean;
  slower?: boolean;
  suppressCheck?: boolean;
  work: Workout;
  lang: Lang;
  observation: () => string | undefined;
  decide: (d: Decision) => void;
  handoff: (text: string, prepared?: CheckIn["prepared"]) => void;
};

// One local audio worklet per active set. Keep the mic open through replies
// so an interruption can cancel pending inference or playback immediately.
export function useOpenCoach(options: Options) {
  const { active, lang, work } = options;
  const latest = useRef(options);
  latest.current = options;
  const introduced = useRef("");
  const [activity, touch] = useState(0);
  const [status, display] = useState("");
  const onCount = useRef<
    ((left: number, signal: AbortSignal) => void) | undefined
  >(undefined);
  const observe = useRef<((neutral: boolean) => void) | undefined>(undefined);
  const speakingAllowed = useRef<(() => boolean) | undefined>(undefined);
  const lastCamera = useRef(work.camera);
  const move = exercise(work).id;
  // Start downloading only the selected public welcome while the camera
  // warms up. Never request media or synthesize speech from this effect.
  const voice = currentVoice();
  const welcomeClip = useRef<Promise<Blob | undefined> | undefined>(undefined);
  useLayoutEffect(() => {
    if (move !== handTestId) return;
    const job = new AbortController();
    welcomeClip.current = prepareClip(
      handWelcome[lang],
      lang,
      AbortSignal.any([job.signal, AbortSignal.timeout(4000)]),
    ).catch(() => undefined);
    return () => {
      job.abort();
      welcomeClip.current = undefined;
    };
  }, [move, lang, voice]);
  const left = exercise(work).reps - work.count;
  useLayoutEffect(() => {
    const counted = work.camera === lastCamera.current + 1;
    lastCamera.current = work.camera;
    if (
      !active ||
      !counted ||
      !work.count ||
      left < 1 ||
      options.slower ||
      options.encourage === false
    )
      return;
    const job = new AbortController();
    onCount.current?.(left, job.signal);
    return () => job.abort();
  }, [
    active,
    work.camera,
    work.count,
    left,
    work.id,
    work.index,
    move,
    lang,
    options.slower,
    options.encourage,
  ]);
  useLayoutEffect(() => {
    let available = false;
    function set(line: string) {
      available = line === "Listening";
      display(line);
    }
    if (!active || document.hidden) {
      set("");
      return;
    }
    let closed = false,
      mic: MediaStream | undefined,
      audio: AudioContext | undefined,
      node: AudioWorkletNode | undefined;
    // A newer utterance can cancel an answer, but a previous stop or
    // mute still has to be heard while its transcript is in flight.
    const lifetime = new AbortController();
    let request: AbortController | undefined;
    let live: ReturnType<typeof liveSetStream> | undefined;
    const recent: [string, string][] = [];
    let lastAnswer: string | undefined;
    let lastTopic: Lookup | undefined;
    let hasAgentContext = false;
    function remember(text: string, line: string) {
      hasAgentContext = false;
      lastAnswer = line;
      lastTopic = undefined;
      recent.push([text, line]);
      if (recent.length > 3) recent.shift();
    }
    function readWorkout(query: Lookup) {
      const { work, observation } = latest.current;
      const line = liveAnswer(
        query,
        work,
        lang,
        query === "form" ? observation() : undefined,
        lastAnswer,
      );
      if (line && query !== "repeatReply") {
        lastAnswer = line;
        lastTopic = query;
      }
      return line;
    }
    // Preload only public stock lines. Never send a predicted lookup or a
    // transcript to the planner before the speaker finishes.
    const prepared = new Map<string, Promise<Blob | undefined>>();
    function warm(line: string) {
      if (prepared.has(line)) return;
      const clip = prepareClip(
        line,
        lang,
        AbortSignal.any([lifetime.signal, AbortSignal.timeout(5000)]),
      ).catch(() => {
        prepared.delete(line);
        return undefined;
      });
      prepared.set(line, clip);
    }
    function anticipate(text?: string) {
      if (closed || document.hidden) return;
      const { work } = latest.current;
      const query = text
        ? trainerQuestion(text, lang) === "count"
          ? "remaining"
          : liveQuestion(text)
        : undefined;
      for (const kind of ["remaining", "completed", "next"] as const) {
        if (text && query !== kind) continue;
        const line = liveAnswer(kind, work, lang);
        if (line) warm(line);
      }
    }
    async function warmLookup(query: Lookup, line: string) {
      if (!["remaining", "completed", "next"].includes(query)) return;
      warm(line);
      return Promise.race([
        prepared.get(line),
        new Promise<undefined>((resolve) => window.setTimeout(resolve, 280)),
      ]);
    }
    let offerUntil = 0;
    const respondsToOffer = (text: string) =>
      Date.now() < offerUntil &&
      /^(?:sure|sure thing|yes(?:,)? (?:a break|take a break)|i['’]?m good|no thanks)[.!]?$/i.test(
        text.trim(),
      );
    let checkJob: AbortController | undefined;
    let lostTimer: number | undefined;
    function cancelCheck() {
      offerUntil = 0;
      checkJob?.abort();
      checkJob = undefined;
      clearTimeout(lostTimer);
    }
    function close() {
      if (closed) return;
      closed = true;
      speakingAllowed.current = undefined;
      onCount.current = undefined;
      observe.current = undefined;
      cancelCheck();
      lifetime.abort();
      request?.abort();
      node?.port.close();
      node?.disconnect();
      mic?.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      void audio?.close().catch(() => {});
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", close);
    }
    function hidden() {
      if (document.hidden) close();
    }
    function unavailable(error?: unknown) {
      if (closed) return;
      close();
      latest.current.decide({
        kind: "pause",
        off: true,
        message:
          error instanceof VoiceLimitError
            ? "Voice request limit reached. Mic and camera off. Try again later or use camera only."
            : error instanceof DOMException && error.name === "NotAllowedError"
              ? "Microphone access blocked. Allow microphone access for Forma in site settings, then retry."
              : "Conversation interrupted. Mic off. Your set is paused.",
      });
    }
    function transcribe(frames: ArrayBuffer[], signal: AbortSignal) {
      return listen(
        wavClip(frames),
        AbortSignal.any([lifetime.signal, signal, AbortSignal.timeout(8000)]),
      );
    }
    let lastZoom: { action: ZoomAction; at: number } | undefined;
    function zoomIntent(text: string) {
      return zoomRequest(
        text,
        lastZoom && performance.now() - lastZoom.at < 8000
          ? lastZoom.action
          : undefined,
      );
    }
    function applyZoom(action: ZoomAction) {
      const control = latest.current.zoomHandle.current;
      if (control) {
        control(action);
        lastZoom = { action, at: performance.now() };
      }
      set("Listening");
    }
    function planReply(text: string, signal: AbortSignal) {
      return adjust(
        text,
        lang,
        move,
        latest.current.work.limits,
        AbortSignal.any([signal, lifetime.signal, AbortSignal.timeout(13000)]),
        true,
        lastTopic
          ? [
              ...recent.slice(-2),
              ["Workout question", "Local lookup: " + lastTopic] as [
                string,
                string,
              ],
            ]
          : recent,
        true,
        cameraCandidate(text),
      );
    }
    // The stream can finalize text before the local silence gate closes.
    // Overlap the slow interpreter only for non-streamed, complete turns.
    // A revision must match exactly or this work cannot be consumed.
    let speculative:
      | {
          text: string;
          ac: AbortController;
          reply: Promise<Awaited<ReturnType<typeof planReply>> | undefined>;
        }
      | undefined;
    function discardPreview() {
      speculative?.ac.abort();
      speculative = undefined;
    }
    function previewText(text: string) {
      discardPreview();
      anticipate(text);
      if (
        closed ||
        document.hidden ||
        needsMoreSpeech(text) ||
        (currentVoice() === "Shubh" &&
          generalConversation(text, hasAgentContext)) ||
        voiceCommand(text) ||
        respondsToOffer(text) ||
        liveQuestion(text) ||
        trainerQuestion(text, lang) ||
        zoomIntent(text) ||
        conflictingZoom(text) ||
        evidenceQuestion(text) ||
        replayRequested(text) ||
        handGuidance(move, text, lang) ||
        (move === handTestId && handTimingQuestion(text))
      )
        return;
      const ac = new AbortController();
      speculative = {
        text,
        ac,
        reply: planReply(text, ac.signal).catch(() => undefined),
      };
    }
    // Prepare the response during the remaining quiet window. No decisions,
    // history writes or playback until the full turn has been confirmed.
    async function recognize(
      candidateFrames: ArrayBuffer[],
      signal: AbortSignal,
    ) {
      const text = (await transcribe(candidateFrames, signal)).trim();
      if (
        signal.aborted ||
        closed ||
        text.length > 550 ||
        !/[?？]$|^(?:what|why|where|when|who|how|can you|could you)\b/iu.test(
          text,
        ) ||
        liveQuestion(text) ||
        zoomIntent(text) ||
        respondsToOffer(text) ||
        voiceCommand(text) ||
        trainerQuestion(text, lang) ||
        handGuidance(move, text, lang) ||
        (move === handTestId && handTimingQuestion(text)) ||
        evidenceQuestion(text) ||
        replayRequested(text)
      )
        return { text };
      const reply = planReply(text, signal).catch(() => undefined);
      return { text, reply };
    }
    let pending:
      | {
          ac: AbortController;
          result: Promise<Awaited<ReturnType<typeof recognize>> | undefined>;
        }
      | undefined;
    function preview(frames: ArrayBuffer[]) {
      const ac = new AbortController();
      pending = {
        ac,
        result: recognize(frames, ac.signal).catch(() => undefined),
      };
      return () => {
        ac.abort();
        pending = undefined;
      };
    }
    // A failed request is not a lost microphone. Keep counting and let
    // the next utterance interrupt this clarification like any other reply.
    async function clarify(ac: AbortController) {
      if (closed || document.hidden || ac.signal.aborted) return;
      const line = retryQuestion[lang];
      set(line);
      lastReply = Date.now();
      try {
        await speakAndWait(line, lang, ac.signal, 1800);
        if (!closed && !ac.signal.aborted) set("Listening");
      } catch {
        if (!closed && !ac.signal.aborted) set(line);
      }
    }
    let onset = 0;
    async function answer(frames: ArrayBuffer[] | null, transcript?: string) {
      if (closed) return;
      hasAgentContext = false;
      if (!frames) {
        await clarify((request = new AbortController()));
        return;
      }
      const started = onset;
      const early = pending;
      pending = undefined;
      const exact =
        transcript && speculative?.text === transcript
          ? speculative
          : undefined;
      if (!exact) discardPreview();
      speculative = undefined;
      const ac = (request = exact?.ac ?? early?.ac ?? new AbortController());
      try {
        set("Listening…");
        const candidate = await early?.result;
        const text =
          transcript ??
          candidate?.text ??
          (await transcribe(frames, lifetime.signal)).trim();
        if (closed || document.hidden) return;
        if (!transcript && text) touch((n) => n + 1);
        const command = voiceCommand(text);
        const { decide, handoff, work, observation } = latest.current;
        const offered = Date.now() < offerUntil;
        const yes =
          command === "accept" ||
          command === "rest" ||
          (respondsToOffer(text) && /^(sure|yes)/i.test(text.trim()));
        if (offered) cancelCheck();
        if (command === "stop") {
          close();
          decide({ kind: "stop" });
          return;
        }
        if (command === "mute" || command === "pause") {
          close();
          decide({
            kind: "pause",
            mute: command === "mute",
            message: "Paused. Mic off.",
          });
          return;
        }
        if (ac.signal.aborted) return;
        const zoom = zoomIntent(text);
        lastZoom = undefined;
        if (!command && zoom) return applyZoom(zoom);
        if (!command && conflictingZoom(text)) return await clarify(ac);
        if (
          offered &&
          yes &&
          (work.deadline === undefined || work.deadline - Date.now() >= 31000)
        ) {
          close();
          decide({ kind: "continue", next: { ...work, rest: 30 } });
          return;
        }
        if (offered && /^i['’]?m good[.!]?$/i.test(text.trim())) {
          set("Listening");
          return;
        }
        if (!text || text.length > 550 || command === "uncertain") {
          await clarify(ac);
          return;
        }
        const c = trainerCopy(lang);
        const query = liveQuestion(text);
        const question =
          query === "remaining" ? "count" : trainerQuestion(text, lang);
        let line: string | undefined;
        let audioReply: string | Blob | undefined;
        if (
          command === "rest" ||
          query === "why" ||
          query === "progress" ||
          query === "replay" ||
          replayRequested(text) ||
          evidenceQuestion(text)
        ) {
          close();
          handoff(text);
          return;
        }
        if (command === "repeat" && lastAnswer) {
          set(lastAnswer);
          await speakAndWait(lastAnswer, lang, ac.signal);
          if (!closed && !ac.signal.aborted) set("Listening");
          return;
        }
        const guidance =
          command === "resume" && move === handTestId
            ? handInstruction(lang)
            : !command
              ? handGuidance(move, text, lang)
              : undefined;
        if (command && !guidance) {
          set("Listening");
          return;
        }
        let lookup: Lookup | undefined = query;
        if (guidance) {
          lookup = undefined;
          line = guidance;
          remember(text, line);
        } else if (question === "count") {
          lookup = "remaining";
          line = c.remaining(exercise(work).reps - work.count);
        } else if (
          question === "form" ||
          (move === handTestId && handTimingQuestion(text))
        )
          line = observation() ?? c.unseen;
        else if (query) line = readWorkout(query);
        else {
          set("Thinking…");
          const prepared = await (exact?.reply ?? candidate?.reply);
          if (closed || ac.signal.aborted || document.hidden) return;
          const reply = prepared ?? (await planReply(text, ac.signal));
          if (closed || ac.signal.aborted || document.hidden) return;
          if (reply.kind === "stop") {
            close();
            decide({ kind: "stop" });
            return;
          }
          if (reply.kind === "camera") {
            if (cameraCandidate(text) && validZoom(reply.zoom))
              return applyZoom(reply.zoom);
            return await clarify(ac);
          }
          if (reply.kind === "clarify") return await clarify(ac);
          if (reply.kind === "lookup") {
            if (!isLookup(reply.query)) return await clarify(ac);
            if (["why", "progress", "replay"].includes(reply.query)) {
              close();
              latest.current.handoff(text, { result: reply, started });
              return;
            }
            lookup = reply.query;
            line = readWorkout(reply.query);
          } else if (reply.kind === "answer") {
            line = reply.reply;
            audioReply = reply.audio;
            remember(text, line);
          } else if (reply.kind === "observation")
            line = latest.current.observation() ?? c.unseen;
          else {
            close();
            latest.current.handoff(text, { result: reply, started });
            return;
          }
        }
        if (!line) return await clarify(ac);
        if (
          transcript &&
          lookup &&
          ["remaining", "completed", "next"].includes(lookup)
        ) {
          const clip = await warmLookup(lookup, line);
          if (closed || ac.signal.aborted || document.hidden) return;
          const updated = readWorkout(lookup);
          if (!updated) return await clarify(ac);
          audioReply = updated === line ? clip : undefined;
          line = updated;
        }
        if (
          question ||
          (!query && move === handTestId && handTimingQuestion(text))
        ) {
          lastAnswer = line;
          lastTopic = question === "count" ? "remaining" : "form";
        }
        lastReply = Date.now();
        set(line);
        await speakAndWait(line, lang, ac.signal, undefined, audioReply);
        if (!closed && !ac.signal.aborted) set("Listening");
      } catch (e) {
        if (!closed && !ac.signal.aborted) {
          if (e instanceof VoiceLimitError) return unavailable(e);
          if (e instanceof Error && e.name === "AbortError") set("Listening");
          else await clarify(ac);
        }
      }
    }
    function mayStream(text: string) {
      // A generated voice never reports a measurement or changes a set.
      return !(
        // The live agent streams Shubh only. Keep streaming recognition,
        // but synthesize other voices via the same contextual answer path.
        currentVoice() !== "Shubh" ||
        liveQuestion(text) ||
        // Keep obvious general knowledge turns on the low-latency audio
        // stream. Contextual turns and unfamiliar requests get the full
        // interpreter so a paraphrase cannot bypass workout controls.
        !generalConversation(text, hasAgentContext) ||
        zoomIntent(text) ||
        conflictingZoom(text) ||
        cameraCandidate(text) ||
        respondsToOffer(text) ||
        voiceCommand(text) ||
        trainerQuestion(text, lang) ||
        handGuidance(move, text, lang) ||
        (move === handTestId && handTimingQuestion(text)) ||
        replayRequested(text) ||
        evidenceQuestion(text) ||
        /\b(?:skip|rest|break|tired|instead|change|swap|avoid|no jumping|easier|harder|seconds?|minutes?|reps? left|my form|my last|did I|am I doing|have I)\b|నిమిష|విరామ|मिनट|सेकंड/iu.test(
          text,
        )
      );
    }
    function route(text: string) {
      if (closed || document.hidden) return false;
      touch((n) => n + 1);
      if (!mayStream(text)) {
        hasAgentContext = false;
        void answer([], text);
        return false;
      }
      hasAgentContext = false;
      discardPreview();
      lastZoom = undefined;
      return true;
    }
    // During barge-in the remote transcript may concatenate two turns or
    // omit a stop. Only accept halt commands and exact count questions here.
    let guard:
      | { cancel: AbortController; text: Promise<string | undefined> }
      | undefined;
    let lastReply = 0;
    let interrupted = false;
    function prepare(frames: ArrayBuffer[]) {
      if (!live?.active()) return preview(frames);
      if (!interrupted || frames.length > 125) return () => {};
      const cancel = new AbortController();
      guard = {
        cancel,
        text: transcribe(frames, cancel.signal).catch(() => undefined),
      };
      return () => {
        cancel.abort();
        guard = undefined;
      };
    }
    function recheck(frames: ArrayBuffer[] | null) {
      const early = guard;
      guard = undefined;
      if (!frames || !interrupted || frames.length > 125 || !live?.active()) {
        early?.cancel.abort();
        return;
      }
      const turnOnset = onset;
      void (early?.text ?? transcribe(frames, lifetime.signal))
        .then((text) => {
          if (closed || !text) return;
          const command = voiceCommand(text);
          if (command === "stop" || command === "mute" || command === "pause")
            route(text);
          else if (
            turnOnset === onset &&
            trainerQuestion(text, lang) === "count"
          )
            live?.countRequest(text);
        })
        .catch(() => {});
    }
    const push = segmentSpeech(
      () => {
        interrupted = Date.now() - lastReply < 8000;
        discardPreview();
        live?.begin();
        onset = Date.now() - 120;
        request?.abort();
        quiet();
        set("Listening…");
      },
      (frames) => {
        recheck(frames);
        if (!live?.finish(frames)) void answer(frames);
      },
      prepare,
      () => live?.thinking() ?? false,
    );
    async function start() {
      set("Opening microphone…");
      audio = new AudioContext({
        sampleRate: 16000,
        latencyHint: "interactive",
      });
      await audio.resume();
      if (closed) return;
      await audio.audioWorklet.addModule(
        new URL("./VoiceAgentPCM.js?no-inline", import.meta.url),
      );
      if (closed) return;
      if (audio.sampleRate !== 16000) throw Error();
      mic = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (closed) {
        mic.getTracks().forEach((t) => t.stop());
        return;
      }
      const track = mic.getAudioTracks()[0];
      if (track?.readyState !== "live") throw Error();
      track.onended = unavailable;
      node = new AudioWorkletNode(audio, "forma-voice-pcm", {
        processorOptions: { live: true },
        channelCount: 1,
        channelCountMode: "explicit",
      });
      node.onprocessorerror = unavailable;
      live = liveSetStream(
        audio,
        lang,
        move,
        lifetime.signal,
        route,
        (frames, text) => void answer(frames, text),
        set,
        (text, line) => {
          lastReply = Date.now();
          remember(text, line);
          hasAgentContext = true;
        },
        previewText,
        () => {
          hasAgentContext = false;
          anticipate();
        },
        () => {
          discardPreview();
          request?.abort();
          quiet();
          set("Listening…");
        },
        streamShubh,
        mayStream,
        unavailable,
      );
      // Send 8 ms frames directly. The local fallback detector still uses 40 ms.
      const packet = new Uint8Array(1280);
      let filled = 0;
      node.port.onmessage = ({ data }) => {
        if (closed || document.hidden) return;
        live?.push(data);
        const bytes = new Uint8Array(data);
        const take = Math.min(bytes.length, packet.length - filled);
        packet.set(bytes.subarray(0, take), filled);
        filled += take;
        if (filled === packet.length) {
          const frame = packet.slice().buffer;
          push(frame);
          live?.observe(frame);
          packet.set(bytes.subarray(take));
          filled = bytes.length - take;
        }
      };
      audio.createMediaStreamSource(mic).connect(node);
      node.connect(audio.destination);
      set("Listening");
      const {
        prepare: warmPraise,
        take,
        question,
        busy,
      } = prepareEncouragement(
        lang,
        exercise(work).reps - work.count,
        lifetime.signal,
      );
      // Opening a hand test should only require the live voice connection.
      // Generate optional interjections once the first rep shows activity.
      if (move !== handTestId) warmPraise();
      speakingAllowed.current = () => available && !closed;
      const check = movementCheck(work.count);
      let previousFrame = -Infinity;
      observe.current = (neutral) => {
        const now = performance.now();
        const { work, slower, suppressCheck } = latest.current;
        if (
          checkJob &&
          (!neutral ||
            now - previousFrame > maxFrameGapMs ||
            suppressCheck ||
            (offerUntil > 0 && Date.now() >= offerUntil))
        )
          cancelCheck();
        previousFrame = now;
        if (checkJob) {
          clearTimeout(lostTimer);
          lostTimer = window.setTimeout(cancelCheck, maxFrameGapMs);
        }
        const reason = check(
          now,
          neutral,
          work.count,
          !!slower,
          !suppressCheck &&
            !document.hidden &&
            available &&
            !busy() &&
            Date.now() - lastReply >= 3500 &&
            Date.now() - onset >= 1800 &&
            (work.deadline === undefined || work.deadline - Date.now() > 33000),
        );
        if (!reason) return;
        const words = prompts(lang);
        const line =
          (reason === "slower" ? words.pace + " " : "") +
          (question() ?? words.rest);
        const job = (checkJob = new AbortController());
        lostTimer = window.setTimeout(cancelCheck, maxFrameGapMs);
        lastReply = Date.now();
        void speakAndWait(line, lang, job.signal, 1500, undefined, () => {
          display(line);
          offerUntil = Date.now() + 9500;
        })
          .catch(() => {})
          .finally(() => {
            if (!closed && available) display("Listening");
            if (checkJob === job && !offerUntil) cancelCheck();
          });
      };
      onCount.current = (remaining, signal) => {
        warmPraise();
        // Let the new rep's corrective coaching take priority. Skip any
        // missed opportunity instead of queuing speech behind a conversation.
        const timer = setTimeout(() => {
          if (
            closed ||
            signal.aborted ||
            document.hidden ||
            !available ||
            Date.now() - lastReply < 3500 ||
            Date.now() - onset < 1800
          )
            return;
          const clip = take(remaining);
          if (!clip) return;
          lastReply = Date.now();
          display(clip.line);
          // A nonnumeric acknowledgement can finish over the next rep.
          // A count must stop the instant that count is stale.
          const playback = remaining <= 2 ? signal : lifetime.signal;
          void speakAndWait(clip.line, lang, playback, 320, clip.audio)
            .catch(() => {})
            .finally(() => {
              if (!closed && available) display("Listening");
            });
        }, 120);
        signal.addEventListener("abort", () => clearTimeout(timer), {
          once: true,
        });
      };
      const key = work.id + "-" + work.index + "-" + move;
      if (introduced.current === key || work.count || work.banked) return;
      introduced.current = key;
      const intro = (request = new AbortController());
      try {
        const line =
          move === handTestId
            ? handWelcome[lang]
            : await opening(
                move,
                lang,
                AbortSignal.any([intro.signal, AbortSignal.timeout(2600)]),
              );
        if (
          !line ||
          closed ||
          intro.signal.aborted ||
          latest.current.work.count
        )
          return;
        lastAnswer = line;
        lastReply = Date.now();
        const welcome =
          move === handTestId ? await welcomeClip.current : undefined;
        if (closed || intro.signal.aborted || latest.current.work.count) return;
        await speakAndWait(line, lang, intro.signal, 1600, welcome);
      } catch {
        /* A late introduction must never block listening. */
      }
    }
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", close);
    void start().catch(unavailable);
    return close;
  }, [active, lang, move, work.id, work.index]);
  return {
    conversation: active ? status : "",
    activity,
    canPrompt: () => !active || !!speakingAllowed.current?.(),
    observeMotion: (neutral: boolean) => observe.current?.(neutral),
  };
}
