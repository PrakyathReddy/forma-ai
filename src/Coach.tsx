import {
  useEffect,
  useState,
  useRef,
  useImperativeHandle,
  type Ref,
} from "react";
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
import {
  contextFor,
  durationText,
  validBackup,
  type Backup,
  type CoachReply,
  type CoachContext,
  type Memory,
  type History,
} from "./memory";
import { durationSeconds } from "./backup";
export type CoachActions = { adapt: (b: Backup) => void; comeback: () => void };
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
  history,
  memory,
  review,
  start,
  rest,
  ref,
  blocked,
}: {
  blocked: boolean;
  ref: Ref<CoachActions>;
  history: History;
  memory: Memory | null;
  review: (b: Backup) => void;
  start: (b: Backup) => void;
  rest: () => void;
  plan: Plan;
  lang: Lang;
  voice: boolean;
  apply: (p: Plan, silent: boolean) => void;
}) {
  const [text, setText] = useState(""),
    [answer, setAnswer] = useState(""),
    [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [proposal, setProposal] = useState<Plan | null>(null);
  const [draft, setDraft] = useState<Backup>();
  const [kind, setKind] = useState<CoachReply["kind"]>("normal");
  const [silent, setSilent] = useState(false);
  const [mode, setMode] = useState<CoachContext["mode"]>("studio");
  const field = useRef<HTMLInputElement>(null);
  const card = useRef<HTMLElement>(null);
  function focusCard() {
    card.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  useImperativeHandle(ref, () => ({
    adapt(choice) {
      if (recording) return;
      reset();
      setText("");
      setDraft(choice);
      setMode("backup");
      field.current?.focus({ preventScroll: true });
      focusCard();
    },
    comeback() {
      if (recording || busy) return;
      focusCard();
      void request(
        "Help me ease back in. Offer my saved backup unchanged if available, otherwise a shorter version of my regular plan.",
        "comeback",
      );
    },
  }));

  const [recording, setRecording] = useState(false);
  const rec = useRef<MediaRecorder | null>(null),
    alive = useRef(true);
  // A recording must never outlive the visible microphone controls.
  const generation = useRef(0);
  const turn = useRef(0);
  const audioAllowed = useRef(voice);
  audioAllowed.current = voice && !blocked;
  function discardAudio() {
    generation.current++;
    const current = rec.current;
    if (current) {
      current.onstop = null;
      if (current.state === "recording") current.stop();
      current.stream.getTracks().forEach((t) => t.stop());
      rec.current = null;
    }
    setBusy((value) =>
      value === "Opening microphone…" || value === "Listening back…"
        ? ""
        : value,
    );
    setRecording(false);
    quiet();
  }
  useEffect(() => {
    alive.current = true;
    function hidden() {
      if (document.hidden) discardAudio();
    }
    document.addEventListener("visibilitychange", hidden);
    return () => {
      alive.current = false;
      document.removeEventListener("visibilitychange", hidden);
      discardAudio();
    };
  }, []);
  useEffect(() => {
    if (blocked) discardAudio();
  }, [blocked]);
  const play = (s: string) =>
    speak(s, lang).catch(() =>
      setError("Audio unavailable. Try replaying the answer."),
    );
  function reset() {
    turn.current++;
    setBusy("");
    setDraft(undefined);
    setMode("studio");
    setKind("normal");
    setSilent(false);
    setProposal(null);
    setAnswer("");
    setError("");
    setQuestion("");
    quiet();
  }
  async function request(input: string, requestedMode = mode) {
    if (!input.trim() || !alive.current) return;
    const turnId = ++turn.current;
    const previous = requestedMode === "comeback" ? undefined : draft;
    const context = contextFor(requestedMode, history, memory, previous);
    quiet();
    setMode(requestedMode);
    setProposal(null);
    setAnswer("");
    setError("");
    setQuestion(requestedMode === "comeback" ? "Coach me back" : input);
    setBusy(
      requestedMode === "comeback"
        ? "Checking your last session…"
        : "Building your answer…",
    );
    try {
      const data = await ask(input, plan, lang, undefined, context);
      if (!alive.current || turnId !== turn.current) return;
      const candidate = {
        cue: data.cue ?? "",
        limits: data.limits,
        plan: data.plan,
      };
      if (data.kind === "backup") {
        if (!validBackup(candidate))
          throw Error("Please check the backup limits and try again.");
        setDraft(candidate);
        setMode("backup");
      } else if (data.kind !== "clarify") {
        setDraft(undefined);
        setMode("studio");
      }
      setAnswer(data.reply);
      setKind(data.kind);
      setProposal(data.plan);
      setSilent(!!data.limits?.quiet);
      setText("");
      if (
        audioAllowed.current &&
        !document.hidden &&
        !data.limits?.quiet &&
        data.kind !== "rest"
      )
        void play(data.reply);
    } catch (e) {
      if (turnId !== turn.current) return;
      setError((e as Error).message);
      setText(requestedMode === "comeback" ? "" : input);
    } finally {
      if (turnId === turn.current) setBusy("");
    }
  }
  async function toggle() {
    if (rec.current?.state === "recording") {
      rec.current.stop();
      return;
    }
    quiet();
    setAnswer("");
    setError("");
    setBusy("Opening microphone…");
    const attempt = ++generation.current;
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current || attempt !== generation.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const r = (rec.current = new MediaRecorder(stream)),
        parts: Blob[] = [];
      r.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      r.onstop = async () => {
        rec.current = null;
        r.stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        setBusy("Listening back…");
        try {
          const q = await listen(
            new Blob(parts, { type: r.mimeType || parts[0]?.type }),
          );
          if (attempt !== generation.current) return;
          if (!q) throw Error("I missed that. Try again or type below.");
          await request(q);
        } catch (e) {
          if (attempt !== generation.current) return;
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
      if (attempt !== generation.current) return;
      setError("Microphone unavailable. Check permissions or type below.");
    }
    setBusy("");
  }
  return (
    <aside ref={card} className="panel coach">
      <div className="row">
        <h2>
          <AudioLines className="accent" size={24} />
          Forma coach
        </h2>
        {(answer || draft || error || mode !== "studio") &&
        !busy &&
        !recording ? (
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
          <p lang={lang}>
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
                {kind === "backup" ? "Backup" : proposal.title} · ~
                {kind === "backup"
                  ? durationText(durationSeconds(proposal))
                  : minutes(proposal) + " min"}
              </strong>
              <div className="tiny">
                {proposal.items
                  .map((x) => moves[x.id].name + " × " + x.reps)
                  .join(" · ")}{" "}
                · {proposal.rounds} round{proposal.rounds > 1 ? "s" : ""}
              </div>
              {kind === "backup" && draft ? (
                <>
                  <div className="tiny">
                    {draft.limits.quiet && "Quiet · "}
                    {draft.limits.standing && "Standing · "}Within{" "}
                    {durationText(draft.limits.seconds)}
                  </div>
                  <div className="reply-buttons">
                    <button
                      className="primary compact"
                      onClick={() => review(draft)}
                    >
                      Review backup
                    </button>
                    <button className="link" onClick={() => start(draft)}>
                      Use once
                    </button>
                  </div>
                </>
              ) : (
                <button
                  className="primary compact"
                  onClick={() => {
                    apply(proposal, silent);
                    reset();
                  }}
                >
                  <Check size={16} />
                  Use this workout
                </button>
              )}
            </>
          )}
          {kind === "rest" && (
            <button className="secondary" onClick={rest}>
              Rest today
            </button>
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
                : draft
                  ? "Adjust your backup · Try “Just 90 seconds”"
                  : "“I’m home late. Five quiet minutes?”"}
          </p>
        </div>
      )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {answer && (
        <button className="link speak-again" onClick={toggle}>
          <Mic size={14} />
          Speak again
        </button>
      )}
      <form
        className="ask"
        onSubmit={(e) => {
          e.preventDefault();
          request(text);
        }}
      >
        <input
          ref={field}
          aria-label="Ask Forma"
          placeholder={draft ? "Adjust your backup…" : "Ask your coach…"}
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
