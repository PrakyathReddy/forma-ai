import { lazy, Suspense, useEffect, useMemo, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  Box,
  Move3D,
  ChartNoAxesColumn,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Dumbbell,
  Globe2,
  House,
  Hand,
  Layers,
  Mic,
  Minus,
  Plus,
  Play,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
  CalendarDays,
  Flame,
  Timer,
  ScanLine,
  Moon,
  Bookmark,
} from "lucide-react";
import {
  initial,
  htmlLang,
  languages,
  minutes,
  maxPlanItems,
  moves,
  validPlan,
  type Lang,
  type Plan,
} from "./domain";
import { Session } from "./Session";
import { Account } from "./Account";
import { useAccount } from "./auth";
import { syncEnabled, useWorkoutSync } from "./useWorkoutSync";
import { measuresForm } from "./formMetrics";
import { repExample, cueExample } from "./repExample";
import { ReplayReview } from "./ReplayReview";
import { HandPractice } from "./HandPractice";
import {
  logWorkout,
  recover,
  startWorkout,
  totalReps,
  type Workout,
} from "./workout";
import { voiceAgentReady } from "./VoiceAgent";
import "./coachingTools.css";
import { PreparePlan } from "./PreparePlan";
import { GuideAudio } from "./GuideAudio";
import { mechanicsKey } from "./biomechanics";
import { DocumentPlan } from "./DocumentPlan";
import { Coach, type CoachActions } from "./Coach";
import {
  BackupBar,
  BackupEditor,
  defaultLimits,
  type Draft,
} from "./BackupPanel";
import { durationSeconds } from "./backup";
import {
  repText,
  dayOf,
  historyFor,
  validMemory,
  sameRoutine,
  sameBackup,
  type Memory,
  type Log,
  type Backup,
} from "./memory";
import { Photo } from "./Photo";
import { MovementGuide } from "./MovementGuide";
import {
  MoveSearch,
  matchesMove,
  ProfileInfo,
  singleTitle,
  groupedMoves,
} from "./cameraPicker";
import { quiet } from "./voice";
import "@fontsource-variable/manrope";
import "@fontsource/anton/latin-400.css";
import "./style.css";
import "./habits.css";
import "./training.css";
import "./studio.css";
import { Progress } from "./ActivityView";
import { hasStudy3D } from "./study3d.ts";
import "./studioEdition.css";
import "./insights.css";
import "./cameraPicker.css";
import { ledgerMatches } from "./training";
import {
  eraseHistory,
  finishHistory,
  pruneHistory,
  withHistory,
} from "./movementHistory";
import { FormConsent } from "./TrainingInsights";
const ExerciseLibrary = lazy(() =>
  import("./ExerciseLibrary")
    .then((m) => ({ default: m.ExerciseLibrary }))
    .catch(() => ({
      default: () => (
        <p role="alert">
          The library couldn’t load. Switch to Camera workouts or reload.
        </p>
      ),
    })),
);
const Study3D = lazy(() =>
  import("./Study3D.tsx")
    .then((m) => ({ default: m.Study3D }))
    .catch(() => ({
      default: () => (
        <p role="alert">
          The 3D viewer couldn’t load. Switch to Joint angles or reload to
          retry.
        </p>
      ),
    })),
);

