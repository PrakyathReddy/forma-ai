import { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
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
  languages,
  minutes,
  moves,
  validPlan,
  type Lang,
  type Plan,
} from "./domain";
import { Session, clock } from "./Session";
import { HandPractice } from "./HandPractice";
import {
  draftKey,
  logWorkout,
  recover,
  startWorkout,
  totalReps,
  type Workout,
} from "./workout";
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
import { quiet } from "./voice";
import "@fontsource-variable/manrope";
import "./style.css";
import "./habits.css";
import "./training.css";

const read = <T,>(key: string, defaultValue: T): T => {
  try {
    return (
      JSON.parse(localStorage.getItem("forma." + key) ?? "null") ?? defaultValue
    );
  } catch {
    return defaultValue;
  }
};
function useLocal<T>(key: string, fallback: T) {
  const [v, set] = useState<T>(() => read(key, fallback));
  useEffect(() => {
    try {
      localStorage.setItem("forma." + key, JSON.stringify(v));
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
const date = (d: Date) =>
  d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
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
        <button className="icon" aria-label="View activity" onClick={open}>
          <ArrowUpRight size={19} />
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
      <p className="tiny">Choose exercises and reps per round.</p>
      {moves.map((move, id) => {
        const item = draft.items.find((x) => x.id === id);
        return (
          <div className="row option" key={id}>
            <label>
              <input
                type="checkbox"
                checked={!!item}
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
                      x === item ? { id, reps } : x,
                    ),
                  })
                }
              />
            )}
          </div>
        );
      })}
      <div className="row foot">
        <button className="link" onClick={() => edit(initial)}>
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
function App() {
  const [page, go] = useState(0),
    [modal, show] = useState<
      number | "settings" | "edit" | "backup" | "replace" | null
    >(null),
    [sessionSound, setSessionSound] = useState<boolean | null>(null),
    [draft, setDraft] = useState<Draft>(),
    [today, setToday] = useState(() => dayOf(Date.now()));
  const coach = useRef<CoachActions>(null);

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
  const [plan, setPlan] = useLocal<Plan>("plan", initial),
    [storedLang, setLang] = useLocal<Lang>("lang", "en-IN"),
    [voice, setVoice] = useLocal("voice", true),
    [logs, setLogs] = useState<Log[]>(() => read("activity", [])),
    [stored, memorize] = useLocal<Memory | null>("memory", null),
    [restDay, setRestDay] = useLocal<number | null>("restDay", null);
  const lang =
    typeof storedLang === "string" && Object.hasOwn(languages, storedLang)
      ? storedLang
      : "en-IN";
  const memory = validMemory(stored) ? stored : null;
  const history = historyFor(logs, memory, today);
  const resting = today === restDay;
  const [session, run] = useState<{
    initial: Workout;
    restored: boolean;
    handsFree?: boolean;
    cue?: string;
  } | null>(() => {
    const initial = recover(read("inProgress", null), logs);
    return initial ? { initial, restored: true } : null;
  });
  const [practice, setPractice] = useState(
    () =>
      !session && new URLSearchParams(location.search).get("test") === "hand",
  );
  const [paused, setPaused] = useState<Workout | null>(null);
  const snapshot = useRef<Workout | null>(null);
  const pending = useRef<{ choice?: Backup; handsFree: boolean } | null>(null);
  const [writeFailed, setWriteFailed] = useState(false);
  // Finish the write before allowing the session to delete its recovery copy.
  function save(next: Log[]) {
    try {
      localStorage.setItem("forma.activity", JSON.stringify(next));
    } catch {
      setWriteFailed(true);
      return false;
    }
    setWriteFailed(false);
    setLogs(next);
    return true;
  }
  function saveSession(log: Log) {
    const entry = {
      ...log,
      memoryId: log.memoryId === memory?.id ? log.memoryId : undefined,
    };
    return save([
      entry,
      ...logs.filter((x) => x.sessionId !== entry.sessionId),
    ]);
  }
  const running = !!session || practice;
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
  function start(choice?: Backup, handsFree = false) {
    quiet();
    if (paused?.pendingAt !== undefined) return resumePaused();
    if (paused && totalReps(paused)) {
      pending.current = { choice, handsFree };
      show("replace");
      return;
    }
    begin(choice, handsFree);
  }
  function begin(choice?: Backup, handsFree = false) {
    show(null);
    setPaused(null);
    const memoryId =
      choice && memory && sameBackup(memory, choice) ? memory.id : undefined;
    setSessionSound(choice?.limits.quiet ? false : null);
    run({
      initial: startWorkout(plan, choice, memoryId),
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
        logs.map((l) =>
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
    save(logs.map(({ memoryId, ...entry }) => entry));
    show(null);
  }
  function rest() {
    quiet();
    setRestDay(dayOf(Date.now()));
    show(null);
    window.scrollTo(0, 0);
  }
  const week = <Week logs={logs} open={() => go(2)} />;
  const dateLabel = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const langSelect = (
    <label className="language">
      <Globe2 size={17} />
      <span lang={lang}>{languages[lang]}</span>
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
          <option key={code} value={code} lang={code}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <>
      <header>
        <div className="wrap header">
          <button
            className="brand"
            title="Go to Studio"
            onClick={() => navigate(0)}
          >
            <img src="/forma.svg" alt="" />
            Forma <span>AI</span>
          </button>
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
          </div>
        </div>
      </header>
      <div className="wrap content">
        {practice ? (
          <HandPractice
            lang={lang}
            blocked={modal !== null}
            close={() => navigate(1)}
          />
        ) : session ? (
          <Session
            initial={session.initial}
            restored={session.restored}
            startHandsFree={session.handsFree}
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
            <div className="row intro">
              {page === 0 && !resting ? (
                <div>
                  <h1>
                    Precision personal training. <em>Completely hands-free.</em>
                  </h1>
                  <p>
                    Forma sees how you move, listens to how you feel, and adapts
                    to your goals. Powered by biomechanics and conversational
                    AI, your coaching evolves with you, rep by rep, session by
                    session.
                  </p>
                </div>
              ) : (
                <h1>{["Workout studio", "Exercises", "Activity"][page]}</h1>
              )}
              <span>
                {page === 0 && paused ? (
                  <button className="secondary" onClick={resumePaused}>
                    <Play size={16} />{" "}
                    {paused.pendingAt !== undefined
                      ? "Review unsaved workout"
                      : "Resume workout"}
                  </button>
                ) : (
                  <>
                    <CalendarDays size={17} />
                    {dateLabel}
                  </>
                )}
              </span>
            </div>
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
                      <div className="eyebrow">
                        <span className="dash" />
                        TODAY’S WORKOUT
                      </div>
                      <h2 className={plan.title.length > 21 ? "long" : ""}>
                        {plan.title}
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
                        <button className="primary" onClick={() => start()}>
                          <Play size={17} fill="currentColor" /> Start workout
                        </button>
                        {voice && (
                          <button
                            className="secondary"
                            aria-describedby="studio-consent"
                            onClick={() => start(undefined, true)}
                          >
                            <Mic size={17} /> Start hands-free
                          </button>
                        )}
                      </div>
                      {voice && (
                        <small id="studio-consent">
                          Hands-free uses your camera. Sarvam processes mic
                          replies for up to 8 seconds after each prompt.
                        </small>
                      )}
                    </section>
                    <Coach
                      ref={coach}
                      blocked={modal !== null}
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
                  {plan.items.map(({ id, reps }, i) => (
                    <button
                      className="exercise"
                      key={id}
                      onClick={() => show(id)}
                    >
                      <span className="index">0{i + 1}</span>
                      <Photo id={id} />
                      <span className="desc">
                        <b>{moves[id].name}</b>
                        <small>{moves[id].group}</small>
                      </span>
                      <span>{repText(reps)}</span>
                      <ChevronRight size={18} />
                    </button>
                  ))}
                </section>
                <div className="side">
                  {week}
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
              <main className="library">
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
                {moves.map((m, i) => (
                  <button className="panel" key={i} onClick={() => show(i)}>
                    <Photo id={i} />
                    <div className="row">
                      <div className="desc">
                        <b>{m.name}</b>
                        <small>
                          {m.group} · {m.view} view
                        </small>
                      </div>
                      <ArrowUpRight size={19} />
                    </div>
                  </button>
                ))}
              </main>
            )}
            {page === 2 && (
              <main className="layout">
                <section className="panel history">
                  <h2>Workout history</h2>
                  {writeFailed && (
                    <p role="alert">
                      Activity could not be updated. Check your browser storage.
                    </p>
                  )}
                  {logs.length ? (
                    logs.map((l) => (
                      <div key={l.date} className="row">
                        <div className="desc">
                          <b>{l.title}</b>
                          <small>
                            {date(new Date(l.date))} ·{" "}
                            {l.adapted
                              ? "Adjusted · "
                              : l.backup
                                ? "Backup · "
                                : ""}
                            {l.complete ? "Completed" : "Partial"} ·{" "}
                            {clock(l.seconds)}
                          </small>
                          {l.camera !== undefined && (
                            <small>
                              {l.camera} camera · {l.reps - l.camera} manual
                              {l.adapted
                                ? " · " + (l.banked ?? 0) + " before change"
                                : ""}
                            </small>
                          )}
                        </div>
                        <b>{repText(l.reps)}</b>
                      </div>
                    ))
                  ) : (
                    <div className="empty">
                      <ChartNoAxesColumn />
                      <h3>Your first session starts here</h3>
                      <p>
                        Workouts with logged reps appear here on this device.
                      </p>
                      <button className="primary" onClick={() => go(0)}>
                        Go to studio
                      </button>
                    </div>
                  )}
                </section>
                {week}
              </main>
            )}
          </>
        )}
        <footer>
          <ScanLine size={16} /> Camera tracking runs on your device
        </footer>
      </div>
      <dialog
        ref={dialog}
        className={modal === "backup" ? "backup-dialog" : undefined}
        aria-label={
          modal === "replace"
            ? "Paused workout"
            : modal === "backup"
              ? "Backup workout"
              : modal === "settings"
                ? "Settings"
                : modal === "edit"
                  ? "Edit workout"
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
                    begin(pending.current.choice, pending.current.handsFree);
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
          {modal === "edit" && <Editor plan={plan} apply={apply} />}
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
              <h3>Your data</h3>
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
                Plans, progress and activity stay in this browser. A reload
                restores an unfinished workout paused. Session changes send the
                exercise, request and limits to Sarvam. Joint measurements stay
                on this device. Counts and angles are estimates. Stop if a
                movement hurts.
              </p>
              {logs.length > 0 && (
                <button
                  className="link"
                  onClick={() => {
                    if (confirm("Delete all saved workouts on this device?"))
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
              <Photo id={modal} />
              <b>
                {moves[modal].group} · {moves[modal].view} view
              </b>
              <p>{moves[modal].tip}</p>
              <button
                className="primary"
                onClick={() => {
                  const item = plan.items.find((x) => x.id === modal);
                  if (item) {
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
                  : "Add to workout"}
              </button>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
