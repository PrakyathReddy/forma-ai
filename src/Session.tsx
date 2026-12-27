import { cues, feedback } from "./sessionCopy";
import { useLayoutEffect, useEffect, useState, useRef } from "react";
import {
  ArrowRight,
  AudioLines,
  Activity,
  Timer,
  Camera as Cam,
  Check,
  ChevronRight,
  Mic,
  MicOff,
  Pause,
  Play,
  Plus,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Camera } from "./Camera";
import { moves, type Lang } from "./domain";
import { ask, quiet, speak, speakAndWait } from "./voice";
import { Photo } from "./Photo";
import { repText, type Log } from "./memory";
import { AdjustWorkout } from "./AdjustWorkout";
import { GestureHelp, HandsFree } from "./HandsFree";
import { useHandsFreeWait, useKeepAwake, useRepSound } from "./useHandsFree";
import type { CheckIn, Decision } from "./checkIn";
import { prompts, type CheckInReason } from "./voicePrompts";
import { estimatePace } from "./voicePlan";
import { summarizeMotion, type MotionRep } from "./motion";
import {
  calibrationSpeech,
  calibrationText,
  calibrationTimeoutMs,
  type CalibrationStatus,
} from "./calibration";
import { durationSeconds } from "./backup";
import {
  draftKey,
  exercise,
  finished,
  logWorkout,
  record,
  countdown,
  totalReps,
  type Workout,
} from "./workout";
export const clock = (n: number) =>
  [Math.floor(n / 60), n % 60].map((x) => String(x).padStart(2, "0")).join(":");
function MotionSummary({
  samples,
  tracking,
  id,
}: {
  samples: MotionRep[];
  tracking: boolean;
  id: number;
}) {
  const summary = summarizeMotion(samples);
  const last = samples.at(-1);
  return (
    <div className="motion-summary">
      <div className="motion-title">
        <Activity size={16} />
        {id === 0 ? "Knee" : "Elbow"} movement{" "}
        <span>{tracking ? "Live" : "Waiting for view"}</span>
      </div>
      <div className="readings">
        <div>
          <small>Last range</small>
          <b>{last ? last.rangeDeg + "°" : "—"}</b>
        </div>
        <div>
          <small>Rep time</small>
          <b>{last ? (last.durationMs / 1000).toFixed(1) + " s" : "—"}</b>
        </div>
        <div>
          <small>First 3 · median</small>
          <b>
            {summary
              ? summary.baselineDeg +
                "° · " +
                (summary.baselineMs / 1000).toFixed(1) +
                " s"
              : samples.length + " / 3"}
          </b>
        </div>
      </div>
      <small>
        {!tracking
          ? "Keep your full body in side view."
          : summary
            ? "Compared with your first three measured reps."
            : "Learning your range from three clear camera reps."}
      </small>
    </div>
  );
}

type Stage =
  | "ready"
  | "connecting"
  | "go"
  | "pause"
  | "rest"
  | "confirm"
  | "adjust"
  | "check"
  | "done";
