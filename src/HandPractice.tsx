import { handCoaching } from "./handCoaching";
import { warmReaction } from "./reactionAudio";
import { maxFrameGapMs } from "./tracker";
import { handSlowing } from "./movementCheck";
import { useRepOrbit } from "./RepOrbit";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Camera as Cam,
  Check,
  ChevronRight,
  Hand,
  HandFist,
  Mic,
  RotateCcw,
  ScanLine,
  AudioLines,
  ArrowRight,
  ShieldCheck,
} from "lucide-react";
import { supportsConversation, useOpenCoach } from "./useOpenCoach";
import type { ZoomHandle } from "./useCameraZoom";
import { Camera } from "./Camera";
import { GestureHelp, HandsFree } from "./HandsFree";
import { handTestReps, handTestId, type Lang } from "./domain";
import {
  handAnswer,
  handRecap,
  handSummary,
  squeezeTime,
} from "./handFeedback";
import { PracticeReplay } from "./PracticeReplay";
import "./handPractice.css";
import type { CheckIn, Decision } from "./checkIn";
import { finished, record, startWorkout, timeLeft, totalReps } from "./workout";
import { prompts } from "./voicePrompts";
import { quiet, speak, speakAndWait, speechBusy } from "./voice";
import { useHandsFreeWait, useKeepAwake, useRepSound } from "./useHandsFree";

function fresh() {
  return startWorkout({
    title: "Hand test",
    rounds: 1,
    items: [{ id: handTestId, reps: handTestReps }],
  });
}

type Mode = "off" | "camera" | "starting" | "go" | "paused" | "checkBack";

