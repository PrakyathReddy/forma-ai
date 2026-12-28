import { useEffect, useMemo, useRef, useState } from "react";
import { AudioLines, LoaderCircle, Square, Volume2 } from "lucide-react";
import { htmlLang, languages, type Lang } from "./domain";
import { type Log } from "./memory";
import { progressDays } from "./progress";
import { apiPost, speakAndWait } from "./voice";
import {
  reviewText,
  validWeekly,
  weeklyInput,
  type ReviewInput,
} from "./weekly";
import "./weekly.css";

type Props = {
  logs: Log[];
  today: number;
  lang: Lang;
  example?: boolean;
};

type Answer = {
  lang: Lang;
  text: string;
};

async function requestReview(
  input: ReviewInput,
  signal: AbortSignal,
): Promise<Answer> {
  const post = await apiPost(input);
  signal.throwIfAborted();
  const response = await fetch("/api/coach", { ...post, signal });
  if (!response.ok) throw Error();
  const result = await response.json();
  const english = reviewText(input, result.primary, result.supporting);
  if (
    result.kind !== "weekly" ||
    !english ||
    !(result.lang === "en-IN" || result.lang === input.lang) ||
    typeof result.reply !== "string" ||
    !result.reply.trim() ||
    result.reply.length > 650 ||
    (result.lang === "en-IN" && result.reply !== english)
  )
    throw Error();
  return { lang: result.lang, text: result.reply };
}

function Review({ input, example }: Props & { input: ReviewInput }) {
  const { lang, current } = input;
  const [answer, setAnswer] = useState<Answer>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<"request" | "voice">();
  const [voiceFailed, setVoiceFailed] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    function silence() {
      if (document.hidden && pending.current) {
        pending.current.abort();
        pending.current = null;
        setBusy(undefined);
      }
    }
    document.addEventListener("visibilitychange", silence);
    return () => {
      document.removeEventListener("visibilitychange", silence);
      pending.current?.abort();
    };
  }, []);
  async function run(mode: "request" | "voice") {
    if (pending.current || example) return;
    const op = (pending.current = new AbortController());
    const timer = window.setTimeout(
      () => op.abort(new DOMException("Timeout", "TimeoutError")),
      36_000,
    );
    setBusy(mode);
    setVoiceFailed(false);
    try {
      if (mode === "request") {
        setFailed(false);
        const reply = await requestReview(input, op.signal);
        op.signal.throwIfAborted();
        setAnswer(reply);
      } else if (answer) {
        await speakAndWait(answer.text, answer.lang, op.signal);
      }
    } catch (error) {
      if (!op.signal.aborted || op.signal.reason?.name === "TimeoutError") {
        if (mode === "request") setFailed(true);
        else if (!(
          error instanceof DOMException && error.name === "AbortError"
        ))
          setVoiceFailed(true);
      }
    } finally {
      window.clearTimeout(timer);
      if (pending.current === op) {
        pending.current = null;
        setBusy(undefined);
      }
    }
  }

  if (!current.sessions)
    return (
      <p>Log a workout to get a weekly review. Partial sessions count too.</p>
    );
  if (!validWeekly(input))
    return <p>Some workout totals need checking. This review stays offline.</p>;
  const summary =
    answer?.text ||
    (failed || example
      ? reviewText(input, current.complete < current.sessions ? 2 : 1, 0)
      : null);
  return (
    <>
      <div className="weekly-coach">
        <div aria-live="polite">
          {summary ? (
            <>
              <span className="weekly-label">
                {answer
                  ? "Sarvam’s focus for you"
                  : example
                    ? "Example review"
                    : "On-device summary"}
              </span>
              <p
                className="weekly-answer"
                lang={htmlLang(answer?.lang ?? "en-IN")}
              >
                {summary}
              </p>
              {failed && (
                <small>
                  Sarvam couldn’t complete a verified review. Your workout
                  totals are still available here.
                </small>
              )}
              {answer && answer.lang !== lang && (
                <small>
                  Translation unavailable. This review plays in English.
                </small>
              )}
              {voiceFailed && (
                <small>Playback unavailable. You can try again.</small>
              )}
            </>
          ) : (
            <p>
              Get a personal observation and a next step in{" "}
              <span lang={htmlLang(lang)}>{languages[lang]}</span>. Sarvam
              receives only weekly totals and exercise highlights when you ask.
            </p>
          )}
        </div>

        {!example && (
          <div className="weekly-actions">
            {busy ? (
              <button
                className="secondary"
                onClick={() => {
                  pending.current?.abort();
                  pending.current = null;
                  setBusy(undefined);
                }}
              >
                {busy === "voice" ? (
                  <Square size={14} />
                ) : (
                  <LoaderCircle size={17} className="spin" />
                )}
                {busy === "voice" ? "Stop playback" : "Reviewing… Cancel"}
              </button>
            ) : answer ? (
              <button className="secondary" onClick={() => void run("voice")}>
                <Volume2 size={17} /> Play weekly review
              </button>
            ) : (
              <button
                className="primary compact"
                onClick={() => void run("request")}
              >
                <AudioLines size={18} />{" "}
                {failed ? "Try Sarvam again" : "Review with Sarvam"}
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}

const date = new Intl.DateTimeFormat("en-IN", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const short = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  timeZone: "UTC",
});

export function WeeklyReview(props: Props) {
  const { logs, today, lang, example } = props;
  const days = useMemo(
    () => progressDays(logs, today, 14, Date.now()),
    [logs, today],
  );
  const input = weeklyInput(days, lang);
  const { sessions, complete, reps } = input.current;
  return (
    <section
      className="weekly-review progress-panel"
      aria-label="Weekly review"
    >
      <div>
        <span className="weekly-label">
          {date.format((today - 6) * 86400000)} –{" "}
          {date.format(today * 86400000)} · Last 7 days
        </span>
        <h2>Weekly review</h2>
        <div
          className="weekly-track"
          role="list"
          aria-label="Activity this week"
        >
          {days.slice(-7).map((day) => {
            const active = day.reps > 0;
            const label =
              date.format(day.day * 86400000) + " · " + day.reps + " reps";
            return (
              <span
                key={day.day}
                role="listitem"
                title={label}
                aria-label={label}
              >
                <i className={active ? "active" : ""} aria-hidden />
                {short.format(day.day * 86400000)}
              </span>
            );
          })}
        </div>
        <p className="weekly-stat">
          <b>
            {reps.toLocaleString("en-IN")} {reps === 1 ? "rep" : "reps"}
          </b>
          <span>
            {sessions
              ? complete +
                " of " +
                sessions +
                (sessions === 1 ? " workout" : " workouts") +
                " completed"
              : "No sessions logged"}
          </span>
        </p>
      </div>
      <Review
        key={JSON.stringify([today, example, input])}
        {...props}
        input={input}
      />
    </section>
  );
}
