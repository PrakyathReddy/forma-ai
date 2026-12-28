import { useLayoutEffect, useRef, useState } from "react";
import { handWelcome } from "./handWelcome";
import { segmentSpeech } from "./openMic";
import { wavClip } from "./interruptGuard";
import { adjust, listen, quiet, speakAndWait, opening } from "./voice";
import { voiceCommand } from "./voiceIntent";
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
  active: boolean;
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
  const [status, set] = useState("");
  const move = exercise(work).id;
  useLayoutEffect(() => {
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
    const recent: [string, string][] = [];
    function close() {
      if (closed) return;
      closed = true;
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
    function unavailable() {
      if (closed) return;
      close();
      latest.current.decide({
        kind: "pause",
        off: true,
        message: "Conversation interrupted. Mic off. Your set is paused.",
      });
    }
    function transcribe(frames: ArrayBuffer[], signal: AbortSignal) {
      return listen(
        wavClip(frames),
        AbortSignal.any([lifetime.signal, signal, AbortSignal.timeout(8000)]),
      );
    }
    function planReply(text: string, signal: AbortSignal) {
      return adjust(
        text,
        lang,
        move,
        latest.current.work.limits,
        AbortSignal.any([signal, lifetime.signal, AbortSignal.timeout(13000)]),
        true,
        recent,
        true,
      );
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
        voiceCommand(text) ||
        trainerQuestion(text, lang) ||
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
    let onset = 0;
    async function answer(frames: ArrayBuffer[] | null) {
      if (closed) return;
      if (!frames) {
        set("That was too long. Try a shorter question.");
        return;
      }
      const started = onset;
      const early = pending;
      pending = undefined;
      const ac = (request = early?.ac ?? new AbortController());
      try {
        set("Listening…");
        const candidate = await early?.result;
        const text =
          candidate?.text ?? (await transcribe(frames, lifetime.signal)).trim();
        if (closed || document.hidden) return;
        const command = voiceCommand(text);
        const { decide, handoff, work, observation } = latest.current;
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
        if (!text || text.length > 550 || command === "uncertain") {
          set("Try that again");
          return;
        }
        const c = trainerCopy(lang);
        const question = trainerQuestion(text, lang);
        let line: string | undefined;
        let audioReply: string | undefined;
        if (
          command === "rest" ||
          replayRequested(text) ||
          evidenceQuestion(text)
        ) {
          close();
          handoff(text);
          return;
        }
        if (command) {
          set("Listening");
          return;
        }
        if (question === "count")
          line = c.remaining(exercise(work).reps - work.count);
        else if (
          question === "form" ||
          (move === handTestId && handTimingQuestion(text))
        )
          line = observation() ?? c.unseen;
        else {
          set("Thinking…");
          const prepared = await candidate?.reply;
          if (closed || ac.signal.aborted || document.hidden) return;
          const reply = prepared ?? (await planReply(text, ac.signal));
          if (closed || ac.signal.aborted || document.hidden) return;
          if (reply.kind === "stop") {
            close();
            decide({ kind: "stop" });
            return;
          }
          if (reply.kind === "answer") {
            line = reply.reply;
            audioReply = reply.audio;
            recent.push([text, line]);
            if (recent.length > 3) recent.shift();
          } else if (reply.kind === "observation")
            line = latest.current.observation() ?? c.unseen;
          else {
            close();
            latest.current.handoff(text, { result: reply, started });
            return;
          }
        }
        if (!line) return;
        set(line);
        await speakAndWait(line, lang, ac.signal, undefined, audioReply);
        if (!closed && !ac.signal.aborted) set("Listening");
      } catch (e) {
        if (!closed && !ac.signal.aborted) {
          if (e instanceof Error && e.name === "AbortError") set("Listening");
          else unavailable();
        }
      }
    }
    const push = segmentSpeech(
      () => {
        onset = Date.now() - 120;
        request?.abort();
        quiet();
        set("Listening…");
      },
      (frames) => void answer(frames),
      preview,
    );
    async function start() {
      set("Opening microphone…");
      audio = new AudioContext({ sampleRate: 16000 });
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
        channelCount: 1,
        channelCountMode: "explicit",
      });
      node.onprocessorerror = unavailable;
      node.port.onmessage = ({ data }) => {
        if (!closed && !document.hidden) push(data);
      };
      audio.createMediaStreamSource(mic).connect(node);
      node.connect(audio.destination);
      set("Listening");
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
        await speakAndWait(line, lang, intro.signal, 1600);
      } catch {
        /* A late introduction must never block listening. */
      }
    }
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", close);
    void start().catch(unavailable);
    return close;
  }, [active, lang, move, work.id, work.index]);
  return active ? status : "";
}
