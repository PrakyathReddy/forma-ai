import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AudioLines, Check, Mic, MicOff, Pause, Timer } from "lucide-react";
import { moves, handTestId, handTestName, htmlLang } from "./domain";
import { repText } from "./memory";
import { exercise, timeLeft, totalReps, type Workout } from "./workout";
import { replyWindowMs } from "./voiceWindow";
import { voiceDuration } from "./voicePlan";
import { replayPhrases } from "./trainer";
import type { Trial } from "./formMetrics";
import { evidencePrompts } from "./evidenceVoice";
import type { Review } from "./cueEvidence";
import { SpokenReplay, CuePanel } from "./ReplayReview";
import { trainerCopy } from "./trainerCopy";
import { runCheckIn, type CheckIn, type Turn, type Decision } from "./checkIn";

const status = {
  speaking: "Forma is speaking",
  opening: "Opening microphone…",
  listening: "Listening",
  transcribing: "Checking your reply…",
  planning: "Checking what fits…",
  explaining: "Checking your question…",
};

export function GestureHelp({
  paused,
  checkBack,
}: {
  paused: boolean;
  checkBack: boolean;
}) {
  return (
    <small>
      {paused
        ? checkBack
          ? "I’ll ask again in 15 seconds. "
          : "Camera controls stay on for 45 seconds. "
        : "I’ll check in after 15 seconds without a rep during a set. "}
      Hold a V sign to talk, thumbs up to resume or skip rest, or thumbs down to
      stop.
    </small>
  );
}