const read = <T,>(key: string, defaultValue: T): T => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? defaultValue;
  } catch {
    return defaultValue;
  }
};
function useLocal<T>(key: string, fallback: T) {
  const [v, set] = useState<T>(() => read(key, fallback));
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch {
      console.warn("Device storage unavailable");
    }
  }, [key, v]);
  return [v, set] as const;
}
const nav = [
  ["Studio", House],
  ["Exercises", Dumbbell],
  ["Activity", ChartNoAxesColumn],
] as const;
function Week({ logs, open }: { logs: Log[]; open: () => void }) {
  const now = new Date();
  const days = Array.from(
    { length: 7 },
    (_, i) =>
      new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + i - ((now.getDay() + 6) % 7),
      ),
  );
  const week = logs.filter(
    (l) => l.date >= days[0].getTime() && l.date <= Date.now(),
  );
  return (
    <aside className="panel week">
      <div className="row">
        <h2>This week</h2>
        <button className="link" aria-label="View activity" onClick={open}>
          View progress <ArrowUpRight size={16} />
        </button>
      </div>
      <div className="days">
        {days.map((day, i) => {
          const trained = week.some(
            (l) => new Date(l.date).toDateString() === day.toDateString(),
          );
          return (
            <div
              key={i}
              className={
                (day.toDateString() === now.toDateString() ? "today " : "") +
                (trained ? "trained" : "")
              }
            >
              <span>{"MTWTFSS"[i]}</span>
              <b>{trained ? <Check size={17} /> : day.getDate()}</b>
            </div>
          );
        })}
      </div>
      <div className="numbers">
        {(
          [
            [Dumbbell, week.length, "Sessions"],
            [
              Timer,
              Math.round(week.reduce((v, x) => v + x.seconds, 0) / 60),
              "Minutes",
            ],
            [Flame, week.reduce((v, x) => v + x.reps, 0), "Reps"],
          ] as const
        ).map(([Icon, n, key]) => (
          <div key={key}>
            <b>{n}</b>
            <small>
              <Icon size={14} />
              {key}
            </small>
          </div>
        ))}
      </div>
    </aside>
  );
}
function Step({
  n,
  set,
  min = 1,
  max = 30,
  label,
}: {
  n: number;
  set: (n: number) => void;
  min?: number;
  max?: number;
  label: string;
}) {
  return (
    <div className="step">
      <button
        disabled={n <= min}
        aria-label={"Decrease " + label}
        onClick={() => set(n - 1)}
      >
        <Minus size={14} />
      </button>
      <b>{n}</b>
      <button
        disabled={n >= max}
        aria-label={"Increase " + label}
        onClick={() => set(n + 1)}
      >
        <Plus size={14} />
      </button>
    </div>
  );
}
function Editor({ plan, apply }: { plan: Plan; apply: (p: Plan) => void }) {
  const [draft, edit] = useState(plan);
  const [query, search] = useState("");
  const [selected, onlySelected] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const setQuery = (q: string) => {
    search(q);
    list.current?.scrollTo(0, 0);
  };
  const full = draft.items.length >= maxPlanItems;
  const visible = moves
    .map((_, id) => id)
    .filter(
      (id) =>
        matchesMove(id, query) &&
        (!selected || draft.items.some((x) => x.id === id)),
    );
  // Keep the list stable as boxes are checked. Reorder only when changing
  // to the selection view, where the order follows the planned workout.
  if (selected)
    visible.sort(
      (a, b) =>
        draft.items.findIndex((x) => x.id === a) -
        draft.items.findIndex((x) => x.id === b),
    );
  return (
    <>
      <h2>Edit workout</h2>
      <input
        className="title"
        aria-label="Workout name"
        value={draft.title}
        maxLength={32}
        onChange={(e) => edit({ ...draft, title: e.target.value })}
      />
      <div className="row option">
        Rounds
        <Step
          label="rounds"
          n={draft.rounds}
          set={(rounds) => edit({ ...draft, rounds })}
          max={4}
        />
      </div>
      <div className="move-choices">
        <MoveSearch
          label="Search workout exercises"
          value={query}
          onChange={setQuery}
        />
        <button
          aria-pressed={selected}
          onClick={() => {
            onlySelected(!selected);
            setQuery("");
          }}
        >
          Selected · {draft.items.length}/{maxPlanItems}
        </button>
      </div>
      {full && (
        <small role="status">
          Remove an exercise to make room for another.
        </small>
      )}
      <div className="move-options" ref={list}>
        {!visible.length && (
          <p role="status">
            {selected && !draft.items.length
              ? "Choose an exercise in the full list."
              : "No exercises match."}
          </p>
        )}
        {visible.map((id) => {
          const move = moves[id];
          const item = draft.items.find((x) => x.id === id);
          return (
            <div key={id}>
              <div className="row option">
                <label>
                  <input
                    type="checkbox"
                    checked={!!item}
                    disabled={!item && full}
                    onChange={() =>
                      edit({
                        ...draft,
                        items: item
                          ? draft.items.filter((x) => x.id !== id)
                          : [...draft.items, { id, reps: 10 }],
                      })
                    }
                  />
                  {move.name}
                </label>
                {item && (
                  <Step
                    n={item.reps}
                    label={move.name}
                    set={(reps) =>
                      edit({
                        ...draft,
                        items: draft.items.map((x) =>
                          x === item ? { ...x, reps } : x,
                        ),
                      })
                    }
                  />
                )}
              </div>
              {item && id >= 5 && (
                <label className="plan-load">
                  Target weight (kg)
                  <input
                    aria-label={move.name + " target kg"}
                    placeholder="Optional"
                    type="number"
                    step="0.01"
                    min="0.01"
                    max="1000"
                    value={item.kg ?? ""}
                    onChange={(event) => {
                      const kg =
                        event.target.value === ""
                          ? undefined
                          : Number(event.target.value);
                      edit({
                        ...draft,
                        items: draft.items.map((x) =>
                          x === item ? { ...item, kg } : x,
                        ),
                      });
                    }}
                  />
                </label>
              )}
            </div>
          );
        })}
      </div>
      <div className="row foot">
        <button
          className="link"
          onClick={() => {
            edit(initial);
            onlySelected(false);
            setQuery("");
          }}
        >
          <RotateCcw size={16} />
          Reset
        </button>
        <button
          disabled={!validPlan(draft)}
          className="primary"
          onClick={() => apply(draft)}
        >
          Save workout
        </button>
      </div>
    </>
  );
}
function FormSetup({
  start,
  voice,
  exampleOpen,
  cueOpen,
  lang,
}: {
  start: (plan: Plan) => void;
  voice: boolean;
  exampleOpen: boolean;
  cueOpen: boolean;
  lang: Lang;
}) {
  const [id, select] = useState(cueOpen ? 1 : 6);
  const [reps, set] = useState(8);
  const [demo, showDemo] = useState(exampleOpen || cueOpen);
  const [explain, setExplain] = useState(cueOpen);
  const demoAvailable = hasStudy3D(id);
  const example = useMemo(
    () =>
      demo && demoAvailable
        ? explain && id === 1
          ? cueExample()
          : repExample(id)
        : [],
    [demo, demoAvailable, explain, id],
  );
  const move = moves[id];
  return (
    <div className="form-setup">
      <div className="eyebrow">
        <ScanLine size={17} /> One set
      </div>
      <h2>Live form coach</h2>
      <label>
        Exercise
        <select
          aria-label="Exercise to track"
          value={id}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (!hasStudy3D(next)) showDemo(false);
            setExplain(false);
            select(next);
          }}
        >
          {groupedMoves.map(([title, ids]) => (
            <optgroup key={title} label={title}>
              {ids.map((i) => (
                <option value={i} key={i}>
                  {moves[i].name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      {demo ? (
        <ReplayReview
          key={id + ":" + explain}
          attempts={example}
          illustration
          cueDemo={explain}
          lang={lang}
        />
      ) : (
        <MovementGuide key={id} id={id} />
      )}
      {demoAvailable && (
        <button
          className="rep-preview"
          aria-pressed={demo}
          onClick={() => showDemo(!demo)}
        >
          <Layers size={16} />
          {demo ? "Back to exercise guide" : "Compare two example reps"}
        </button>
      )}
      {demo && id === 1 && (
        <button className="rep-preview" onClick={() => setExplain(!explain)}>
          <ScanLine size={15} />
          {explain ? "Compare two example reps" : "Explore a coaching cue"}
        </button>
      )}
      {!demo && (
        <>
          <ProfileInfo id={id} />
          {demoAvailable && <p>{move.tip}</p>}
        </>
      )}
      <div className="row">
        <b>Reps</b>
        <Step n={reps} set={set} label="form reps" />
      </div>
      <button
        className="primary"
        onClick={() =>
          start({ title: singleTitle(id), items: [{ id, reps }], rounds: 1 })
        }
      >
        <ScanLine size={18} />
        Open camera preview
      </button>
      <small>
        Joint replays stay on this screen until you leave the workout. Video
        stays on your device. Calibrate height for estimated travel.{" "}
        {voice
          ? "Voice cues are on. The mic stays off until you choose hands-free."
          : "Voice cues are off. Use the speaker to enable coaching."}
      </small>
    </div>
  );
}
function Root() {
  const account = useAccount();
  if (!account.ready)
    return (
      <main className="wrap" role="status">
        Checking your session…
      </main>
    );
  return <App key={account.user?.id ?? "guest"} account={account} />;
}

function App({ account }: { account: ReturnType<typeof useAccount> }) {
  // Keep the original guest keys. A change of identity remounts the entire
  // workout tree, including active media streams and any unsaved UI state.
  const prefix = account.user
    ? "forma.user." + account.user.id + "."
    : "forma.";
  const draftKey = prefix + "inProgress";
  const [accountOpen, setAccountOpen] = useState(false);
  const [in3D, changeView] = useState(false);
  const [initialPanel, setInitialPanel] = useState("Overview");
  const [example, changeExample] = useState(false);
  const [library, browse] = useState(false);
  const [keepForm, consent] = useState(
    () => read<boolean>(prefix + "keepForm", false) === true,
  );
  const [formError, reportFormError] = useState("");
  function toggleHistory() {
    if (
      keepForm &&
      !confirm(
        "Turn off movement history and delete all saved movement summaries for this profile in this browser? Workout totals will stay.",
      )
    )
      return;
    try {
      if (keepForm) eraseHistory(prefix);
      localStorage.setItem(prefix + "keepForm", JSON.stringify(!keepForm));
      consent(!keepForm);
      reportFormError("");
    } catch {
      reportFormError(
        "Couldn’t change movement history. Check browser storage.",
      );
    }
  }
  useEffect(() => {
    const refresh = (e: StorageEvent) => {
      if (!e.key || e.key === prefix + "keepForm")
        consent(read<boolean>(prefix + "keepForm", false) === true);
    };
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, [prefix]);
  const [group, filter] = useState("All");
  const [cameraQuery, searchCamera] = useState("");
  const [formOnly, limitToForm] = useState(false);
  const cameraIds = moves
    .map((_, id) => id)
    .filter(
      (id) =>
        (group === "All" || group === moves[id].group) &&
        matchesMove(id, cameraQuery) &&
        (!formOnly || measuresForm(id)),
    );
  const clearCamera = () => {
    filter("All");
    searchCamera("");
    limitToForm(false);
  };
  const [page, go] = useState(0),
    [modal, show] = useState<
      | number
      | "prepare"
      | "import"
      | "settings"
      | "edit"
      | "backup"
      | "replace"
      | "form"
      | "replay"
      | "cue"
      | null
    >(null),
    [sessionSound, setSessionSound] = useState<boolean | null>(null),
    [draft, setDraft] = useState<Draft>(),
    [today, setToday] = useState(() => dayOf(Date.now()));
  const coach = useRef<CoachActions>(null);
  // Consent is scoped to this visit and is never copied through account sync.
  const [openCoach, setOpenCoach] = useState(false);
  const [liveQuestions, setLiveQuestions] = useState(false);
  const [voiceLogging, setVoiceLogging] = useState(false);
  const [connection, setConnection] = useState<
    "idle" | "checking" | "unavailable"
  >("idle");
  const checkingAgent = useRef<AbortController | null>(null);
  useEffect(() => {
    setConnection("idle");
    return () => checkingAgent.current?.abort();
  }, [modal, prefix]);
  async function optIntoLive(checked: boolean) {
    checkingAgent.current?.abort();
    setLiveQuestions(false);
    if (!checked) {
      setConnection("idle");
      return;
    }
    const ac = (checkingAgent.current = new AbortController());
    setConnection("checking");
    const ok = await voiceAgentReady(ac.signal);
    if (ac.signal.aborted) return;
    setConnection(ok ? "idle" : "unavailable");
    setLiveQuestions(ok);
  }
  useEffect(() => {
    setLiveQuestions(false);
    setOpenCoach(false);
    setVoiceLogging(false);
  }, [prefix]);

  useEffect(() => {
    function refresh() {
      setToday(dayOf(Date.now()));
    }
    const timer = setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const [plan, setPlan] = useLocal<Plan>(prefix + "plan", initial),
    [storedLang, setLang] = useLocal<Lang>(prefix + "lang", "en-IN"),
    [voice, setVoice] = useLocal(prefix + "voice", true),
    [logs, setLogs] = useState<Log[]>(() => read(prefix + "activity", [])),
    [stored, memorize] = useLocal<Memory | null>(prefix + "memory", null),
    [restDay, setRestDay] = useLocal<number | null>(prefix + "restDay", null);
  const lang =
    typeof storedLang === "string" && Object.hasOwn(languages, storedLang)
      ? storedLang
      : "en-IN";
  const memory = validMemory(stored) ? stored : null;
  const history = historyFor(logs, memory, today);
  const resting = today === restDay;
  // A synced checkpoint must be reconciled before the person resumes it.
  // Never start the camera, mic or a timer on the receiving device.
  const [syncAtStart] = useState(() => !!account.user && syncEnabled(prefix));
  const [session, run] = useState<{
    initial: Workout;
    restored: boolean;
    handsFree?: boolean;
    previewCamera?: boolean;
    cue?: string;
  } | null>(() => {
    if (syncAtStart) return null;
    const initial = recover(read(draftKey, null), logs);
    return initial ? { initial, restored: true } : null;
  });
  const [practice, setPractice] = useState(
    () =>
      !session && new URLSearchParams(location.search).get("test") === "hand",
  );
  const [paused, setPaused] = useState<Workout | null>(() =>
    syncAtStart ? recover(read(draftKey, null), logs) : null,
  );
  const snapshot = useRef<Workout | null>(null);
  const pending = useRef<{
    choice?: Backup;
    handsFree: boolean;
    solo?: Plan;
  } | null>(null);
  const [writeFailed, setWriteFailed] = useState(false);
  // Finish the write before allowing the session to delete its recovery copy.
  function save(next: Log[]) {
    try {
      localStorage.setItem(prefix + "activity", JSON.stringify(next));
    } catch {
      setWriteFailed(true);
      return false;
    }
    setWriteFailed(false);
    setLogs(next);
    return true;
  }
  // Another tab may have received new history while this one was mid-set.
  const latestLogs = () => read<Log[]>(prefix + "activity", logs);
  function saveSession(log: Log) {
    const entry = {
      ...log,
      memoryId: log.memoryId === memory?.id ? log.memoryId : undefined,
    };
    const ok = save([
      entry,
      ...latestLogs().filter((x) => x.sessionId !== entry.sessionId),
    ]);
    if (ok && keepForm) {
      try {
        finishHistory(prefix, entry);
      } catch {
        reportFormError(
          "Workout saved. Movement history could not be saved. Check browser storage.",
        );
      }
    }
    return ok;
  }
  function saveWeights(old: Log, next: Log) {
    const latest = latestLogs();
    const index = latest.findIndex(
      (l) => l.sessionId && l.sessionId === old.sessionId,
    );
    if (
      index < 0 ||
      JSON.stringify(old.training) !== JSON.stringify(latest[index].training) ||
      !next.training ||
      !ledgerMatches(
        next.training,
        old.reps,
        old.camera,
        old.sets,
        old.exerciseReps,
      )
    )
      return false;
    latest[index] = { ...latest[index], training: next.training };
    return save([...latest]);
  }
  const enriched = useMemo(
    () => (keepForm ? withHistory(logs, prefix) : logs),
    [prefix, logs, keepForm, session],
  );
  useEffect(() => {
    if (!keepForm) return;
    try {
      pruneHistory(prefix, latestLogs());
    } catch {
      reportFormError(
        "Local movement history could not be updated. Check browser storage.",
      );
    }
  }, [logs, prefix, keepForm]);
  const running = !!session || practice;
  const workoutSync = useWorkoutSync(
    account.user?.id,
    running || modal !== null || writeFailed,
    (data) => {
      setPlan(data.plan);
      memorize(data.memory);
      setRestDay(data.restDay);
      setLogs(data.activity);
      if (data.activity.length && !logs.length) changeExample(false);
      setPaused(data.inProgress);
    },
  );
  const { sync } = workoutSync;
  const [opening, setOpening] = useState(syncAtStart);
  useEffect(() => {
    if (
      !["pending", "syncing", "off"].includes(workoutSync.state.status) ||
      !sync.enabled
    )
      setOpening(false);
  }, [workoutSync.state.status, sync]);
  useEffect(() => {
    sync.schedule();
  }, [sync, plan, stored, restDay, logs]);

  // A shared example link must never start the camera, replace a recovered
  // set or open over the separate hand test.
  useEffect(() => {
    const url = new URL(location.href);
    if (!running && url.searchParams.get("view") === "camera") {
      go(1);
      const id = moves.findIndex(
        (m) => m.slug === url.searchParams.get("exercise"),
      );
      if (id >= 0) inspect(id);
      url.searchParams.delete("view");
      url.searchParams.delete("exercise");
      window.history.replaceState(window.history.state, "", url);
    } else if (!running && url.searchParams.get("view") === "library") {
      go(1);
      browse(true);
      url.searchParams.delete("view");
      window.history.replaceState(window.history.state, "", url);
    } else if (!running && url.searchParams.get("demo") === "3d") {
      go(1);
      inspect(0, true);
      url.searchParams.delete("demo");
      window.history.replaceState(window.history.state, "", url);
    } else if (
      !running &&
      (url.searchParams.get("demo") === "progress" ||
        url.searchParams.get("view") === "activity")
    ) {
      go(2);
      const panel = url.searchParams.get("panel");
      if (panel === "muscles" || panel === "form" || panel === "insights") {
        setInitialPanel(
          { muscles: "3D muscles", form: "Form history", insights: "Insights" }[
            panel
          ],
        );
        url.searchParams.delete("panel");
      }
      changeExample(url.searchParams.get("demo") === "progress");
      url.searchParams.delete("demo");
      url.searchParams.delete("view");
      window.history.replaceState(window.history.state, "", url);
    } else if (
      !running &&
      ["replay", "cue"].includes(url.searchParams.get("demo") ?? "")
    ) {
      show(url.searchParams.get("demo") === "cue" ? "cue" : "replay");
      url.searchParams.delete("demo");
      window.history.replaceState(window.history.state, "", url);
    }
  }, []);
  function inspect(id: number, spatial = false) {
    changeView(spatial && hasStudy3D(id));
    show(id);
  }
  const formOpen = modal === "form" || modal === "replay" || modal === "cue";
  const sound = session
    ? (sessionSound ??
      (session.restored || session.initial.limits.quiet ? false : voice))
    : voice;
  function toggleSound(enabled: boolean) {
    quiet();
    if (session) setSessionSound(enabled);
    else setVoice(enabled);
  }
  function navigate(destination: number) {
    if (destination !== 1) {
      clearCamera();
      browse(false);
    }
    quiet();
    if (session) {
      setPaused(recover(snapshot.current, logs));
      run(null);
    }
    setPractice(false);
    const url = new URL(location.href);
    if (url.searchParams.get("test") === "hand") {
      url.searchParams.delete("test");
      window.history.replaceState(window.history.state, "", url);
    }
    setInitialPanel("Overview");
    if (destination === 2) changeExample(!logs.length);
    go(destination);
    window.scrollTo(0, 0);
  }
  const dialog = useRef<HTMLDialogElement>(null);
  const editingWithCoach = useRef<Backup | null>(null);
  useEffect(() => {
    if (modal !== null) {
      quiet();
      dialog.current?.showModal();
      dialog.current?.scrollTo(0, 0);
    } else {
      dialog.current?.close();
      if (editingWithCoach.current) {
        coach.current?.adapt(editingWithCoach.current);
        editingWithCoach.current = null;
      }
    }
  }, [modal]);
  function apply(p: Plan, silent = false) {
    if (silent) toggleSound(false);
    setPlan(p);
    show(null);
    go(0);
    window.scrollTo(0, 0);
  }
  function resumePaused() {
    if (!paused) return;
    quiet();
    show(null);
    setSessionSound(null);
    run({ initial: paused, restored: true });
    setPaused(null);
    window.scrollTo(0, 0);
  }
  function start(choice?: Backup, handsFree = false, solo?: Plan) {
    quiet();
    if (paused?.pendingAt !== undefined) return resumePaused();
    if (paused && totalReps(paused)) {
      pending.current = { choice, handsFree, solo };
      show("replace");
      return;
    }
    begin(choice, handsFree, solo);
  }
  function begin(choice?: Backup, handsFree = false, solo?: Plan) {
    show(null);
    setPaused(null);
    const memoryId =
      choice && memory && sameBackup(memory, choice) ? memory.id : undefined;
    setSessionSound(choice?.limits.quiet ? false : null);
    run({
      initial: startWorkout(solo ?? plan, choice, memoryId),
      previewCamera: !!solo,
      restored: false,
      handsFree,
      cue: choice?.cue,
    });
    window.scrollTo(0, 0);
  }
  function backupEditor(
    choice?: Backup,
    editing = false,
    completedAt?: number,
  ) {
    quiet();
    setDraft({
      base: choice?.plan ?? plan,
      limits: choice?.limits ?? defaultLimits,
      cue: choice?.cue ?? "",
      editing,
      completedAt,
    });
    show("backup");
  }
  function rememberCompleted(date: number, work: Workout) {
    const limits = {
      ...work.limits,
      seconds: Math.max(15, durationSeconds(work.plan)),
    };
    const cue = work.adapted ? "" : (session?.cue ?? "");
    backupEditor({ plan: work.plan, limits, cue }, false, date);
  }
  function remember(choice: Backup) {
    const id =
      memory && sameBackup(memory, choice) ? memory.id : crypto.randomUUID();
    memorize({ ...choice, id });
    if (draft?.completedAt && session && sameRoutine(draft.base, choice.plan)) {
      save(
        latestLogs().map((l) =>
          l.sessionId === session.initial.id && l.complete
            ? { ...l, memoryId: id }
            : l,
        ),
      );
    }
    show(null);
    run(null);
    go(0);
  }
  function forget() {
    if (
      !confirm(
        "Forget the backup and its note? Your workout history will stay.",
      )
    )
      return;
    quiet();
    memorize(null);
    setDraft(undefined);
    save(latestLogs().map(({ memoryId, ...entry }) => entry));
    show(null);
  }
  function rest() {
    quiet();
    setRestDay(dayOf(Date.now()));
    show(null);
    window.scrollTo(0, 0);
  }
  const week = <Week logs={logs} open={() => navigate(2)} />;
  const dateLabel = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const langSelect = (
    <label className="language">
      <Globe2 size={17} />
      <span lang={htmlLang(lang)}>{languages[lang]}</span>
      <ChevronDown size={15} />
      <select
        aria-label="Coaching language"
        value={lang}
        onChange={(e) => {
          quiet();
          setLang(e.target.value as Lang);
        }}
      >
        {Object.entries(languages).map(([code, name]) => (
          <option key={code} value={code} lang={htmlLang(code)}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
  if (opening)
    return (
      <main className="wrap" role="status">
        Checking for newer workouts…
      </main>
    );
  return (
    <>
      <header className={running ? "in-workout" : "masthead"}>
        <div className="wrap header">
          <button
            className="brand"
            title="Go to Studio"
            onClick={() => navigate(0)}
          >
            <img src="/forma.svg" alt="" />
            Forma <span>AI</span>
          </button>
          {!running && !page && !resting && (
            <h1 className="strapline">
              Precision personal training. <em>Completely hands-free.</em>
            </h1>
          )}
          {!running && (
            <nav>
              {nav.map(([name, Icon], i) => (
                <button
                  key={i}
                  aria-current={page === i ? "page" : undefined}
                  onClick={() => navigate(i)}
                >
                  <Icon size={17} />
                  {name}
                </button>
              ))}
            </nav>
          )}
          <div className="tools">
            {langSelect}
            <button
              className="icon"
              aria-label="Settings"
              onClick={() => show("settings")}
            >
              <Settings2 size={20} />
            </button>
            {!running && account.enabled && (
              <Account
                user={account.user}
                workoutSync={workoutSync}
                signIn={account.signIn}
                signOut={account.signOut}
                onOpenChange={setAccountOpen}
              />
            )}
          </div>
        </div>
      </header>
      <div className="wrap content">
        {formError && <p role="alert">{formError}</p>}
        {practice ? (
          <HandPractice
            lang={lang}
            blocked={modal !== null}
            close={() => navigate(1)}
          />
        ) : session ? (
          <Session
            draftKey={draftKey}
            prefix={prefix}
            keepForm={keepForm}
            synced={sync.enabled}
            saveWeights={saveWeights}
            onCheckpoint={sync.progress}
            initial={session.initial}
            restored={session.restored}
            startHandsFree={session.handsFree}
            openCoach={openCoach}
            liveQuestions={liveQuestions}
            voiceLogging={voiceLogging}
            previewCamera={session.previewCamera}
            blocked={modal !== null}
            remember={rememberCompleted}
            lang={lang}
            voice={sound}
            setVoice={toggleSound}
            close={() => navigate(0)}
            save={saveSession}
            snapshot={snapshot}
          />
        ) : (
          <>
            {(page === 1 || (page === 0 && resting)) && (
              <div className="row intro">
                <h1>{page === 1 ? "Exercises" : "Workout studio"}</h1>
                <span>
                  <CalendarDays size={17} />
                  {dateLabel}
                </span>
              </div>
            )}
            {page === 0 && paused && (
              <div className="return-to-set">
                <span>
                  {paused.plan.title} · {repText(totalReps(paused))}
                </span>
                <button className="secondary" onClick={resumePaused}>
                  <Play size={16} />
                  {paused.pendingAt !== undefined
                    ? "Review unsaved workout"
                    : "Resume workout"}
                </button>
              </div>
            )}
            {page === 0 && (
              <main className="layout studio">
                {resting ? (
                  <section className="rest-card panel">
                    <div className="memory-symbol">
                      <Moon />
                    </div>
                    <h2>Rest day</h2>
                    <p>
                      Your plans are saved. The studio will be ready again
                      tomorrow.
                    </p>
                    <button
                      className="secondary"
                      onClick={() => setRestDay(null)}
                    >
                      Undo rest day
                    </button>
                  </section>
                ) : (
                  <>
                    <section className="hero">
                      <div className="hero-art" aria-hidden="true">
                        <svg
                          className="cover"
                          viewBox="0 0 852 363"
                          preserveAspectRatio="xMidYMin slice"
                          aria-hidden="true"
                        >
                          <image
                            href="/strength.jpg"
                            width="852"
                            height="363"
                            preserveAspectRatio="none"
                          />
                          <g className="joint-print" fill="none">
                            <path
                              className="arm-path"
                              pathLength={1}
                              d="M700 269 665 153 629 222 538 154"
                              stroke="currentColor"
                              strokeWidth="1.3"
                            />
                            <path
                              d="M603 203 A32 32 0 0 1 644 193 L629 222Z"
                              fill="currentColor"
                              fillOpacity=".22"
                            />
                            <path
                              d="M603 203 A32 32 0 0 1 644 193"
                              stroke="currentColor"
                              strokeWidth="1.7"
                            />
                            <circle
                              className="focus-ring"
                              cx="629"
                              cy="222"
                              r="13"
                              stroke="currentColor"
                              strokeOpacity=".66"
                              strokeDasharray="1 2"
                            />
                            <circle
                              className="target-ring"
                              cx="629"
                              cy="222"
                              r="18"
                              stroke="currentColor"
                              strokeOpacity=".38"
                              strokeWidth=".6"
                            />
                            {[
                              [700, 269],
                              [665, 153],
                              [629, 222],
                              [538, 154],
                            ].map(([x, y]) => (
                              <g key={x}>
                                <circle
                                  cx={x}
                                  cy={y}
                                  r="7"
                                  stroke="currentColor"
                                  strokeOpacity=".8"
                                />
                                <circle
                                  cx={x}
                                  cy={y}
                                  r="3"
                                  fill="currentColor"
                                />
                              </g>
                            ))}
                          </g>
                        </svg>
                      </div>
                      <div className="eyebrow">
                        <span className="dash" />
                        Today’s workout{" "}
                        <span className="hero-date">{dateLabel}</span>
                      </div>
                      <h2 className={plan.title.length > 21 ? "long" : ""}>
                        {plan.title === initial.title ? (
                          <>
                            Full body <em>strength</em>
                          </>
                        ) : (
                          plan.title
                        )}
                      </h2>
                      <div className="meta">
                        <span>
                          <Clock3 />
                          {minutes(plan)} min
                        </span>
                        <span>
                          <Dumbbell />
                          {plan.items.length}{" "}
                          {plan.items.length === 1 ? "exercise" : "exercises"}
                        </span>
                        <span>
                          <Layers />
                          {plan.rounds} {plan.rounds === 1 ? "round" : "rounds"}
                        </span>
                      </div>
                      <div className="workout-start">
                        <button
                          className="primary"
                          aria-describedby="studio-consent"
                          onClick={() => start(undefined, true)}
                        >
                          {voice ? <Mic size={18} /> : <ScanLine size={18} />}
                          Start hands-free workout
                        </button>
                      </div>
                      <small id="studio-consent">
                        Video stays on this device.{" "}
                        {voice
                          ? (openCoach
                              ? "Mic on during sets. Sarvam processes speech, including possible background voices."
                              : "After prompts, Sarvam processes short voice replies.") +
                            (liveQuestions
                              ? " A V sign starts a live mic conversation for up to 60 seconds."
                              : openCoach
                                ? ""
                                : " Each reply lasts up to 8 seconds.") +
                            (voiceLogging
                              ? " Voice logging is on after workouts."
                              : "")
                          : "Camera counting starts when you’re in position. Voice and mic stay off."}
                      </small>
                    </section>
                    {week}
                    <Coach
                      ref={coach}
                      blocked={modal !== null || accountOpen}
                      plan={plan}
                      lang={lang}
                      voice={voice}
                      key={
                        lang +
                        (memory?.id ?? "") +
                        JSON.stringify(plan) +
                        logs.length
                      }
                      apply={apply}
                      review={(b) => backupEditor(b)}
                      start={start}
                      history={history}
                      memory={memory}
                      rest={rest}
                    />
                    <BackupBar
                      memory={memory}
                      history={history}
                      edit={() => backupEditor(memory ?? undefined, !!memory)}
                      start={() => start(memory ?? undefined)}
                      rest={rest}
                      comeback={() => coach.current?.comeback()}
                    />
                  </>
                )}
                <section className="panel routine">
                  <div className="row">
                    <h2>Workout plan</h2>
                    <button className="link" onClick={() => show("edit")}>
                      <SlidersHorizontal size={16} />
                      Edit plan
                    </button>
                  </div>
                  <div className="plan-tools">
                    <button className="link" onClick={() => show("import")}>
                      Import plan
                    </button>
                    <button className="link" onClick={() => show("prepare")}>
                      Prepare setup
                    </button>
                  </div>
                  {plan.items.map(({ id, reps, kg }, i) => (
                    <button
                      className="exercise"
                      key={id}
                      onClick={() => inspect(id)}
                    >
                      <span className="index">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <Photo id={id} />
                      <span className="desc">
                        <b>{moves[id].name}</b>
                        <small>
                          {moves[id].group} · {moves[id].view} view
                          {kg ? " · " + kg + " kg" : ""}
                        </small>
                      </span>
                      <span>{repText(reps)}</span>
                      <Play aria-label="Movement guide" size={15} />
                    </button>
                  ))}
                  <div className="plan-footer">
                    <span>
                      {repText(
                        plan.items.reduce((sum, it) => sum + it.reps, 0) *
                          plan.rounds,
                      )}{" "}
                      total
                    </span>
                    <span>30s rest between sets</span>
                  </div>
                </section>
                <div className="side">
                  {resting && week}
                  {!resting && (
                    <button
                      className="panel sound form-open"
                      onClick={() => show("form")}
                    >
                      <ScanLine size={18} />
                      <b>Live form coach</b>
                      <ArrowUpRight size={17} />
                    </button>
                  )}
                  <button
                    className="panel sound"
                    onClick={() => {
                      quiet();
                      setVoice(!voice);
                    }}
                    aria-pressed={voice}
                  >
                    {voice ? <Volume2 /> : <VolumeX />}
                    <b>Voice guidance</b>
                    <span className="switch" />
                  </button>
                </div>
              </main>
            )}
            {page === 1 && (
              <div
                className="section-nav library-mode"
                role="group"
                aria-label="Exercise collection"
              >
                <button aria-pressed={!library} onClick={() => browse(false)}>
                  <ScanLine size={16} /> Camera workouts
                </button>
                <button aria-pressed={library} onClick={() => browse(true)}>
                  <Box size={16} /> 3D library
                </button>
              </div>
            )}
            {page === 1 && library && (
              <Suspense
                fallback={<p role="status">Opening exercise library…</p>}
              >
                <ExerciseLibrary
                  planned={plan.items.map((x) => x.id)}
                  lang={lang}
                  onStudy={(id) => inspect(id, true)}
                  onAdd={(id) => {
                    if (
                      !moves[id] ||
                      plan.items.length >= maxPlanItems ||
                      plan.items.some((x) => x.id === id)
                    )
                      return;
                    apply({
                      ...plan,
                      title: "Custom workout",
                      items: [...plan.items, { id, reps: 10 }],
                    });
                  }}
                />
              </Suspense>
            )}
            {page === 1 && !library && (
              <main className="library">
                <div className="camera-tools">
                  <MoveSearch
                    label="Search camera exercises"
                    value={cameraQuery}
                    onChange={searchCamera}
                  />
                  <div
                    className="filters"
                    role="group"
                    aria-label="Filter exercises"
                  >
                    {["All", ...new Set(moves.map((move) => move.group))].map(
                      (label) => (
                        <button
                          key={label}
                          aria-pressed={group === label}
                          onClick={() => filter(label)}
                        >
                          {label}
                        </button>
                      ),
                    )}
                  </div>
                </div>
                <div className="camera-tally">
                  <span role="status">
                    {cameraIds.length}{" "}
                    {cameraIds.length === 1 ? "exercise" : "exercises"}
                  </span>
                  <button
                    aria-pressed={formOnly}
                    onClick={() => limitToForm(!formOnly)}
                  >
                    <ScanLine size={16} /> Form scoring
                  </button>
                  {(cameraQuery || formOnly || group !== "All") && (
                    <button onClick={clearCamera}>Clear</button>
                  )}
                </div>
                {!cameraIds.length && (
                  <p className="camera-empty">
                    Try another name, piece of equipment or camera view.
                  </p>
                )}
                {!cameraQuery && !formOnly && group === "All" && (
                  <button
                    className="panel hand-link"
                    aria-label="Hand test"
                    onClick={() => {
                      setPractice(true);
                      window.scrollTo(0, 0);
                    }}
                  >
                    <Hand size={22} />
                    <span className="desc">
                      <b>Hand test</b>
                      <small>
                        Try camera counting and voice coaching in 3 reps
                      </small>
                    </span>
                    <ChevronRight size={19} />
                  </button>
                )}
                {cameraIds.map((i) => {
                  const m = moves[i];
                  return (
                    <article
                      className={
                        "movement-cover" +
                        (hasStudy3D(i) ? "" : " movement-variant")
                      }
                      key={i}
                    >
                      <button
                        className="panel"
                        aria-label={m.name}
                        onClick={() => inspect(i)}
                      >
                        <Photo id={i} />
                        <div className="row">
                          <div className="desc">
                            <b>{m.name}</b>
                            <small>
                              {m.view} view ·{" "}
                              {measuresForm(i) ? "Reps + form" : "Reps only"}
                            </small>
                          </div>
                          <Play size={18} />
                        </div>
                      </button>
                      {hasStudy3D(i) ? (
                        <button
                          className="model-badge"
                          aria-label={"3D guide for " + m.name}
                          onClick={() => inspect(i, true)}
                        >
                          <Box size={14} />
                          3D
                        </button>
                      ) : (
                        <span className="variant-badge">
                          <Box size={13} />
                          Beta
                        </span>
                      )}
                    </article>
                  );
                })}
              </main>
            )}
            {page === 2 && (
              <Progress
                logs={enriched}
                initialPanel={initialPanel}
                keepForm={keepForm}
                toggleHistory={toggleHistory}
                plan={plan}
                lang={lang}
                apply={(p) => {
                  quiet();
                  apply(p);
                }}
                saveWeights={saveWeights}
                synced={sync.enabled}
                today={today}
                example={example}
                changeExample={changeExample}
                writeFailed={writeFailed}
                studio={() => navigate(0)}
              />
            )}
          </>
        )}
        <footer>
          <span>
            <ScanLine size={16} /> Camera tracking runs on your device
          </span>
          {!running && (
            <a
              href="/forma-guided-workout.mp4"
              target="_blank"
              rel="noopener noreferrer"
            >
              Watch iPhone demo (57s)
            </a>
          )}
          <a href="/privacy.html" target="_blank" rel="noopener noreferrer">
            Privacy policy
          </a>
        </footer>
      </div>
      <dialog
        ref={dialog}
        className={
          modal === "backup"
            ? "backup-dialog"
            : typeof modal === "number" || formOpen
              ? "study-dialog"
              : undefined
        }
        aria-label={
          modal === "replace"
            ? "Paused workout"
            : modal === "backup"
              ? "Backup workout"
              : modal === "settings"
                ? "Settings"
                : modal === "prepare"
                  ? "Prepare setup"
                  : modal === "import"
                    ? "Import plan"
                    : modal === "edit"
                      ? "Edit workout"
                      : formOpen
                        ? "Live form coach"
                        : "Exercise instructions"
        }
        onCancel={() => show(null)}
        onClick={(e) => {
          if (e.target === dialog.current) show(null);
        }}
      >
        <div className="inside">
          <button
            className="icon close"
            aria-label="Close"
            onClick={() => show(null)}
          >
            <X size={20} />
          </button>
          {modal === "replace" && paused && (
            <>
              <h2>Keep your progress</h2>
              <p>
                You have {repText(totalReps(paused))} in {paused.plan.title}.
                Resume it or save those reps to Activity as a partial workout
                before starting a new one.
              </p>
              {writeFailed && (
                <p role="alert">
                  Couldn’t save to Activity. Your workout is still paused.
                </p>
              )}
              <div className="actions">
                <button className="primary" onClick={resumePaused}>
                  Resume workout
                </button>
                <button
                  className="secondary"
                  onClick={() => {
                    if (
                      !pending.current ||
                      !saveSession(logWorkout(paused, Date.now()))
                    )
                      return;
                    try {
                      localStorage.removeItem(draftKey);
                    } catch {
                      /* recover() also checks the saved session ID. */
                    }
                    begin(
                      pending.current.choice,
                      pending.current.handsFree,
                      pending.current.solo,
                    );
                    pending.current = null;
                  }}
                >
                  Save partial and start new
                </button>
              </div>
            </>
          )}
          {modal === "backup" && draft && (
            <BackupEditor
              draft={draft}
              lang={lang}
              memory={memory}
              regular={plan}
              save={remember}
              start={start}
              forget={forget}
              adapt={(choice) => {
                run(null);
                go(0);
                editingWithCoach.current = choice;
                show(null);
              }}
            />
          )}
          {modal === "prepare" && (
            <PreparePlan key={JSON.stringify(plan)} plan={plan} apply={apply} />
          )}
          {modal === "import" && <DocumentPlan lang={lang} apply={apply} />}
          {modal === "edit" && <Editor plan={plan} apply={apply} />}
          {formOpen && (
            <FormSetup
              exampleOpen={modal === "replay"}
              cueOpen={modal === "cue"}
              lang={lang}
              voice={voice}
              start={(p) => start(undefined, false, p)}
            />
          )}
          {modal === "settings" && (
            <>
              <h2>Settings</h2>
              {writeFailed && (
                <p role="alert">
                  Activity could not be updated. Check your browser storage.
                </p>
              )}
              <div className="row option">Coaching language{langSelect}</div>
              <div className="row option">
                Voice guidance
                <button
                  className="secondary"
                  onClick={() => {
                    quiet();
                    toggleSound(!sound);
                  }}
                >
                  {sound ? "On" : "Off"}
                </button>
              </div>
              {!running && !resting && (
                <div className="row option">
                  <span>Workout without a camera</span>
                  <button className="secondary" onClick={() => start()}>
                    Start manually
                  </button>
                </div>
              )}
              <fieldset className="coaching-options">
                <legend>Hands-free options</legend>
                <label>
                  <input
                    type="checkbox"
                    checked={openCoach}
                    onChange={(e) => setOpenCoach(e.target.checked)}
                  />
                  <span>
                    Talk during sets
                    <small>
                      Ask questions or interrupt while you move. The mic stays
                      on during active sets. Detected speech, including
                      background voices, goes to Sarvam in clips up to 8
                      seconds. Recent exchanges help with follow-ups. Resets on
                      reload.
                    </small>
                  </span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={liveQuestions}
                    disabled={connection === "checking"}
                    onChange={(e) => void optIntoLive(e.target.checked)}
                  />
                  <span>
                    Live conversation
                    <small role="status">
                      {connection === "checking"
                        ? "Checking availability…"
                        : connection === "idle"
                          ? "Hold a V during a set to talk for up to 60 seconds. Sarvam receives microphone audio and the exercise name and may store call logs. Missed speech can be rechecked by Saaras for stop commands. Say stop or resume."
                          : "Live agent unavailable. You can still ask questions in short voice check-ins."}
                    </small>
                  </span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={voiceLogging}
                    onChange={(e) => setVoiceLogging(e.target.checked)}
                  />
                  <span>
                    Log sets by voice
                    <small>
                      After a hands-free workout, say your weight and effort.
                      Sarvam processes short audio clips. Confirm before saving.
                    </small>
                  </span>
                </label>
                <small>
                  These options reset when you reload or switch accounts.
                </small>
              </fieldset>
              <h3>Personal memory</h3>
              <p>
                {memory ? memory.cue || "Saved backup" : "No backup saved."}{" "}
                {memory
                  ? "You can use this routine again or forget the note and plan."
                  : "Use Plan a backup in the studio to save an alternative."}
              </p>
              {memory && (
                <div className="actions">
                  {!running && !resting && (
                    <button
                      className="secondary"
                      onClick={() => backupEditor(memory, true)}
                    >
                      <Bookmark size={15} />
                      Edit backup
                    </button>
                  )}
                  <button className="link" onClick={forget}>
                    Forget backup
                  </button>
                </div>
              )}
              <FormConsent enabled={keepForm} toggle={toggleHistory} />
              <h3>Your data</h3>
              <p>
                Set weights and effort are optional. They sync with your
                activity if you enable sync. Weekly reviews share only two weeks
                of totals and this week’s reps by exercise with Sarvam.
              </p>
              <p>
                Camera frames stay on your device. Sarvam processes your
                questions, microphone clips, current plan and spoken cues. Coach
                requests include a saved backup, its note and completion count
                when available. Coach me back also shares days since your last
                session, its type, rep count and completion status. Recaps and
                translated overviews are requested separately.
              </p>
              <p>
                Hands-free replies are optional for each workout. After a
                question, the microphone opens for up to 8 seconds. Forma sends
                detected sound to Sarvam for transcription. Background noise can
                trigger it. Say “stop” during Listening. With hands-free camera
                controls, hold a V sign to talk, thumbs up to resume or thumbs
                down to stop. Paused camera controls time out after 45 seconds.
                Switching apps pauses the session and disables hands-free
                replies.
              </p>
              <p>
                {sync.enabled
                  ? "Plans, backup notes, paused workouts, rest days and activity sync with your account."
                  : "Workouts stay in this browser unless you turn on sync in your account."}{" "}
                A recovered workout waits for you to resume it. Session changes
                send the exercise, request and limits to Sarvam. Joint
                measurements stay on this device. Counts and angles are
                estimates. Stop if a movement hurts.
              </p>
              {logs.length > 0 && (
                <button
                  className="link"
                  onClick={() => {
                    if (
                      confirm(
                        sync.enabled
                          ? "Clear this workout history on all synced devices? New workouts saved elsewhere since the last sync will be kept."
                          : "Delete the saved workouts for this profile in this browser?",
                      )
                    )
                      save([]);
                  }}
                >
                  Clear activity
                </button>
              )}
            </>
          )}
          {typeof modal === "number" && (
            <>
              <h2>{moves[modal].name}</h2>
              {hasStudy3D(modal) && (
                <div
                  role="group"
                  className="view-mode"
                  aria-label="Illustration view"
                >
                  <button
                    aria-pressed={!in3D}
                    onClick={() => changeView(false)}
                  >
                    <Move3D size={16} />
                    Joint angles
                  </button>
                  <button aria-pressed={in3D} onClick={() => changeView(true)}>
                    <Box size={16} />
                    3D form
                  </button>
                </div>
              )}
              {in3D ? (
                <Suspense fallback={<p role="status">Loading 3D guide…</p>}>
                  <Study3D key={modal} id={modal} />
                </Suspense>
              ) : (
                <MovementGuide key={modal} id={modal} />
              )}
              {mechanicsKey(modal) && (
                <GuideAudio
                  key={modal + "-guide"}
                  movement={mechanicsKey(modal)!}
                  lang={lang}
                />
              )}
              <ProfileInfo id={modal} />
              {hasStudy3D(modal) && <p>{moves[modal].tip}</p>}
              <div className="exercise-actions">
                {measuresForm(modal) && (
                  <button
                    className="secondary form-preview"
                    onClick={() =>
                      start(undefined, false, {
                        title: singleTitle(modal),
                        rounds: 1,
                        items: [
                          {
                            id: modal,
                            reps: 8,
                            ...plan.items.find((x) => x.id === modal),
                          },
                        ],
                      })
                    }
                  >
                    <ScanLine size={17} />
                    Open camera preview
                  </button>
                )}
                <button
                  className="primary"
                  onClick={() => {
                    const item = plan.items.find((x) => x.id === modal);
                    if (item || plan.items.length >= maxPlanItems) {
                      show("edit");
                    } else {
                      apply({
                        ...plan,
                        title: "Custom workout",
                        items: [...plan.items, { id: modal, reps: 10 }],
                      });
                    }
                  }}
                >
                  {plan.items.some((x) => x.id === modal)
                    ? "Edit workout"
                    : plan.items.length >= maxPlanItems
                      ? "Plan full · Edit"
                      : "Add to workout"}
                </button>
              </div>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Root />);
