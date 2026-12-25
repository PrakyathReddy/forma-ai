import { useEffect, useState, useRef } from "react";
import {
  ArrowUp,
  AudioLines,
  Mic,
  Square,
  Volume2,
  X,
  LoaderCircle,
  Check,
} from "lucide-react";
import { ask, listen, quiet, speak } from "./voice";
import { moves, minutes, type Lang, type Plan } from "./domain";
const bars = Array.from({ length: 68 }, (_, i) =>
  Math.round(
    5 + (Math.sin(i * 1.45) ** 2 * 46 + 12) * (Math.sin(i * 0.137) ** 2 + 0.08),
  ),
);
export function Coach({
  plan,
  lang,
  voice,
  apply,
}: {
  plan: Plan;
  lang: Lang;
  voice: boolean;
  apply: (p: Plan) => void;
}) {
  const [text, setText] = useState(""),
    [answer, setAnswer] = useState(""),
    [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [proposal, setProposal] = useState<Plan | null>(null);
  const [recording, setRecording] = useState(false);
  const rec = useRef<MediaRecorder | null>(null),
    alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
      if (rec.current) {
        rec.current.onstop = null;
        rec.current.stream.getTracks().forEach((t) => t.stop());
      }
      quiet();
    },
    [],
  );
  const play = (s: string) =>
    speak(s, lang).catch(() =>
      setError("Audio unavailable. Try replaying the answer."),
    );
  function reset() {
    setProposal(null);
    setAnswer("");
    setError("");
    setQuestion("");
    quiet();
  }
  async function request(input: string) {
    if (!input.trim() || !alive.current) return;
    reset();
    setQuestion(input);
    setBusy("Building your answer…");
    try {
      const data = await ask(input, plan, lang);
      if (!alive.current) return;
      setAnswer(data.reply);
      setProposal(data.plan);
      setText("");
      if (voice) void play(data.reply);
    } catch (e) {
      setError((e as Error).message);
      setText(input);
    } finally {
      setBusy("");
    }
  }
  async function toggle() {
    if (rec.current?.state === "recording") {
      rec.current.stop();
      return;
    }
    reset();
    setBusy("Opening microphone…");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const r = (rec.current = new MediaRecorder(stream)),
        parts: Blob[] = [];
      r.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      r.onstop = async () => {
        r.stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        setBusy("Listening back…");
        try {
          const q = await listen(
            new Blob(parts, { type: r.mimeType || parts[0]?.type }),
          );
          if (!q) throw Error("I missed that. Try again or type below.");
          await request(q);
        } catch (e) {
          setError((e as Error).message);
          setBusy("");
        }
      };
      r.start();
      setRecording(true);
      setTimeout(() => {
        if (r.state === "recording") r.stop();
      }, 22000);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      setError("Microphone unavailable. Check permissions or type below.");
    }
    setBusy("");
  }
  return (
    <aside className="panel coach">
      <div className="row">
        <h2>
          <AudioLines className="accent" size={24} />
          Forma coach
        </h2>
        {answer ? (
          <button className="icon" onClick={reset} aria-label="Clear reply">
            <X />
          </button>
        ) : (
          <small className="by">Powered by Sarvam</small>
        )}
      </div>
      {answer ? (
        <section className="reply" aria-live="polite">
          <small>{question}</small>
          <p>
            {answer}{" "}
            <button
              aria-label="Play reply"
              onClick={() => play(answer)}
              className="inline"
            >
              <Volume2 size={17} />
            </button>
          </p>
          {proposal && (
            <>
              <strong>
                {proposal.title} · ~{minutes(proposal)} min
              </strong>
              <div className="tiny">
                {proposal.items
                  .map((x) => moves[x.id].name + " × " + x.reps)
                  .join(" · ")}{" "}
                · {proposal.rounds} round{proposal.rounds > 1 ? "s" : ""}
              </div>
              <button
                className="primary compact"
                onClick={() => {
                  apply(proposal);
                  reset();
                }}
              >
                <Check size={16} />
                Use this workout
              </button>
            </>
          )}
        </section>
      ) : (
        <div className="talk">
          <div className={"wave " + (recording || busy ? "live" : "")}>
            <div aria-hidden>
              {bars.map((height, i) => (
                <i
                  key={i}
                  style={{ height, animationDelay: -i * 0.122 + "s" }}
                />
              ))}
            </div>
            <button
              className="mic"
              aria-label={recording ? "Stop recording" : "Talk to Forma"}
              onClick={toggle}
              disabled={!!busy}
            >
              {recording ? (
                <Square fill="currentColor" />
              ) : busy ? (
                <LoaderCircle className="spin" />
              ) : (
                <Mic size={28} />
              )}
            </button>
          </div>
          <h3 aria-live="polite">
            {recording ? "Listening… tap to send" : busy || "Tap to speak"}
          </h3>
          <p>
            {recording
              ? "Up to 22 seconds · Audio sent to Sarvam"
              : busy
                ? question
                : "“Give me a 10-minute workout”"}
          </p>
        </div>
      )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      <form
        className="ask"
        onSubmit={(e) => {
          e.preventDefault();
          request(text);
        }}
      >
        <input
          aria-label="Ask Forma"
          placeholder="Ask your coach…"
          disabled={recording || !!busy}
          value={text}
          maxLength={450}
          onChange={(e) => setText(e.target.value)}
        />
        <button
          aria-label="Send question"
          disabled={!text.trim() || recording || !!busy}
        >
          <ArrowUp size={19} />
        </button>
      </form>
    </aside>
  );
}
