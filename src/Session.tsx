import { warmReaction } from "./reactionAudio";
import { cleanRep } from "./repLoop";
import { handTestId } from "./domain";
import { useRepOrbit } from "./RepOrbit";
import { supportsConversation, useOpenCoach } from "./useOpenCoach";
import { SetEditor } from "./SetEditor";
import { captureForm } from "./movementHistory";
import { cues, feedback } from "./sessionCopy";
import {
  useLayoutEffect,
  useEffect,
  useEffectEvent,
  useState,
  useRef,
} from "react";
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
import type { ZoomHandle } from "./useCameraZoom";
import { Camera } from "./Camera";
import type { Alignment } from "./calibration";
import { framingSpeech } from "./framingCopy";
import { useFramingVoice } from "./useFramingVoice";
import { angleLabel, familyOf } from "./movementProfiles";
import { moves, htmlLang, type Lang } from "./domain";
import {
  lastFocus,
  measuresForm,
  type RepMetrics,
  type Trial,
} from "./formMetrics";
import { reviewFor, summaryFor, withPathCue } from "./cueEvidence";
import { mechanicsKey } from "./biomechanics";
import {
  guidance,
  possibleChange,
  confirmedChange,
  repAnswer,
  responseToCue,
  trainerComparison,
  type Delivered,
} from "./trainer";
import { appendTrial } from "./repInsights";
import { FormReport, ScoreHelp } from "./LiveForm";
import { ReplayReview } from "./ReplayReview";
import { ask, quiet, speak, speakAndWait } from "./voice";
import { MovementGuide } from "./MovementGuide";
import { repText, type Log } from "./memory";
import { AdjustWorkout } from "./AdjustWorkout";
import { GestureHelp, HandsFree } from "./HandsFree";
import { useHandsFreeWait, useKeepAwake, useRepSound } from "./useHandsFree";
import type { CheckIn, Decision } from "./checkIn";
import { prompts, type CheckInReason } from "./voicePrompts";
import { estimatePace } from "./voicePlan";
import { summarizeMotion, type MotionRep } from "./motion";
import { durationSeconds } from "./backup";
import {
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
        {angleLabel(id)} movement{" "}
        <span>{tracking ? "Live" : "Waiting for view"}</span>
      </div>
      <div className="readings">
        <div>
          <small>Full range</small>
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
          ? "Keep your full body in " + moves[id].view.toLowerCase() + " view."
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
  draftKey,
  prefix,
  keepForm,
  saveWeights,
  synced,
  onCheckpoint,
  initial,
  previewCamera = false,
  restored,
  startHandsFree = false,
  voiceLogging = false,
  lang,
  voice,
  setVoice,
  blocked,
  close,
  save,
  snapshot,
  remember,
}: {
  draftKey: string;
  prefix: string;
  keepForm: boolean;
  synced: boolean;
  saveWeights: (old: Log, next: Log) => boolean;
  onCheckpoint: (immediate: boolean) => void;
  initial: Workout;
  previewCamera?: boolean;
  restored: boolean;
  startHandsFree?: boolean;
  voiceLogging?: boolean;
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
  const direct = startHandsFree && !restored && !initial.limits.quiet;
  const [stage, stageTo] = useState<Stage>(
    retry ? "done" : restored ? "pause" : direct ? "connecting" : "ready",
  );
  const [cam, setCam] = useState(direct || previewCamera),
    [alignment, setAlignment] = useState<Alignment | null>(null);
  const tracking = alignment === "ready";
  const lastRep = useRef(0);
  const [fast, setFast] = useState(false);
  const [samples, setSamples] = useState<MotionRep[]>([]);
  // Keep only completed voice cues for comparisons with the next clear rep.
  const readyReply = useRef<ReturnType<typeof warmReaction> | undefined>(
    undefined,
  );
  const closingChange = useRef("");
  const spoken = useRef<Delivered | undefined>(undefined);
  const visibleTrial = useRef<Trial | undefined>(undefined);
  const [historyFailed, historyError] = useState(false);
  const [edited, currentEntry] = useState<Log>();
  const [attempts, setAttempts] = useState<Trial[]>([]);
  const spokenTrial = useRef<Trial | undefined>(undefined);
  const priorCue = useRef({ at: -Infinity, line: "" });
  const completions = useRef<number[]>([]);
  // Camera-only starts get automatic framing and gestures. Turning the
  // speaker back on later must never also grant microphone access.
  const [mode, setMode] = useState<"off" | "voice" | "camera">(
    !direct ? "off" : voice ? "voice" : "camera",
  );
  const handsFree = mode === "voice";
  function setHandsFree(on: boolean) {
    setMode(on ? "voice" : "off");
  }
  const [checkBack, setCheckBack] = useState(false);
  const [check, setCheck] = useState<CheckIn>();
  const [dictating, setDictating] = useState(false);
  const [offerLogging, setOfferLogging] = useState(false);
  const finalPrompt = useRef(false);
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
  const measuring = measuresForm(item.id) && familyOf(item.id) !== "raise";
  const currentSet = work.training
    ? work.training.length + Number(!count)
    : work.priorSets + index + 1;
  const lastTrial = attempts.at(-1);
  const trial =
    lastTrial?.id === item.id &&
    lastTrial.set === currentSet &&
    lastTrial.number === count
      ? lastTrial
      : undefined;
  const comparison = trainerComparison(attempts.at(-2), trial);
  const evidence = reviewFor(
    check?.latestCue ? undefined : attempts.at(-2),
    trial,
  );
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
  const openCoach = supportsConversation();
  const listening = openCoach && controls && stage === "go";
  const zoomHandle: ZoomHandle = useRef(null);
  const {
    conversation,
    activity: voiceActivity,
    observeMotion,
    canPrompt,
  } = useOpenCoach({
    zoomHandle,
    active: listening,
    slower: signal === "pace",
    suppressCheck: !!signal && signal !== "pace",
    encourage:
      tracking &&
      !signal &&
      (!measuresForm(item.id) ||
        !!(
          trial?.metrics &&
          trial.metrics.focus === "repeat" &&
          (trial.metrics.visibility ?? 0) >= 80 &&
          !trial.pathCue &&
          guidance(trial, comparison, lang).kind === "wait"
        )),
    work,
    lang,
    decide,
    observation: () =>
      mechanicsKey(item.id)
        ? repAnswer(
            lang,
            trial === visibleTrial.current ? trial : undefined,
            comparison,
          )
        : undefined,
    handoff: (text, prepared) => openCheck("manual", undefined, text, prepared),
  });
  const silentCamera = mode === "camera" && cam && !blocked && !expired;
  const autoCamera = controls || silentCamera;
  const beforeNext =
    stage === "rest" && !rest && autoCamera && index > 0 && !count;
  const setup = stage === "connecting" || beforeNext;
  const waiting = cam && stage === "go" && !tracking;
  const started = useRef(false);
  const seekingSince = useRef<number | undefined>(undefined);
  const question =
    controls && (signal === "range" || signal === "pace")
      ? prompts(lang).question(signal, work)
      : undefined;
  const correction = signal && (question ?? feedback[lang][signal]);
  const frame = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if ((active || setup || stage === "ready") && cam && !blocked)
      frame.current?.scrollIntoView({ block: "nearest" });
  }, [stage, cam, blocked, active, setup]);
  useFramingVoice(
    !!(cam && canReply && (setup || stage === "go" || stage === "ready")),
    lang,
    item.id,
    alignment,
    () => setWarn(true),
  );
  // A setup problem is never a reason to open a microphone. Stop an
  // unattended camera instead and keep completed work available.
  useEffect(() => {
    if (!autoCamera || (!setup && !waiting)) return;
    const timer = window.setTimeout(() => {
      quiet();
      setHandsFree(false);
      setCam(false);
      setNotice(
        "Camera off after 45 seconds without a clear start. Resume manually or try the camera again.",
      );
      stageTo("pause");
    }, 45000);
    return () => window.clearTimeout(timer);
  }, [autoCamera, setup, waiting]);
  useKeepAwake(autoCamera);
  const orbit = useRepOrbit();
  const tick = useRepSound(controls && stage !== "done");
  useHandsFreeWait(
    !autoCamera
      ? undefined
      : listening || (silentCamera && stage === "go" && tracking)
        ? "silent"
        : stage === "go" && tracking
          ? "moving"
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
      if (stage === "go") stageTo("pause");
      setNotice(
        "Camera off after 45 seconds of inactivity. Your reps are saved.",
      );
    },
    voiceActivity,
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
    if (stage === "ready" || stage === "connecting") {
      snapshot.current = null;
      return;
    }
    // Keep the latest count through in-app navigation even if storage is full.
    const last = snapshot.current;
    snapshot.current = stage === "done" && !unsaved ? null : work;
    try {
      if (snapshot.current)
        localStorage.setItem(draftKey, JSON.stringify(work));
      else localStorage.removeItem(draftKey);
      // Keep local recovery precise, but avoid uploading the whole history
      // for every timer tick. Pause and finish flush pending reps immediately.
      if (stage === "pause" || stage === "done") onCheckpoint(true);
      else if (
        !last ||
        last.index !== work.index ||
        last.count !== work.count ||
        last.plan !== work.plan ||
        work.seconds % 30 === 0
      )
        onCheckpoint(false);
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [stage, work, unsaved, snapshot, draftKey, onCheckpoint]);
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
      finalPrompt.current = false;
      setOfferLogging(false);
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
      if (expired && (active || stage === "pause")) return finish(work);
    }
    if (
      (active && expired) ||
      (stage === "check" && !checking) ||
      (stage === "connecting" && !autoCamera)
    ) {
      setHandsFree(false);
      setCam(false);
      setCheck(undefined);
      stageTo("pause");
    } else if (stage === "rest" && !rest) {
      if (!beforeNext) stageTo("go");
    }
  }, [
    active,
    expired,
    rest,
    stage,
    checking,
    canReply,
    handsFree,
    autoCamera,
    beforeNext,
    index,
    count,
  ]);
  useLayoutEffect(() => {
    setWarn(false);
    if (stage !== "go") {
      started.current = false;
      seekingSince.current = undefined;
    } else if (waiting) seekingSince.current ??= performance.now();
    if (!waiting && !expired && voice && !blocked && !document.hidden) {
      const line = acknowledgement.current;
      const first = closingChange.current;
      closingChange.current = "";
      acknowledgement.current = "";
      if (first || (line && stage === "done" && finalPrompt.current)) {
        const logging = stage === "done" && finalPrompt.current;
        finalPrompt.current = false;
        const ac = new AbortController();
        async function announce() {
          if (first)
            await speakAndWait(
              first,
              lang,
              ac.signal,
              900,
              readyReply.current?.(first, lang),
            ).catch(() => {});
          if (line && !ac.signal.aborted && !document.hidden)
            await speakAndWait(line, lang, ac.signal);
        }
        void announce()
          .then(() => {
            if (logging && !ac.signal.aborted && !document.hidden)
              setOfferLogging(true);
          })
          .catch(() => {
            if (!ac.signal.aborted) setWarn(true);
          });
        return () => ac.abort();
      } else if (line) void addVoice(line);
      else if (stage === "go" && !started.current && !listening)
        void addVoice(cue);
      else if (
        stage === "go" &&
        controls &&
        tracking &&
        seekingSince.current !== undefined &&
        performance.now() - seekingSince.current >= 1250
      )
        void addVoice(framingSpeech(lang, item.id, "ready"));
      seekingSince.current = undefined;
      if (stage === "go") started.current = true;
    }
    return quiet;
  }, [stage, voice, lang, cue, index, blocked, expired, waiting]);
  // Another rep may complete during a spoken question. Open the reply
  // window against the latest committed trial, count and time budget.
  const askAfterCue = useEffectEvent(openCheck);
  // Count through a movement question with the mic off. The next measured
  // rep may resolve it before the network responds or while speech plays.
  // Keep the same job across ticks and repeated evidence of the same change.
  useLayoutEffect(() => {
    if (
      !signal ||
      (listening && signal === "pace") ||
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
          askAfterCue(signal, question);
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
  }, [signal, correction, question, lang, voice, blocked, expired, listening]);
  // Only speak a verified, still-relevant observation. No measurements
  // leave the browser. A new rep, check-in or loss of view cancels playback.
  const cueAttemptAt = useRef(-Infinity);
  useLayoutEffect(() => {
    if (!trial || spokenTrial.current === trial) return;
    spokenTrial.current = trial;
    if (
      !canReply ||
      signal ||
      !tracking ||
      stage !== "go" ||
      document.hidden ||
      !canPrompt()
    )
      return;
    const { kind, topic, line } = guidance(trial, comparison, lang);
    if (kind === "wait") return;
    const changed = kind === "change";
    // A visual comparison is useful even in silent mode. A spoken response
    // must refer to the precise cue that finished playing on the last rep.
    if (
      changed &&
      !confirmedChange(attempts.at(-2), trial, spoken.current, comparison, lang)
    )
      return;
    const prev = priorCue.current;
    const t = performance.now();
    // Debounce failed or interrupted requests. Only a completed cue earns
    // the longer cooldown and a chance to acknowledge the next rep.
    if (
      !changed &&
      (t - cueAttemptAt.current < 6500 ||
        t - prev.at < (prev.line === line ? 18000 : 6500))
    )
      return;
    const job = new AbortController();
    if (!changed) cueAttemptAt.current = t;
    const possible =
      kind === "cue" ? possibleChange(trial, comparison, lang) : undefined;
    if (possible) readyReply.current = warmReaction(possible, lang);
    void speakAndWait(
      line,
      lang,
      job.signal,
      changed ? 900 : 2400,
      changed ? readyReply.current?.(line, lang) : undefined,
    )
      .then(() => {
        if (job.signal.aborted) return;
        if (!changed) priorCue.current = { at: performance.now(), line };
        if (kind === "cue") spoken.current = { trial, topic };
      })
      .catch((error) => {
        if (!job.signal.aborted && error?.name !== "AbortError") setWarn(true);
      });
    return () => job.abort();
  }, [trial, canReply, signal, tracking, stage, lang]);
  function openCheck(
    reason: CheckInReason,
    spokenQuestion?: string,
    initialQuestion?: string,
    prepared?: CheckIn["prepared"],
  ) {
    if (
      !canReply ||
      document.hidden ||
      (deadline !== undefined && Date.now() >= deadline)
    )
      return;
    quiet();
    setCheckBack(false);
    setNotice("");
    // If another correction finished playing on this rep, “why” refers
    // to that new cue. Otherwise compare against the one just addressed.
    const latestCue = !!trial && spoken.current?.trial === trial;
    const observed =
      trial && trial === visibleTrial.current
        ? reviewFor(latestCue ? undefined : attempts.at(-2), trial)
        : undefined;
    setCheck({
      reason,
      lang,
      spokenQuestion,
      initialQuestion,
      prepared,
      canReplay: !!trial?.metrics?.replay && trial === visibleTrial.current,
      evidence: observed && summaryFor(observed),
      latestCue,
      mechanics:
        trial && trial === visibleTrial.current && comparison?.mechanics
          ? { key: comparison.mechanics.key, state: comparison.mechanics.state }
          : undefined,
      repAnswer: mechanicsKey(item.id)
        ? repAnswer(
            lang,
            trial === visibleTrial.current ? trial : undefined,
            comparison,
          )
        : undefined,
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
    if (!autoCamera || document.hidden) return;
    if (action === "stop") {
      quiet();
      decide({ kind: "stop" });
    } else if (stage === "go" || stage === "pause" || stage === "rest") {
      if (silentCamera) {
        if (action === "talk" && stage === "go") stageTo("pause");
        if (action === "resume" && stage === "pause")
          stageTo(rest ? "rest" : "go");
        return;
      }
      if (action === "talk") openCheck("manual");
      else if (stage !== "go")
        decide({ kind: "continue", next: { ...work, rest: 0 } });
    }
  }
  function finish(w: Workout, reviewed = attempts) {
    if (saved.current) return;
    const entry = logWorkout(w, Date.now());
    saved.current = entry;
    setHandsFree(false);
    setCam(false);
    setCheck(undefined);
    if (entry.complete) {
      const focus = lastFocus(reviewed);
      const finalAdvice =
        focus &&
        guidance(
          focus.trial,
          trainerComparison(reviewed.at(-2), focus.trial),
          lang,
        );
      acknowledgement.current = [
        handsFree ? prompts(lang).complete(entry.reps) : "",
        finalAdvice && canReply && finalAdvice.kind !== "change"
          ? finalAdvice.line
          : "",
      ]
        .filter(Boolean)
        .join(" ");
    }
    const failed = entry.reps > 0 && !save(entry);
    finalPrompt.current = !!(
      entry.complete &&
      entry.training?.length &&
      handsFree &&
      canReply &&
      voiceLogging &&
      !failed &&
      !document.hidden
    );
    setUnsaved(failed);
    update(failed ? { ...w, pendingAt: entry.date } : w);
    stageTo("done");
  }
  function add(
    source: "all" | "manual" | "camera",
    sample?: MotionRep,
    metrics?: RepMetrics,
  ) {
    if (
      stage !== "go" ||
      blocked ||
      document.hidden ||
      (deadline !== undefined && Date.now() >= deadline)
    )
      return;
    if (
      source === "camera" &&
      (item.id === 4 || familyOf(item.id) === "raise")
    ) {
      const time = performance.now();
      setFast(lastRep.current > 0 && time - lastRep.current < 1200);
      lastRep.current = time;
    } else {
      lastRep.current = 0;
      setFast(false);
    }
    let reviewed = attempts;
    const next = record(work, source);
    if (source === "camera" && measuresForm(item.id)) {
      const nextTrial: Trial = {
        id: item.id,
        set: currentSet,
        number: count + 1,
        metrics,
      };
      reviewed = appendTrial(attempts, nextTrial);
      const assessed = reviewed.at(-1)!;
      const followUp = trainerComparison(lastTrial, assessed);
      const current = withPathCue(assessed, followUp);
      reviewed[reviewed.length - 1] = current;
      visibleTrial.current = current;
      const response = responseToCue(trial, spoken.current, followUp);
      const heard = response !== undefined;
      const change = confirmedChange(
        trial,
        current,
        spoken.current,
        followUp,
        lang,
      );
      const resolved = !!change;
      if (
        change &&
        (finished(next) || next.rest) &&
        canReply &&
        canPrompt() &&
        tracking
      )
        closingChange.current = change;
      const clean =
        cleanRep(current) && followUp?.mechanics?.state !== "repeated";
      orbit.finish(clean ? "clean" : "count");
      tick(
        !metrics ? "unclear" : resolved ? "changed" : clean ? "clean" : "count",
        clean,
      );
      setAttempts(reviewed);
      if (keepForm && next.training && metrics) {
        try {
          captureForm(prefix, work.id, next.training, metrics, heard, resolved);
        } catch {
          historyError(true);
        }
      }
    } else if (source === "camera") {
      orbit.finish(item.id === handTestId ? "hand" : "count");
      tick(item.id === handTestId ? "clean" : "count");
    }
    completions.current =
      sample && !next.rest
        ? [...completions.current.slice(-3), performance.now()]
        : [];
    // Don't speak an earlier exercise's cue over a manual finish.
    if (finished(next))
      return finish(
        next,
        source === "camera" && measuresForm(item.id) ? reviewed : [],
      );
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
    if (stage === "ready" || stage === "connecting") return close();
    if (stage === "check") {
      setHandsFree(false);
      setCheck(undefined);
    }
    previous.current =
      stage === "adjust" || stage === "check" ? "pause" : stage;
    stageTo("confirm");
  }
  function onAlignment(status: Alignment | null) {
    setAlignment(status);
    if (status !== "ready") {
      visibleTrial.current = undefined;
      lastRep.current = 0;
      completions.current = [];
      setFast(false);
      setSamples((list) => (list.length ? [] : list));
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
          {orbit.view(false)}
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
        {historyFailed && (
          <small role="alert">
            Some movement data couldn’t be saved. Check browser storage.
          </small>
        )}
        {!unsaved && saved.current?.training && (
          <SetEditor
            log={edited ?? saved.current}
            synced={synced}
            lang={lang}
            autoDictate={offerLogging && canReply && voiceLogging}
            dictateBlocked={blocked || recap === "Preparing recap…"}
            onDictating={setDictating}
            save={(old, next) => {
              if (!saveWeights(old, next)) return false;
              currentEntry(next);
              saved.current = next;
              return true;
            }}
          />
        )}
        {recap && <p>{recap}</p>}
        <FormReport attempts={attempts} lang={lang} />
        {warn && <small>Voice unavailable.</small>}
        <div className="actions">
          {total > 0 && (
            <button
              className="secondary"
              disabled={dictating || recap === "Preparing recap…"}
              onClick={summary}
            >
              Get Sarvam recap
            </button>
          )}
          {unsaved && (
            <button
              className="secondary"
              onClick={() => {
                if (saved.current && save(saved.current)) {
                  setUnsaved(false);
                }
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
      (autoCamera &&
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
          {stage === "ready" || stage === "connecting" ? "Back" : "End workout"}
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
              zoomHandle={zoomHandle}
              id={item.id}
              lang={lang}
              trial={trial === visibleTrial.current ? trial : undefined}
              comparison={
                trial === visibleTrial.current ? comparison : undefined
              }
              cueCheck={
                !!checking &&
                (check?.mechanics?.state === "repeated" ||
                  !!(check?.evidence && trial?.pathCue))
              }
              cueStatus={
                trial === visibleTrial.current ? evidence?.status : undefined
              }
              voiceQuestions={controls}
              active={showCamera}
              counting={stage === "go"}
              resetKey={[index, work.banked, total - work.camera].join("-")}
              onProgress={(value, neutral) => {
                orbit.progress(value);
                observeMotion(!!neutral);
              }}
              onRep={(sample, metrics) => add("camera", sample, metrics)}
              onAlignment={onAlignment}
              mode={
                setup
                  ? "setup"
                  : stage === "go" || stage === "ready"
                    ? "preview"
                    : "paused"
              }
              onControl={autoCamera ? control : undefined}
              onReady={() => {
                if (!setup || document.hidden) return;
                if (silentCamera || (openCoach && controls)) stageTo("go");
                else if (controls)
                  openCheck(beforeNext ? "afterRest" : "ready");
              }}
              onFailure={() => {
                if (autoCamera) {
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
            <MovementGuide key={item.id} id={item.id} compact />
          )}
          {orbit.view(showCamera && stage === "go")}
          {showCamera && stage === "go" && (
            <div className="frame-count" aria-hidden="true">
              <b key={count}>{count}</b> / {item.reps}
            </div>
          )}
          {(stage === "adjust" || stage === "pause" || checking) && (
            <div className="frame-state">
              <Pause size={16} />
              Paused · {repText(total)} logged
            </div>
          )}
        </div>
        {setup ? (
          <section className="panel player setup">
            <b className="eyebrow">HANDS-FREE · MIC OFF</b>
            <h2>{move.name}</h2>
            <b>{move.view} view · Camera setup</b>
            <p>
              {framingSpeech("en-IN", item.id, "start")}{" "}
              {openCoach && controls
                ? "Counting and the microphone start once you’re in position."
                : silentCamera
                  ? "Counting starts automatically once you’re in position."
                  : "Forma will ask you to begin when the camera has a clear view."}
            </p>
            <small>
              Hold a thumbs down to stop. Video stays on this device.
              {!silentCamera &&
                measuresForm(item.id) &&
                " A double tick marks a change after a cue. A low tick means counted without a score."}
            </small>
            {warn && (
              <small role="alert">
                Follow the on-screen directions. Voice is unavailable.
              </small>
            )}
            <button
              className="secondary"
              onClick={() => {
                quiet();
                setHandsFree(false);
                setCam(false);
                stageTo(beforeNext ? "go" : "ready");
              }}
            >
              Use manual counting
            </button>
          </section>
        ) : checking && check ? (
          <HandsFree
            work={work}
            check={check}
            decide={decide}
            replayTrial={check.canReplay ? trial : undefined}
            review={check.evidence ? evidence : undefined}
          />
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
            <progress
              aria-label="Workout progress"
              value={index + count / item.reps}
              max={sets}
            />
            {stage === "rest" && <h1>Rest · {clock(rest)}</h1>}
            <h2>
              {stage === "rest" ? "Up next · " : ""}
              {move.name}
            </h2>
            {item.kg !== undefined && (
              <small className="set-load">Planned load · {item.kg} kg</small>
            )}
            {stage !== "confirm" && (
              <p
                className={signal ? "pace" : ""}
                aria-live="polite"
                lang={htmlLang(lang)}
              >
                {correction ||
                  (lang === "en-IN" && item.id >= 9 ? move.tip : cue)}
              </p>
            )}
            {stage === "ready" && (
              <small>
                {move.view} view ·{" "}
                {cam
                  ? tracking
                    ? "Ready to begin."
                    : "Wait for Camera ready before your first rep."
                  : "Keep your whole body visible."}
              </small>
            )}
            <div className="row count-row">
              <div className="tally">
                <b key={count}>{count}</b> / {repText(item.reps)}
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
              <button
                className="primary"
                onClick={() => {
                  setAlignment(null);
                  stageTo("go");
                }}
              >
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
            {showCamera && measuring && stage === "go" && (
              <MotionSummary
                id={item.id}
                samples={samples}
                tracking={tracking}
              />
            )}
            {(stage === "rest" || stage === "pause") &&
              lastTrial?.metrics?.replay && (
                <ReplayReview attempts={attempts} lang={lang} />
              )}
            {showCamera &&
              measuresForm(item.id) &&
              (stage === "go" || stage === "ready") && <ScoreHelp />}
            {stage === "confirm" ? (
              <>
                <p id="end-confirmation">
                  End now? Completed reps will be saved.
                </p>
                <div className="actions">
                  <button
                    autoFocus
                    aria-describedby="end-confirmation"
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
                {silentCamera && (
                  <small>
                    Camera only · Mic off. Hold a V sign to pause, a thumbs up
                    to resume or a thumbs down to stop.
                  </small>
                )}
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
                              {listening ? (
                                <>
                                  <Mic size={16} /> Mic on · Ask anytime
                                </>
                              ) : (
                                <>
                                  <MicOff size={16} />{" "}
                                  {question ? "Counting" : "Hands-free"} · Mic
                                  off
                                </>
                              )}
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
                          {listening && <p role="status">{conversation}</p>}
                          {controls && !listening && (
                            <GestureHelp
                              paused={stage === "pause"}
                              checkBack={checkBack}
                            />
                          )}
                          {!listening && stage !== "rest" && (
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
                                setCam(true);
                                setHandsFree(true);
                                stageTo("connecting");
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
                            Mic on during sets. Audio streams to Sarvam,
                            including background voices. Say “stop” while
                            listening to end.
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
                    if (silentCamera) setMode("off");
                    setCam(!cam);
                    setSamples([]);
                  }}
                >
                  <Cam size={18} />
                  {!autoCamera && (stage === "pause" || stage === "rest")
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
