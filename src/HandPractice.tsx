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
  ShieldCheck,
} from "lucide-react";
import { Camera } from "./Camera";
import { GestureHelp, HandsFree } from "./HandsFree";
import { handTestId, handTestName, type Lang } from "./domain";
import type { CheckIn, Decision } from "./checkIn";
import { finished, record, startWorkout, timeLeft, totalReps } from "./workout";
import { prompts } from "./voicePrompts";
import { quiet, speak } from "./voice";
import { useHandsFreeWait, useKeepAwake, useRepSound } from "./useHandsFree";

function fresh() {
  return startWorkout({
    title: "Hand test",
    rounds: 1,
    items: [{ id: handTestId, reps: 3 }],
  });
}

type Mode = "off" | "camera" | "starting" | "go" | "paused" | "checkBack";

// Practice uses the same counting and conversation as a workout, but never
// creates a draft or touches Activity. Consent ends when we leave the test.
export function HandPractice({
  lang,
  blocked,
  close,
}: {
  lang: Lang;
  blocked: boolean;
  close: () => void;
}) {
  const [work, setWork] = useState(fresh);
  const [mode, setMode] = useState<Mode>("off");
  const [check, setCheck] = useState<CheckIn>();
  const [note, setNote] = useState("");
  const frame = useRef<HTMLDivElement>(null);
  const reps = totalReps(work);
  const target = work.banked + work.plan.items[0].reps;
  const done = finished(work);
  const active = mode !== "off" && !blocked;
  const enabled = active && mode !== "camera";
  const paused = mode === "paused" || mode === "checkBack";
  const counting =
    active && !check && !work.rest && (mode === "go" || mode === "camera");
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

  function ask(reason: CheckIn["reason"]) {
    if (document.hidden || blocked) return;
    quiet();
    setNote("");
    setMode("go");
    setCheck({ reason, lang });
  }

  useHandsFreeWait(
    !enabled || check
      ? undefined
      : paused
        ? mode
        : counting
          ? "moving"
          : undefined,
    reps,
    () => ask("handContinue"),
    () => stop("Camera off after 45 seconds paused."),
  );

  useEffect(() => {
    if (!enabled || check || done) return;
    if (!work.rest && work.deadline === undefined) return;
    const timer = window.setInterval(() => {
      if (expired()) return stop("Time’s up. Test stopped.");
      if (work.rest && !paused) {
        setWork({ ...work, rest: work.rest - 1 });
        if (work.rest === 1) ask("afterRest");
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [enabled, check, work, paused, done, lang]);

  function start(withVoice: boolean) {
    quiet();
    setWork(fresh());
    setCheck(undefined);
    setNote("");
    setMode(withVoice ? "starting" : "camera");
  }
  function count() {
    if (!counting || document.hidden) return;
    if (expired()) return stop("Time’s up. Test stopped.");
    const next = record(work, "camera");
    tick();
    setWork(next);
    if (finished(next)) {
      if (enabled) ask("handAgain");
      else stop();
    } else if (enabled && totalReps(next) === 2) {
      ask("handContinue");
    }
  }
  function resume(next = { ...work, rest: 0 }) {
    if (next.deadline !== undefined && !timeLeft(next.deadline, Date.now()))
      return stop("Time’s up. Test stopped.");
    setCheck(undefined);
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
      if (answer.off || answer.mute) return stop(answer.message);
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
    if (check || mode === "starting" || done) return;
    if (action === "talk") ask("handContinue");
    else if (paused || work.rest) resume();
  }
  return (
    <main className={"session hand-test" + (check ? " checking" : "")}>
      <div className="row sessionbar">
        <button className="secondary" onClick={close}>
          <ArrowLeft size={16} />
          Back to exercises
        </button>
        <small>
          <ShieldCheck size={15} /> Practice only
        </small>
      </div>
      <div className="layout">
        <div className="frame" ref={frame}>
          {active ? (
            <Camera
              id={handTestId}
              active
              counting={counting}
              resetKey={work.id}
              onRep={count}
              onControl={enabled ? control : undefined}
              onReady={() => {
                if (mode === "starting") ask("handStart");
              }}
              onFailure={() =>
                stop("Camera unavailable. Check camera access and try again.")
              }
            />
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
          <div className="hand-count" aria-live="polite">
            <span>
              <b>{reps}</b> / {target} reps
            </span>
            <div aria-hidden="true">
              {Array.from({ length: target }, (_, i) => i + 1).map((n) => (
                <i key={n} className={reps >= n ? "filled" : ""}>
                  {reps >= n && <Check size={17} />}
                </i>
              ))}
            </div>
          </div>
          {check && enabled && check.lang === lang ? (
            <HandsFree check={check} work={work} decide={decide} />
          ) : (
            <section className="panel player">
              <h1>
                {done
                  ? "Hand test complete"
                  : paused
                    ? "Hand test paused"
                    : handTestName}
              </h1>
              <p>
                {done
                  ? "Your camera and microphone are off."
                  : "Face one palm toward the camera. Make a loose fist, then reopen your hand. Hold each position briefly."}
              </p>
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
                  <div className="hands-option">
                    <button
                      className="primary"
                      aria-describedby="practice-consent"
                      onClick={() => start(true)}
                    >
                      <Mic size={18} />
                      Start hands-free
                    </button>
                    <small id="practice-consent">
                      Uses your camera. After each question, the mic opens for
                      up to 8 seconds. Sarvam processes replies. Say “start”,
                      “yes” after two reps, then “again” or “done”.
                    </small>
                  </div>
                  <button className="secondary" onClick={() => start(false)}>
                    {done ? (
                      <>
                        <RotateCcw size={16} />
                        Test again
                      </>
                    ) : (
                      <>
                        <Cam size={18} /> Start camera
                      </>
                    )}
                    <span aria-hidden="true">· No voice</span>
                  </button>
                </>
              )}
              {enabled && (
                <div className="hands-option enabled">
                  <b>Hands-free · Mic off</b>
                  <GestureHelp
                    paused={paused}
                    checkBack={mode === "checkBack"}
                  />
                </div>
              )}
              <small>
                Only your hand needs to be visible. Test reps stay out of
                Activity and saved workouts.
              </small>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
