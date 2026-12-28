import { useLayoutEffect, useRef, useState } from "react";
import { AudioLines, Mic, MicOff } from "lucide-react";
import { htmlLang, moves } from "./domain";
import { evidencePrompts } from "./evidenceVoice";
import { exercise } from "./workout";
import {
  streamConversation,
  type LivePhase,
  type VoiceAgentProps,
} from "./VoiceAgentStream";
export { voiceAgentReady } from "./VoiceAgentStream";

export function VoiceAgent(props: VoiceAgentProps) {
  const { work, check } = props;
  const [phase, setPhase] = useState<LivePhase>("connecting");
  const [heard, setHeard] = useState("");
  const [reply, setReply] = useState("");
  const [seconds, setSeconds] = useState(60);
  const root = useRef<HTMLElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const job = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    const ac = (job.current = new AbortController());
    const end = Math.min(Date.now() + 60000, work.deadline ?? Infinity);
    const tick = window.setInterval(
      () => setSeconds(Math.max(0, Math.ceil((end - Date.now()) / 1000))),
      500,
    );
    root.current?.scrollIntoView({ block: "nearest" });
    streamConversation(
      {
        work,
        check,
        decide: (r) => latest.current.decide(r),
        fallback: (q) => latest.current.fallback(q),
      },
      ac.signal,
      setPhase,
      (role, text) => {
        if (role === "bot") setReply(text);
        else {
          setHeard(text);
          setReply("");
        }
      },
    );
    return () => {
      ac.abort();
      window.clearInterval(tick);
    };
  }, [work, check]);
  const recording = phase === "listening" || phase === "speaking";
  return (
    <section
      className="panel player voice-check"
      data-phase={recording ? "listening" : phase}
      ref={root}
      aria-label="Live coach conversation"
    >
      <div className="row">
        <b className="eyebrow">LIVE COACH · PAUSED</b>
        <small>
          {work.count} of {exercise(work).reps} reps
        </small>
      </div>
      <div className="voice-status">
        {phase === "speaking" ? <AudioLines /> : <Mic />}
        <b role="status">
          {phase === "speaking"
            ? "Mic on · Interrupt any time"
            : phase === "listening"
              ? "Mic on · Listening"
              : phase === "opening"
                ? "Opening mic…"
                : "Connecting…"}
        </b>
        <span>{seconds}s</span>
      </div>
      <h2 lang={reply ? htmlLang(check.lang) : "en"}>
        {reply || moves[exercise(work).id]?.name}
      </h2>
      {heard && (
        <p lang={htmlLang(check.lang)} className="heard">
          <b>You</b> {heard}
        </p>
      )}
      <p className="trainer-questions">
        {check.evidence && check.evidence.status !== "unavailable" && (
          <span lang={htmlLang(check.lang)}>
            “{evidencePrompts(check.lang).why}”
            {check.evidence.status !== "pending" &&
              " · “" + evidencePrompts(check.lang).progress + "”"}
            <br />
          </span>
        )}
        Say “resume” to continue or “stop” to finish.
      </p>
      <button
        className="secondary"
        onClick={() => {
          job.current?.abort();
          props.decide({
            kind: "pause",
            mute: true,
            message: "Voice and hands-free replies are off.",
          });
        }}
      >
        <MicOff size={16} /> Turn off mic and voice
      </button>
      <button
        className="link"
        onClick={() => {
          job.current?.abort();
          props.fallback();
        }}
      >
        Use a standard check-in
      </button>
      <small>
        Sarvam Voice Agents receives microphone audio and the exercise name.
        Counting stays paused during the conversation.
      </small>
    </section>
  );
}
