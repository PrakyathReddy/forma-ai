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
  Layers,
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
import { Session, clock, type Log } from "./Session";
import { Coach } from "./Coach";
import { Photo } from "./Photo";
import { quiet } from "./voice";
import "@fontsource-variable/manrope";
import "./style.css";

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
    [modal, show] = useState<number | "settings" | "edit" | null>(null),
    [running, run] = useState(false);
  const [plan, setPlan] = useLocal<Plan>("plan", initial),
    [lang, setLang] = useLocal<Lang>("lang", "en-IN"),
    [voice, setVoice] = useLocal("voice", true),
    [logs, save] = useLocal<Log[]>("activity", []);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (modal !== null) dialog.current?.showModal();
    else dialog.current?.close();
  }, [modal]);
  function apply(p: Plan) {
    setPlan(p);
    show(null);
    go(0);
    window.scrollTo(0, 0);
  }
  function start() {
    show(null);
    run(true);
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
      <span>{languages[lang]}</span>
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
          <option key={code} value={code}>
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
          <button className="brand" onClick={() => go(0)} disabled={running}>
            <img src="/forma.svg" alt="" />
            Forma <span>AI</span>
          </button>
          {!running && (
            <nav>
              {nav.map(([name, Icon], i) => (
                <button
                  key={i}
                  aria-current={page === i ? "page" : undefined}
                  onClick={() => {
                    go(i);
                    window.scrollTo(0, 0);
                  }}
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
        {running ? (
          <Session
            plan={plan}
            lang={lang}
            voice={voice}
            setVoice={setVoice}
            close={() => run(false)}
            save={(l) => save([l, ...logs])}
          />
        ) : (
          <>
            <div className="row intro">
              <h1>{["Workout studio", "Exercises", "Activity"][page]}</h1>
              <span>
                <CalendarDays size={17} />
                {dateLabel}
              </span>
            </div>
            {page === 0 && (
              <main className="layout">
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
                  <button className="primary" onClick={start}>
                    <Play size={17} fill="currentColor" /> Start workout
                  </button>
                </section>
                <Coach
                  plan={plan}
                  lang={lang}
                  voice={voice}
                  key={lang}
                  apply={apply}
                />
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
                      <span>{reps} reps</span>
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
                  {logs.length ? (
                    logs.map((l) => (
                      <div key={l.date} className="row">
                        <div className="desc">
                          <b>{l.title}</b>
                          <small>
                            {date(new Date(l.date))} ·{" "}
                            {l.complete ? "Completed" : "Partial"} ·{" "}
                            {clock(l.seconds)}
                          </small>
                        </div>
                        <b>{l.reps} reps</b>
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
        aria-label={
          modal === "settings"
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
          {modal === "edit" && <Editor plan={plan} apply={apply} />}
          {modal === "settings" && (
            <>
              <h2>Settings</h2>
              <div className="row option">Coaching language{langSelect}</div>
              <div className="row option">
                Voice guidance
                <button
                  className="secondary"
                  onClick={() => {
                    quiet();
                    setVoice(!voice);
                  }}
                >
                  {voice ? "On" : "Off"}
                </button>
              </div>
              <h3>Your data</h3>
              <p>
                Camera frames stay on your device. Sarvam processes your
                questions, microphone clips, current plan and spoken cues. A
                recap sends the session summary only when requested.
              </p>
              <p>
                Plans and activity are stored in this browser. Rep counts are
                estimates. Stop if a movement hurts.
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