export function Session({
  initial,
  restored,
  startHandsFree = false,
  lang,
  voice,
  setVoice,
  blocked,
  close,
  save,
  snapshot,
  remember,
}: {
  initial: Workout;
  restored: boolean;
  startHandsFree?: boolean;
  lang: Lang;
  voice: boolean;
  setVoice: (v: boolean) => void;
  blocked: boolean;
  close: () => void;
  save: (l: Log) => boolean;
  snapshot: { current: Workout | null };
  remember: (date: number, work: Workout) => void;
}) {
  const [work, update] = useState(initial);
  const retry = restored && initial.pendingAt !== undefined;
  const direct = startHandsFree && !restored && voice && !initial.limits.quiet;
  const [stage, stageTo] = useState<Stage>(
    retry ? "done" : restored ? "pause" : direct ? "connecting" : "ready",
  );
  const [cam, setCam] = useState(direct),
    [tracking, setTracking] = useState(false);
  const lastRep = useRef(0);
  const [fast, setFast] = useState(false);
  const [samples, setSamples] = useState<MotionRep[]>([]);
  const completions = useRef<number[]>([]);
  const [handsFree, setHandsFree] = useState(direct);
  const [calibration, setCalibration] = useState<CalibrationStatus>("waiting");
  const setupReason = useRef<"ready" | "afterRest" | "manual">("ready");
  const [retryCalibration, setRetryCalibration] = useState(false);
  const lastCalibrationHint = useRef(-Infinity);
  const [checkBack, setCheckBack] = useState(false);
  const [check, setCheck] = useState<CheckIn>();
  const [notice, setNotice] = useState("");
  const acknowledgement = useRef("");
  const [recap, setRecap] = useState(""),
    [warn, setWarn] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [unsaved, setUnsaved] = useState(retry);
  const [now, setNow] = useState(Date.now);
  const previous = useRef<Stage>("pause"),
    saved = useRef<Log | null>(
      retry ? logWorkout(initial, initial.pendingAt!) : null,
    ),
    mounted = useRef(true);
  const playback = useRef({ voice, lang });
  playback.current = { voice, lang };
  const { plan, index, count, seconds, rest, backup, adapted, deadline } = work;
  const sets = plan.items.length * plan.rounds,
    round = Math.floor(index / plan.items.length) + 1;
  const item = exercise(work),
    move = moves[item.id],
    cue = cues[lang][item.id];
  const total = totalReps(work);
  const left = deadline === undefined ? undefined : countdown(deadline, now);
  // While paused for speech the most recent spoken deadline belongs to
  // runCheckIn. The saved workout keeps its old limit until confirmation.
  const expired = left === 0 && stage !== "check";
  const active = stage === "go" || stage === "rest";
  const measuring = item.id === 0 || item.id === 1;
  const signal =
    cam && tracking && stage === "go"
      ? fast
        ? "fast"
        : summarizeMotion(samples)?.cue
      : null;
  const canReply = voice && !work.limits.quiet && !blocked && !expired;
  const checking =
    stage === "check" && check && check.lang === lang && handsFree && canReply;
  const controls = handsFree && canReply && cam;
  const question =
    controls && (signal === "range" || signal === "pace")
      ? prompts(lang).question(signal, work)
      : undefined;
  const correction = signal && (question ?? feedback[lang][signal]);
  const frame = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (active && cam && !blocked)
      frame.current?.scrollIntoView({ block: "nearest" });
  }, [stage, cam, blocked, active]);
  useKeepAwake(controls);
  const tick = useRepSound(controls && stage !== "done");
  useHandsFreeWait(
    !controls
      ? undefined
      : stage === "go"
        ? tracking
          ? "moving"
          : undefined
        : stage === "pause"
          ? checkBack
            ? "checkBack"
            : "paused"
          : undefined,
    total,
    () => openCheck("manual"),
    () => {
      setHandsFree(false);
      setCam(false);
      setNotice("Camera off after 45 seconds paused. Your reps are saved.");
    },
  );
  const addVoice = (line: string) =>
    speak(line, lang).catch(() => setWarn(true));
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      quiet();
    };
  }, []);
  useLayoutEffect(() => {
    if (
      stage === "ready" ||
      (stage === "connecting" &&
        setupReason.current === "ready" &&
        !totalReps(work))
    ) {
      snapshot.current = null;
      return;
    }
    // Keep the latest count through in-app navigation even if storage is full.
    snapshot.current = stage === "done" && !unsaved ? null : work;
    try {
      if (snapshot.current)
        localStorage.setItem(draftKey, JSON.stringify(work));
      else localStorage.removeItem(draftKey);
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [stage, work, unsaved, snapshot]);
  useEffect(() => {
    if (!storageError || (stage === "done" && !unsaved)) return;
    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [storageError, stage, unsaved]);
  useEffect(() => {
    function pause() {
      quiet();
      setHandsFree(false);
      setCam(false);
      setCheckBack(false);
      setCheck(undefined);
      acknowledgement.current = "";
      previous.current = "pause";
      stageTo((s) =>
        s === "go" ||
        s === "rest" ||
        s === "adjust" ||
        s === "check" ||
        s === "connecting"
          ? "pause"
          : s,
      );
    }
    function hidden() {
      if (document.hidden) pause();
    }
    if (blocked) pause();
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", pause);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", pause);
    };
  }, [blocked]);
  useEffect(() => {
    if (!active || blocked) return;
    const timer = window.setInterval(() => {
      update((v) => ({
        ...v,
        seconds: v.seconds + 1,
        rest: Math.max(0, v.rest - 1),
      }));
    }, 1000);
    return () => clearInterval(timer);
  }, [active, blocked, stage]);
  useEffect(() => {
    if (deadline === undefined || stage === "done") return;
    const timer = window.setInterval(() => setNow(Date.now()), 300);
    return () => clearInterval(timer);
  }, [deadline, stage]);
  useLayoutEffect(() => {
    if (stage !== "go") {
      completions.current = [];
      lastRep.current = 0;
      setFast(false);
      setSamples((list) => (list.length ? [] : list));
    }
  }, [stage]);
  useEffect(() => {
    if (!canReply && handsFree) {
      setHandsFree(false);
      setCam(false);
      if (expired && (active || stage === "pause" || stage === "connecting"))
        return finish(work);
    }
    if (
      (active && expired) ||
      (stage === "check" && !checking) ||
      (stage === "connecting" && !controls)
    ) {
      setHandsFree(false);
      setCam(false);
      setCheck(undefined);
      stageTo("pause");
    } else if (stage === "rest" && !rest) {
      if (controls && index > 0 && !count) startCalibration("afterRest");
      else if (handsFree && canReply && index > 0 && !count)
        openCheck("afterRest");
      else stageTo("go");
    }
  }, [
    active,
    expired,
    rest,
    stage,
    checking,
    canReply,
    handsFree,
    controls,
    index,
    count,
  ]);
  useLayoutEffect(() => {
    setWarn(false);
    if (!expired && voice && !blocked && !document.hidden) {
      const line = acknowledgement.current;
      acknowledgement.current = "";
      if (line) void addVoice(line);
      else if (stage === "go") void addVoice(cue);
    }
    return quiet;
  }, [stage, voice, lang, cue, index, blocked, expired]);
  // Count through a movement question with the mic off. The next measured
  // rep may resolve it before the network responds or while speech plays.
  // Keep the same job across ticks and repeated evidence of the same change.
  useLayoutEffect(() => {
    if (
      !signal ||
      !correction ||
      !voice ||
      blocked ||
      expired ||
      document.hidden
    )
      return;
    const job = new AbortController();
    void speakAndWait(correction, lang, job.signal)
      .then(() => {
        if (question && signal !== "fast" && !job.signal.aborted)
          openCheck(signal, question);
      })
      .catch((error) => {
        if (job.signal.aborted || error?.name === "AbortError") return;
        if (question)
          decide({
            kind: "pause",
            off: true,
            message:
              "Voice playback failed. Check your sound or use the controls below.",
          });
        else setWarn(true);
      });
    // Abort only this utterance. A gesture or a new set can already own audio.
    return () => job.abort();
  }, [signal, correction, question, lang, voice, blocked, expired]);
  function startCalibration(nextReason: "ready" | "afterRest" | "manual") {
    quiet();
    setupReason.current = nextReason;
    setRetryCalibration(false);
    lastCalibrationHint.current = -Infinity;
    setCalibration("waiting");
    setCam(true);
    setHandsFree(true);
    stageTo("connecting");
  }
  function cancelCalibration(message: string) {
    quiet();
    setRetryCalibration(true);
    setHandsFree(false);
    setCam(false);
    setCheck(undefined);
    setNotice(message);
    stageTo("pause");
  }
  useEffect(() => {
    if (stage !== "connecting" || !controls) return;
    const timer = window.setTimeout(() => {
      cancelCalibration(
        "Camera setup timed out. Your reps are kept. Use manual counting or enable hands-free again.",
      );
    }, calibrationTimeoutMs);
    return () => window.clearTimeout(timer);
  }, [stage, controls, index]);
  useEffect(() => {
    if (stage !== "connecting" || !controls) return;
    const line = calibrationSpeech(lang, calibration);
    if (!line) return;
    const job = new AbortController();
    // Don't interrupt the user for one noisy frame or send repetitive requests.
    const wait = Math.max(
      1600,
      8000 - (performance.now() - lastCalibrationHint.current),
    );
    const timer = window.setTimeout(() => {
      lastCalibrationHint.current = performance.now();
      if (!document.hidden)
        void speakAndWait(line, lang, job.signal).catch(() => {});
    }, wait);
    return () => {
      window.clearTimeout(timer);
      job.abort();
    };
  }, [stage, controls, calibration, lang]);
  useEffect(() => {
    if (stage !== "go" || !controls || tracking) return;
    // Ignore ordinary detector flicker. On sustained loss, pause rather than
    // letting the idle check start listening before a usable view returns.
    const timer = window.setTimeout(() => startCalibration("manual"), 3000);
    return () => window.clearTimeout(timer);
  }, [stage, controls, tracking, index]);
  function openCheck(reason: CheckInReason, spokenQuestion?: string) {
    if (
      !canReply ||
      document.hidden ||
      (deadline !== undefined && Date.now() >= deadline)
    )
      return;
    quiet();
    setCheckBack(false);
    setNotice("");
    setCheck({
      reason,
      lang,
      spokenQuestion,
      pace: estimatePace(completions.current),
    });
    setSamples([]);
    setFast(false);
    setHandsFree(true);
    stageTo("check");
  }
  function decide(answer: Decision) {
    setCheck(undefined);
    setNow(Date.now());
    if (answer.kind === "stop") {
      setHandsFree(false);
      setCam(false);
      finish(work);
    } else if (answer.kind === "pause") {
      if (answer.mute) setVoice(false);
      if (answer.off || answer.mute || !controls) {
        setHandsFree(false);
        setCam(false);
      }
      setCheckBack(!!answer.checkBack);
      if (answer.checkBack && controls)
        acknowledgement.current = prompts(lang).paused;
      setNotice(answer.message);
      stageTo("pause");
    } else if (answer.kind === "continue") {
      const next = answer.next;
      acknowledgement.current = next.rest
        ? prompts(lang).resting(next.rest)
        : prompts(lang).begin;
      change(next);
    }
  }
  function control(action: "stop" | "talk" | "resume") {
    if (!controls || document.hidden) return;
    if (action === "stop") {
      quiet();
      decide({ kind: "stop" });
    } else if (stage === "go" || stage === "pause" || stage === "rest") {
      if (action === "talk") openCheck("manual");
      else if (stage !== "go")
        decide({ kind: "continue", next: { ...work, rest: 0 } });
    }
  }
  function finish(w: Workout) {
    if (saved.current) return;
    const entry = logWorkout(w, Date.now());
    saved.current = entry;
    setHandsFree(false);
    setCam(false);
    setCheck(undefined);
    if (handsFree && entry.complete)
      acknowledgement.current = prompts(lang).complete(entry.reps);
    const failed = entry.reps > 0 && !save(entry);
    setUnsaved(failed);
    update(failed ? { ...w, pendingAt: entry.date } : w);
    stageTo("done");
  }
  function add(source: "all" | "manual" | "camera", sample?: MotionRep) {
    if (
      stage !== "go" ||
      blocked ||
      document.hidden ||
      (deadline !== undefined && Date.now() >= deadline)
    )
      return;
    if (source === "camera" && (item.id === 4 || item.id === 5)) {
      const time = performance.now();
      setFast(lastRep.current > 0 && time - lastRep.current < 1200);
      lastRep.current = time;
    } else {
      lastRep.current = 0;
      setFast(false);
    }
    if (source === "camera") tick();
    const next = record(work, source);
    completions.current =
      sample && !next.rest
        ? [...completions.current.slice(-3), performance.now()]
        : [];
    if (finished(next)) return finish(next);
    update(next);
    if (next.rest) {
      if (handsFree) acknowledgement.current = prompts(lang).resting(next.rest);
      stageTo("rest");
      setSamples([]);
    } else if (sample) setSamples((list) => [...list, sample]);
    else setSamples([]);
  }
  function change(next: Workout) {
    quiet();
    if (next.limits.quiet) setVoice(false);
    setSamples([]);
    setNow(Date.now());
    update(next);
    stageTo(next.rest ? "rest" : "go");
  }
  function takeBreak() {
    update({ ...work, rest: 30 });
    stageTo("rest");
  }
  function confirmEnd() {
    if (stage === "confirm") return;
    if (
      stage === "ready" ||
      (stage === "connecting" && setupReason.current === "ready" && !total)
    )
      return close();
    if (stage === "check" || stage === "connecting") {
      setHandsFree(false);
      setCam(false);
      setCheck(undefined);
    }
    previous.current =
      stage === "adjust" || stage === "check" || stage === "connecting"
        ? "pause"
        : stage;
    stageTo("confirm");
  }
  function onTracking(v: boolean) {
    setTracking(v);
    if (!v) {
      lastRep.current = 0;
      completions.current = [];
      setFast(false);
      setSamples([]);
    }
  }
  async function summary() {
    setRecap("Preparing recap…");
    try {
      const result = await ask(
        "Briefly recap this " +
          (adapted ? "adjusted workout including earlier reps" : "workout") +
          ". Only use the logged totals. Do not assess technique or invent outcomes.",
        plan,
        lang,
        JSON.stringify(saved.current, [
          "title",
          "seconds",
          "reps",
          "sets",
          "complete",
          "backup",
        ]),
      );
      if (!mounted.current) return;
      setRecap(result.reply);
      if (
        playback.current.voice &&
        playback.current.lang === lang &&
        !document.hidden &&
        !document.querySelector("dialog[open]")
      )
        void addVoice(result.reply);
    } catch (e) {
      if (mounted.current) setRecap((e as Error).message);
    }
  }
  const sources = (
    <small className="count-sources">
      {work.camera} camera · {total - work.camera} manual
    </small>
  );
  if (stage === "done")
    return (
      <div className="panel finish">
        <div className="badge">
          <Check />
        </div>
        <h1>
          {saved.current?.complete
            ? adapted
              ? "Adjusted workout complete"
              : backup
                ? "Backup complete"
                : "Workout complete"
            : "Workout ended"}
        </h1>
        <p>
          {plan.title} · {clock(seconds)} · {repText(total)}
        </p>
        {total > 0 && sources}
        {adapted && (
          <p>
            {repText(work.banked)} before the change ·{" "}
            {repText(total - work.banked)} after
          </p>
        )}
        <p>
          {!total
            ? "No reps logged."
            : unsaved
              ? "Couldn’t save to Activity. Check browser storage and try again before leaving."
              : "Saved to Activity on this device."}
        </p>
        {storageError && unsaved && (
          <small role="alert">
            Recovery storage is also full or unavailable. Keep this tab open
            until you retry.
          </small>
        )}
        {(backup || adapted) && (
          <small>Today’s regular plan is unchanged.</small>
        )}
        {recap && <p>{recap}</p>}
        {warn && <small>Voice unavailable.</small>}
        <div className="actions">
          {total > 0 && (
            <button
              className="secondary"
              disabled={recap === "Preparing recap…"}
              onClick={summary}
            >
              Get Sarvam recap
            </button>
          )}
          {unsaved && (
            <button
              className="secondary"
              onClick={() => {
                if (saved.current) setUnsaved(!save(saved.current));
              }}
            >
              Retry save
            </button>
          )}
          {unsaved && (
            <button
              className="secondary"
              onClick={() => {
                if (!confirm("Discard this unsaved workout and its reps?"))
                  return;
                try {
                  localStorage.removeItem(draftKey);
                } catch {
                  /* Storage may be blocked entirely for this tab. */
                }
                snapshot.current = null;
                close();
              }}
            >
              Discard unsaved workout
            </button>
          )}
          {!unsaved &&
            !work.memoryId &&
            saved.current?.complete &&
            durationSeconds(plan) <= 900 && (
              <button
                className="secondary"
                onClick={() => remember(saved.current!.date, work)}
              >
                {adapted ? "Remember this finish" : "Remember what worked"}
              </button>
            )}
          <button className="primary" onClick={close}>
            Back to studio
          </button>
        </div>
      </div>
    );
  const showCamera =
    cam &&
    !blocked &&
    (stage === "ready" ||
      stage === "go" ||
      !!checking ||
      (controls &&
        (stage === "connecting" || stage === "pause" || stage === "rest")));
  return (
    <main
      className={
        "session" +
        (stage === "adjust" ? " adjusting" : "") +
        (checking ? " checking" : "")
      }
    >
      <div className="row sessionbar">
        <button className="secondary" onClick={confirmEnd}>
          <X size={18} />
          {stage === "ready" ||
          (stage === "connecting" && setupReason.current === "ready" && !total)
            ? "Back"
            : "End workout"}
        </button>
        <strong>{clock(seconds)}</strong>
        <button
          aria-label="Toggle voice cues"
          className="icon"
          onClick={() => setVoice(!voice)}
        >
          {voice ? <Volume2 /> : <VolumeX />}
        </button>
      </div>
      <div className="layout">
        <div className="frame" ref={frame}>
          {showCamera ? (
            <Camera
              id={item.id}
              active={showCamera}
              counting={stage === "go"}
              resetKey={[index, work.banked, total - work.camera].join("-")}
              calibrate={stage === "connecting"}
              onCalibration={setCalibration}
              onRep={(sample) => add("camera", sample)}
              onTracking={onTracking}
              onControl={controls ? control : undefined}
              onReady={() => {
                if (stage === "connecting") openCheck(setupReason.current);
              }}
              onFailure={() => {
                if (controls) {
                  if (stage === "connecting") {
                    cancelCalibration(
                      "Camera unavailable. Check camera access or count manually.",
                    );
                    return;
                  }
                  quiet();
                  decide({
                    kind: "pause",
                    off: true,
                    message:
                      "Camera unavailable. Check camera access or use manual counting.",
                  });
                }
              }}
            />
          ) : (
            <Photo id={item.id} />
          )}
          {(stage === "adjust" || stage === "pause" || checking) && (
            <div className="frame-state">
              <Pause size={16} />
              Paused · {repText(total)} logged
            </div>
          )}
        </div>
        {stage === "connecting" ? (
          <section className="panel player">
            <b className="eyebrow">HANDS-FREE · MIC OFF</b>
            <h2>Getting ready</h2>
            <p>
              Keep your whole body in {move.view.toLowerCase()} view for{" "}
              {move.name.toLowerCase()}. Forma will ask before starting when the
              view is clear.
            </p>
            {!!total && <small>{repText(total)} kept · counting paused</small>}
            <p role="status" className="voice-note">
              {calibrationText[calibration]}
            </p>
            <button
              className="secondary"
              onClick={() =>
                cancelCalibration(
                  "Camera setup skipped. Resume to count manually.",
                )
              }
            >
              Use manual counting instead
            </button>
          </section>
        ) : checking && check ? (
          <HandsFree work={work} check={check} decide={decide} />
        ) : stage === "adjust" && !blocked ? (
          <AdjustWorkout
            key={lang}
            work={work}
            voice={voice}
            lang={lang}
            cancel={() => stageTo("pause")}
            apply={change}
            end={confirmEnd}
            rest={takeBreak}
          />
        ) : (
          <div className="panel player">
            <div className="row">
              <b className="eyebrow">
                {adapted
                  ? "ADJUSTED FINISH"
                  : (backup ? "BACKUP · " : "") +
                    "ROUND " +
                    round +
                    " / " +
                    plan.rounds}
              </b>
              <small>
                Exercise {(index % plan.items.length) + 1} of{" "}
                {plan.items.length}
              </small>
            </div>
            <progress value={index + count / item.reps} max={sets} />
            {stage === "rest" && <h1>Rest · {clock(rest)}</h1>}
            <h2>
              {stage === "rest" ? "Up next · " : ""}
              {move.name}
            </h2>
            {stage !== "confirm" && (
              <p
                className={signal ? "pace" : ""}
                aria-live="polite"
                lang={lang}
              >
                {correction || cue}
              </p>
            )}
            {stage === "ready" && (
              <small>{move.view} view · Keep your whole body visible.</small>
            )}
            <div className="row count-row">
              <div className="tally">
                <b>{count}</b> / {repText(item.reps)}
              </div>
              {stage !== "ready" && (
                <div className="session-totals">
                  <b>{repText(total)} logged</b>
                  {sources}
                </div>
              )}
            </div>
            {adapted && (
              <div className="banked">
                <Check size={15} />
                {repText(work.banked)} kept
                {left !== undefined && (
                  <strong>
                    <Timer size={14} />
                    {clock(left)} left
                  </strong>
                )}
              </div>
            )}
            {signal && !expired && (
              <button className="secondary" onClick={takeBreak}>
                Rest 30 sec
              </button>
            )}
            {warn && <small>Voice unavailable. Follow the text cue.</small>}
            {storageError && (
              <small role="alert">
                Changes may not survive a reload. Browser storage unavailable.
              </small>
            )}
            {stage === "pause" && notice && (
              <p className="voice-note" role="status">
                {notice}
              </p>
            )}
            {stage === "ready" && (
              <button className="primary" onClick={() => stageTo("go")}>
                <Play size={18} fill="currentColor" />
                Begin set
              </button>
            )}
            {stage === "go" && (
              <>
                <div className="actions">
                  <button className="primary" onClick={() => add("manual")}>
                    <Plus />1 rep
                  </button>
                  <button
                    className="secondary"
                    onClick={() => {
                      setCheckBack(false);
                      stageTo("pause");
                    }}
                  >
                    <Pause size={18} />
                    Pause
                  </button>
                </div>
                <button className="link" onClick={() => add("all")}>
                  Log all {repText(item.reps)} <ChevronRight size={16} />
                </button>
              </>
            )}
            {restored && stage === "pause" && !expired && !voice && !cam && (
              <small>
                Progress restored. Camera and voice stay off until enabled.
              </small>
            )}
            {stage === "pause" &&
              (expired ? (
                <>
                  <p role="status">
                    Time’s up. Keep your reps and end here, or choose a new
                    limit.
                  </p>
                  <button className="primary" onClick={confirmEnd}>
                    Finish here
                  </button>
                </>
              ) : (
                <button
                  className="primary"
                  onClick={() => {
                    setNotice("");
                    stageTo(rest ? "rest" : "go");
                  }}
                >
                  Resume <Play size={18} />
                </button>
              ))}
            {stage === "pause" &&
              retryCalibration &&
              canReply &&
              !handsFree && (
                <button
                  className="secondary"
                  onClick={() => startCalibration(total ? "manual" : "ready")}
                >
                  <Cam size={17} /> Retry hands-free camera
                </button>
              )}
            {stage === "rest" && (
              <button
                className="primary"
                onClick={() => {
                  update({ ...work, rest: 0 });
                  stageTo("go");
                }}
              >
                Skip rest <SkipForward size={18} />
              </button>
            )}
            {showCamera && measuring && (
              <MotionSummary
                id={item.id}
                samples={samples}
                tracking={tracking}
              />
            )}
            {stage === "confirm" ? (
              <>
                <p>End now? Completed reps will be saved.</p>
                <div className="actions">
                  <button
                    className="secondary"
                    onClick={() => stageTo(previous.current)}
                  >
                    Go back
                  </button>
                  <button className="primary" onClick={() => finish(work)}>
                    End <ArrowRight size={17} />
                  </button>
                </div>
              </>
            ) : (
              <>
                {canReply &&
                  (stage === "ready" ||
                    (stage === "rest" && handsFree) ||
                    stage === "go" ||
                    stage === "pause") && (
                    <div
                      className={"hands-option" + (handsFree ? " enabled" : "")}
                    >
                      {handsFree ? (
                        <>
                          <div className="row">
                            <b>
                              <MicOff size={16} />{" "}
                              {question ? "Counting" : "Hands-free"} · Mic off
                            </b>
                            <button
                              className="link"
                              aria-label="Turn off hands-free"
                              onClick={() => {
                                setHandsFree(false);
                                setCam(false);
                              }}
                            >
                              Turn off
                            </button>
                          </div>
                          {controls && (
                            <GestureHelp
                              paused={stage === "pause"}
                              checkBack={checkBack}
                            />
                          )}
                          {stage !== "rest" && (
                            <button
                              className="speak-change"
                              onClick={() => openCheck("manual")}
                            >
                              <Mic size={17} /> Check in now
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          <button
                            className="speak-change"
                            aria-describedby="hands-free-purpose"
                            onClick={() => {
                              if (stage === "ready") {
                                startCalibration("ready");
                                return;
                              }
                              openCheck("manual");
                            }}
                          >
                            <Mic size={17} />{" "}
                            {stage === "ready"
                              ? "Start hands-free"
                              : "Hands-free check-in"}
                          </button>
                          <small id="hands-free-purpose">
                            {stage === "ready" && "Uses your camera to count. "}
                            The mic opens for up to 8 seconds after questions.
                            Sarvam processes replies. Say “stop” while listening
                            to end.
                          </small>
                        </>
                      )}
                    </div>
                  )}
                {stage !== "ready" && (
                  <button
                    className="adjust-open"
                    onClick={() => {
                      setNotice("");
                      stageTo("adjust");
                    }}
                  >
                    <AudioLines size={18} />
                    Adjust workout
                    <ChevronRight size={17} />
                  </button>
                )}
                <button
                  className="secondary"
                  onClick={() => {
                    setCam(!cam);
                    setSamples([]);
                  }}
                >
                  <Cam size={18} />
                  {!controls && (stage === "pause" || stage === "rest")
                    ? cam
                      ? "Disable camera on resume"
                      : "Enable camera on resume"
                    : cam
                      ? "Turn camera off"
                      : "Use camera to count"}
                </button>
              </>
            )}
            <small>Video stays on this device. Counts are estimates.</small>
          </div>
        )}
      </div>
    </main>
  );
}