export function HandsFree({
  work,
  check,
  decide,
  replayTrial,
  review,
}: {
  review?: Review;
  replayTrial?: Trial;
  work: Workout;
  check: CheckIn;
  decide: (decision: Decision) => void;
}) {
  const [turn, setTurn] = useState<Turn>();
  const [now, setNow] = useState(Date.now);
  const root = useRef<HTMLElement>(null);
  const outcome = useRef(decide);
  outcome.current = decide;
  const job = useRef<AbortController | null>(null);
  // Cancel during the commit, before a delayed network response can resume
  // the workout under settings or after the user leaves the session.
  useLayoutEffect(
    () => () => {
      job.current?.abort();
    },
    [],
  );
  useEffect(() => {
    const ac = new AbortController();
    job.current = ac;
    const interrupt = () => ac.abort();
    const hide = () => {
      if (document.hidden) interrupt();
    };
    window.addEventListener("pagehide", interrupt);
    document.addEventListener("visibilitychange", hide);
    const tick = window.setInterval(() => setNow(Date.now()), 200);
    void runCheckIn(work, check, ac.signal, (view) => {
      setNow(Date.now());
      setTurn(view);
    })
      .then((result) => {
        if (!ac.signal.aborted && !document.hidden) outcome.current(result);
      })
      .catch(() => {
        if (!ac.signal.aborted)
          outcome.current({
            kind: "pause",
            message: "Your workout is paused.",
          });
      });
    return () => {
      ac.abort();
      window.clearInterval(tick);
      window.removeEventListener("pagehide", interrupt);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [work, check]);

  const phase = turn?.phase ?? (check.spokenQuestion ? "opening" : "speaking");
  const questions = (check.repAnswer || review) && trainerCopy(check.lang);
  const closing = check.reason === "handAgain";
  const hand = exercise(work).id === handTestId;
  const recording = phase === "listening";
  const offer = turn?.offer;
  const move = offer && exercise(offer);
  const left =
    turn?.deadline !== undefined ? timeLeft(turn.deadline, now) : undefined;
  const seconds =
    turn?.opened === undefined
      ? 0
      : Math.max(0, Math.ceil((turn.opened + replyWindowMs - now) / 1000));
  useLayoutEffect(() => {
    if (phase === "speaking" || recording)
      root.current?.scrollIntoView({ block: "nearest" });
  }, [phase, recording, turn?.evidence, turn?.replay]);
  return (
    <section
      ref={root}
      className="panel player voice-check"
      aria-label="Hands-free check-in"
      data-phase={phase}
    >
      <div className="row">
        <b className="eyebrow">
          HANDS-FREE ·{" "}
          {closing
            ? "COMPLETE"
            : check.reason === "handStart"
              ? "READY"
              : "PAUSED"}
        </b>
        <small>{repText(totalReps(work))} counted</small>
      </div>
      <div className="voice-status" role="status">
        {recording || phase === "opening" ? (
          <Mic />
        ) : phase === "speaking" ? (
          <AudioLines />
        ) : (
          <MicOff />
        )}
        <strong>{status[phase]}</strong>
        {phase !== "opening" && (
          <span aria-hidden={recording}>
            {recording ? seconds + "s" : "Mic off"}
          </span>
        )}
      </div>
      {turn?.heard && (
        <p className="heard">
          You said “<b dir="auto">{turn.heard}</b>”
        </p>
      )}
      <h2 lang={htmlLang(check.lang)}>{turn?.line}</h2>
      {turn?.evidence &&
        review &&
        ("path" in review ? (
          <SpokenReplay trial={review.cue} path={review} />
        ) : (
          <CuePanel review={review} lang={check.lang} voice />
        ))}
      {turn?.replay && replayTrial?.metrics?.replay && (
        <SpokenReplay key={turn.replay} trial={replayTrial} />
      )}
      {offer && move && (
        <div className="review-change">
          <div className="row">
            <b>Proposed finish</b>
            <strong>~{voiceDuration(offer, turn.pace)} sec</strong>
          </div>
          {!!offer.rest && (
            <div className="row">
              <span>Rest</span>
              <b>{offer.rest} sec</b>
            </div>
          )}
          <div className="row">
            <span>
              {move.id === handTestId ? handTestName : moves[move.id].name}
            </span>
            <b>× {move.reps}</b>
          </div>
          <small>
            {turn.pace !== undefined
              ? `Budgeted ${turn.pace}s per rep from your recent pace.`
              : "Estimated at 4 seconds per rep."}
          </small>
          <div className="banked">
            <Check size={15} />
            {repText(offer.banked)} kept
            {left !== undefined && (
              <strong>
                <Timer size={14} />
                {left}s left
              </strong>
            )}
          </div>
        </div>
      )}
      {questions && !offer && !turn?.replay && !turn?.evidence && (
        <small className="trainer-questions" lang={htmlLang(check.lang)}>
          {check.repAnswer &&
            "“" +
              (hand && check.lang === "en-IN"
                ? "How did I do?"
                : questions.formQuestion) +
              "” · "}
          “{questions.countQuestion}”
          {check.canReplay && " · “" + replayPhrases[check.lang][0] + "”"}
          {review &&
            review.status !== "unavailable" &&
            " · “" + evidencePrompts(check.lang).why + "”"}
          {review?.next && " · “" + evidencePrompts(check.lang).progress + "”"}
        </small>
      )}
      <p className="voice-hint">
        {closing
          ? "Say “again” for another round or “done” to finish."
          : offer
            ? "Say “yes” to accept, ask for a change, or say “stop” to end."
            : hand
              ? totalReps(work)
                ? "Say “yes” to continue, “pause” for a break or “stop” to finish."
                : "Say “start” when you see Listening, or “stop” to finish."
              : "Answer after the prompt. Say “pause” to stay here or “stop” to end."}
      </p>
      <button
        className="secondary"
        onClick={() => {
          job.current?.abort();
          decide({
            kind: "pause",
            message: "Hands-free replies are off.",
            off: true,
          });
        }}
      >
        <Pause size={16} /> Turn off hands-free
      </button>
      <small>
        Up to 8 seconds per reply. Sarvam processes your audio.{" "}
        {closing ? "Silence ends the test." : "Silence keeps counting paused."}
      </small>
    </section>
  );
}
