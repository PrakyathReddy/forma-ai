import { useLayoutEffect, useRef, useState } from "react";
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
    let onset = 0;
    async function answer(frames: ArrayBuffer[] | null) {
      if (closed) return;
      if (!frames) {
        set("That was too long. Try a shorter question.");
        return;
      }
      const started = onset;
      const ac = (request = new AbortController());
      const signal = AbortSignal.any([ac.signal, AbortSignal.timeout(13000)]);
      try {
        set("Listening…");
        const text = (
          await listen(
            wavClip(frames),
            AbortSignal.any([lifetime.signal, AbortSignal.timeout(8000)]),
          )
        ).trim();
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
          const reply = await adjust(
            text,
            lang,
            move,
            work.limits,
            signal,
            true,
            recent,
          );
          if (closed || ac.signal.aborted || document.hidden) return;
          if (reply.kind === "stop") {
            close();
            decide({ kind: "stop" });
            return;
          }
          if (reply.kind === "answer") {
            line = reply.reply;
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
        await speakAndWait(line, lang, ac.signal);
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
        const line = await opening(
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