// Practice uses the same counting and conversation as a workout, but never
// creates a draft or touches Activity. Consent ends when we leave the test.
export function HandPractice({
  lang,
  blocked,
  origin,
  close,
}: {
  lang: Lang;
  blocked: boolean;
  origin: "home" | "exercises";
  close: () => void;
}) {
  const [work, setWork] = useState(fresh);
  const [mode, setMode] = useState<Mode>("off");
  const [check, setCheck] = useState<CheckIn>();
  const [note, setNote] = useState("");
  const [sample, showSample] = useState(false);
  const open = supportsConversation();
  const [voice, setVoice] = useState(true);
  const [times, setTimes] = useState<number[]>([]);
  const [retry, setRetry] = useState(false);
  const preview = useRef<HTMLButtonElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const reps = totalReps(work);
  const target = work.banked + work.plan.items[0].reps;
  const done = finished(work);
  const summary = done ? handSummary(times, reps) : undefined;
  const recap = useRef<AbortController | undefined>(undefined);
  function cancelRecap() {
    recap.current?.abort();
    recap.current = undefined;
  }
  useLayoutEffect(() => cancelRecap, [lang, blocked, sample, voice]);
  const active = mode !== "off" && !blocked;
  const enabled = active && mode !== "camera";
  const paused = mode === "paused" || mode === "checkBack";
  const counting =
    active && !check && !work.rest && (mode === "go" || mode === "camera");
  const listening = enabled && open && counting;
  const zoomHandle: ZoomHandle = useRef(null);
  const {
    conversation,
    activity: voiceActivity,
    observeMotion,
    canPrompt,
  } = useOpenCoach({
    zoomHandle,
    active: listening,
    slower: handSlowing(times),
    work,
    lang,
    decide,
    observation: () => handAnswer(lang, times),
    handoff: (text, prepared) => ask("handContinue", times, text, prepared),
  });
  const handCue = useRef<
    | {
        start: number;
        last: number;
        job?: AbortController;
        delivered?: boolean;
        clip?: ReturnType<typeof warmReaction>;
      }
    | undefined
  >(undefined);
  const lastHint = useRef(-Infinity);
  const [corrected, setCorrected] = useState(0);
  useEffect(() => {
    if (!corrected) return;
    const t = setTimeout(() => setCorrected(0), 2200);
    return () => clearTimeout(t);
  }, [corrected]);
  function clearHandCue() {
    handCue.current?.job?.abort();
    handCue.current = undefined;
  }
  useLayoutEffect(() => {
    return clearHandCue;
  }, [listening, lang, work.id]);
  function handStep(step: "fist" | "transition" | "clear" | "rep") {
    const lines = handCoaching[lang];
    if (!listening || !lines || document.hidden || step === "clear")
      return clearHandCue();
    const now = performance.now();
    const current = handCue.current;
    if (!current || now - current.last > maxFrameGapMs) {
      clearHandCue();
      if (step === "fist") handCue.current = { start: now, last: now };
      return;
    }
    current.last = now;
    if (step === "rep") return;
    if (step !== "fist") {
      if (!current.delivered) clearHandCue();
      return;
    }
    if (
      current.job ||
      now - current.start < 2400 ||
      now - lastHint.current < 12000 ||
      !canPrompt() ||
      speechBusy()
    )
      return;
    lastHint.current = now;
    current.clip = warmReaction(lines.better, lang);
    const job = (current.job = new AbortController());
    void speakAndWait(lines.cue, lang, job.signal, 900)
      .then(() => {
        if (!job.signal.aborted) current.delivered = true;
      })
      .catch(() => {});
  }
  const orbit = useRepOrbit();
  const tick = useRepSound(enabled);
  useKeepAwake(enabled);
  // A long spoken prompt can scroll the preview away on a short screen.
  // Bring it back only when counting starts, never on each rep.
  useLayoutEffect(() => {
    if (counting) frame.current?.scrollIntoView({ block: "nearest" });
  }, [counting]);
  const expired = () =>
    work.deadline !== undefined && !timeLeft(work.deadline, Date.now());

  function stop(message = "") {
    cancelRecap();
    quiet();
    setMode("off");
    setCheck(undefined);
    setNote(message);
  }
  useEffect(() => {
    const leave = () => stop("Camera off. Start again when you’re ready.");
    const hidden = () => {
      if (document.hidden) leave();
    };
    if (blocked) leave();
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", leave);
      quiet();
    };
  }, [blocked]);
  useEffect(() => {
    if (check && check.lang !== lang)
      stop("Language changed. Restart the test when ready.");
  }, [check, lang]);

  function ask(
    reason: CheckIn["reason"],
    readings = times,
    initialQuestion?: string,
    prepared?: CheckIn["prepared"],
  ) {
    if (document.hidden || blocked) return;
    quiet();
    setNote("");
    setMode("go");
    setCheck({
      reason,
      lang,
      initialQuestion,
      prepared,
      repAnswer:
        reason === "handContinue" ? handAnswer(lang, readings) : undefined,
    });
  }

  useHandsFreeWait(
    mode === "camera" || listening
      ? "silent"
      : !enabled || check
        ? undefined
        : paused
          ? mode
          : counting
            ? "moving"
            : undefined,
    reps,
    () => ask("handContinue"),
    () => stop("Camera off after 45 seconds of inactivity."),
    voiceActivity,
  );

  useEffect(() => {
    if (!active || check || done) return;
    if (!work.rest && work.deadline === undefined) return;
    const timer = window.setInterval(() => {
      if (expired()) return stop("Time’s up. Test stopped.");
      if (work.rest && !paused) {
        setWork({ ...work, rest: work.rest - 1 });
        if (enabled && work.rest === 1) ask("afterRest");
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [active, enabled, check, work, paused, done, lang]);

  function start(withVoice: boolean) {
    cancelRecap();
    lastHint.current = -Infinity;
    quiet();
    if (!retry || done || expired()) {
      setWork(fresh());
      setTimes([]);
    }
    setRetry(false);
    setCheck(undefined);
    setNote("");
    setCorrected(0);
    setMode(withVoice ? "starting" : "camera");
  }
  function count(durationMs: number | undefined) {
    if (!counting || document.hidden) return;
    if (expired()) return stop("Time’s up. Test stopped.");
    const hint = handCue.current;
    const lines = handCoaching[lang];
    const praise =
      listening && hint?.delivered && canPrompt() && !speechBusy() && lines;
    clearHandCue();
    const next = record(work, "camera");
    const readings = durationMs ? [...times, durationMs] : times;
    setTimes(readings);
    orbit.finish("hand");
    tick("clean");
    setWork(next);
    if (finished(next)) {
      if (enabled && !open) ask("handAgain");
      else {
        stop();
        const line = enabled && handRecap(lang, readings, totalReps(next));
        if (line) {
          const job = (recap.current = new AbortController());
          void speakAndWait(line, lang, job.signal, 3500).catch(() => {
            if (!job.signal.aborted && recap.current === job)
              setNote("Audio unavailable. Your results are shown here.");
          });
        }
      }
    } else if (enabled && !open && totalReps(next) === 2) {
      ask("handContinue", readings);
    }
    setCorrected(praise ? totalReps(next) : 0);
    if (praise && !finished(next))
      void speakAndWait(
        praise.better,
        lang,
        AbortSignal.timeout(4000),
        800,
        hint?.clip?.(praise.better, lang),
      ).catch(() => {});
  }
  function resume(next = { ...work, rest: 0 }) {
    if (next.deadline !== undefined && !timeLeft(next.deadline, Date.now()))
      return stop("Time’s up. Test stopped.");
    setCheck(undefined);
    if (next.id !== work.id && totalReps(next) === 0) setTimes([]);
    setWork(next);
    setMode("go");
    setNote("");
    const words = prompts(lang);
    void speak(next.rest ? words.resting(next.rest) : words.begin, lang).catch(
      () => setNote("Audio unavailable. Follow the camera prompt."),
    );
  }
  function decide(answer: Decision) {
    if (answer.kind === "repeat") return resume(fresh());
    if (done) return stop();
    if (answer.kind === "stop") return stop("Test stopped by voice.");
    if (answer.kind === "pause") {
      if (answer.off || answer.mute) {
        setRetry(reps > 0);
        // Offer a camera-only continuation after a mid-set voice failure.
        // At initial startup leave voice enabled for permission retries.
        if (answer.mute || (answer.off && reps > 0)) setVoice(false);
        return stop(answer.message);
      }
      setCheck(undefined);
      setMode(answer.checkBack ? "checkBack" : "paused");
      if (answer.checkBack)
        void speak(prompts(lang).paused, lang).catch(() => {});
      setNote(answer.message);
      return;
    }
    resume(answer.next);
  }
  function control(action: "talk" | "stop" | "resume") {
    if (action === "stop") return stop("Test stopped. Camera and mic off.");
    if (!enabled) return;
    if (check || mode === "starting" || done) return;
    if (action === "talk") ask("handContinue");
    else if (paused || work.rest) resume();
  }
  const replayButton = (
    <button
      ref={preview}
      className={done ? "practice-sample next-move" : "practice-sample"}
      aria-label={
        done ? "Explore full-body biomechanics" : "Explore a sample rep"
      }
      onClick={() => {
        cancelRecap();
        showSample(true);
      }}
    >
      <span>
        {done ? "Explore full-body biomechanics" : "Explore a sample rep"}{" "}
        <small>Simulated push-up · No camera or mic</small>
      </span>
      <ArrowRight size={19} />
    </button>
  );
  if (sample)
    return (
      <PracticeReplay
        lang={lang}
        close={() => {
          showSample(false);
          requestAnimationFrame(() => preview.current?.focus());
        }}
      />
    );
  return (
    <main
      className={
        "session hand-test" +
        (check ? " checking" : "") +
        (active ? " is-active" : " is-idle")
      }
    >
      <div className="row sessionbar">
        <button className="secondary" onClick={close}>
          <ArrowLeft size={16} />
          Back to {origin}
        </button>
        <small>
          <ShieldCheck size={15} /> Practice only
        </small>
      </div>
      <div className="layout">
        <div className="frame" ref={frame}>
          {orbit.view(counting)}
          {active ? (
            <Camera
              zoomHandle={zoomHandle}
              id={handTestId}
              active
              counting={counting}
              resetKey={work.id}
              onHandStep={handStep}
              onProgress={(value, neutral) => {
                orbit.progress(value);
                observeMotion(!!neutral);
              }}
              onRep={(_sample, _metrics, ms) => count(ms)}
              onControl={control}
              onReady={() => {
                if (mode === "starting") {
                  if (open) setMode("go");
                  else ask("handStart");
                }
              }}
              onFailure={() => {
                setRetry(reps > 0);
                stop(
                  "Camera unavailable. Allow camera access in site settings and retry, or explore the sample rep below.",
                );
              }}
            />
          ) : done ? (
            <div className="practice-summary" role="status">
              <span className="set-seal">
                <Check size={24} />
              </span>
              <span className="eyebrow">SET COMPLETE</span>
              <strong>
                <b>{reps}</b> / {target}
              </strong>
              <span>Hand squeezes</span>
              <Timing times={times} target={target} />
            </div>
          ) : (
            <div className="hand-guide" aria-hidden="true">
              <div>
                <Hand />
                Open
              </div>
              <ChevronRight />
              <div>
                <HandFist />
                Close
              </div>
              <ChevronRight />
              <div>
                <Hand />
                Open
              </div>
            </div>
          )}
        </div>
        <div className="hand-details">
          {(active || retry) && (
            <div className="hand-count" aria-live="polite">
              <span>
                <b>{reps}</b> / {target} reps
              </span>
              {active ? (
                <Timing times={times} target={target} />
              ) : (
                <span>
                  <Check size={16} /> Reps kept
                </span>
              )}
            </div>
          )}
          {check && enabled && check.lang === lang ? (
            <HandsFree check={check} work={work} decide={decide} />
          ) : (
            <section className="panel player">
              <span className="eyebrow">
                {active
                  ? enabled
                    ? listening
                      ? "MIC ON · ASK ANYTIME"
                      : "HANDS-FREE · MIC OFF"
                    : "CAMERA ONLY"
                  : done
                    ? "CAMERA AND MIC OFF"
                    : `QUICK PRACTICE · ${handTestReps} REPS`}
              </span>
              <h1>
                {done
                  ? "That’s your set."
                  : paused
                    ? "Counting paused"
                    : mode === "starting"
                      ? "Getting ready…"
                      : active
                        ? "Open, close, reopen"
                        : "Five reps from your chair"}
              </h1>
              {summary && (
                <dl className="pace-stats">
                  {Object.entries({
                    Average: summary.average,
                    Fastest: summary.fastest,
                    Slowest: summary.slowest,
                  }).map(([title, value]) => (
                    <div key={title}>
                      <dt>{title}</dt>
                      <dd>{value}s</dd>
                    </div>
                  ))}
                </dl>
              )}
              <p>
                {done
                  ? (summary?.insight ??
                    "Timing incomplete. Only measured reps are shown.")
                  : active
                    ? "Show one whole hand. Hold each position briefly."
                    : "Face your palm toward the camera. Make a loose fist, then open your hand again."}
              </p>
              {done && (
                <small>
                  Each rep is timed from closing your palm to reopening it.
                </small>
              )}
              {listening && (
                <p role="status">
                  {corrected === reps &&
                  reps > 0 &&
                  conversation === "Listening"
                    ? handCoaching[lang]?.better
                    : conversation}
                </p>
              )}
              {listening && conversation === "Listening" && (
                <small className="question-hint">
                  {reps
                    ? "Ask “How many have I done?”"
                    : "Try saying “Adjust the camera”"}
                </small>
              )}
              {note && (
                <p className="voice-note" role="status">
                  {note}
                </p>
              )}
              {active && !!work.rest && <strong>Rest · {work.rest}s</strong>}
              {active ? (
                <div className="actions">
                  {paused || work.rest ? (
                    <button className="secondary" onClick={() => resume()}>
                      {paused ? "Resume" : "Skip rest"}
                    </button>
                  ) : (
                    mode !== "starting" && (
                      <button
                        className="secondary"
                        onClick={() =>
                          enabled ? resume(fresh()) : start(false)
                        }
                      >
                        <RotateCcw size={16} />
                        Reset
                      </button>
                    )
                  )}
                  <button
                    className="primary"
                    onClick={() => stop("Camera off.")}
                  >
                    Stop camera
                  </button>
                </div>
              ) : (
                <>
                  {done && replayButton}
                  <label className="practice-voice">
                    <AudioLines size={19} /> Voice coach
                    <input
                      type="checkbox"
                      role="switch"
                      checked={voice}
                      onChange={(e) => setVoice(e.target.checked)}
                    />
                  </label>
                  <small id="practice-consent">
                    {voice
                      ? open
                        ? "Mic on during the set. Audio streams to Sarvam, including background voices. Command checks and fallback use clips up to 8 seconds."
                        : done || retry
                          ? "After each question, Sarvam processes up to 8 seconds of mic audio."
                          : "Say “start”. After two reps, ask “How did I do?” or say “yes” to continue. Sarvam processes up to 8 seconds of mic audio after each question."
                      : "Only the camera is used. Hold a thumbs down to stop."}
                  </small>
                  <button
                    className="primary"
                    aria-describedby="practice-consent"
                    onClick={() => start(voice)}
                  >
                    {voice ? (
                      <Mic size={18} />
                    ) : done ? (
                      <RotateCcw size={18} />
                    ) : (
                      <Cam size={18} />
                    )}
                    {retry && !expired()
                      ? voice
                        ? "Continue hands-free"
                        : "Continue with camera"
                      : voice
                        ? "Start hands-free"
                        : done
                          ? "Test again"
                          : "Start camera"}
                  </button>
                  <small className="practice-local">
                    <ScanLine size={14} /> Video stays on device. Practice stays
                    out of Activity.
                  </small>
                </>
              )}
              {listening && (
                <small>
                  Say “stop” or hold a thumbs down to finish. Mic and camera
                  close after 45 seconds without a rep or recognized speech.
                </small>
              )}
              {enabled && !listening && (
                <GestureHelp paused={paused} checkBack={mode === "checkBack"} />
              )}
            </section>
          )}
          {!active && !done && replayButton}
        </div>
      </div>
    </main>
  );
}

function Timing({ times, target }: { times: number[]; target: number }) {
  return (
    <div className="practice-times" aria-label="Squeeze times">
      {Array.from({ length: target }, (_, i) => (
        <span key={i} className={times[i] ? "measured" : ""}>
          <small>Rep {i + 1}</small>
          <strong>{times[i] ? squeezeTime(times[i]) + "s" : "—"}</strong>
        </span>
      ))}
    </div>
  );
}
