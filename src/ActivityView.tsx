import { useMemo, useState, useRef } from "react";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChartNoAxesColumn,
  CalendarDays,
  RotateCcw,
} from "lucide-react";
import { moves, initial, type Lang, type Plan } from "./domain";
import { WeeklyReview } from "./WeeklyReview";
import { MuscleStudio } from "./MuscleStudio";
import { FormHistory, ProgressionPanel } from "./TrainingInsights";
import type { EditLog } from "./SetEditor";
import { exampleDetails } from "./exampleDetails";

import { type Log, dayOf, repText } from "./memory";
import { progressDays, sampleLogs, type ProgressDay } from "./progress";
import { MuscleMap, type Region } from "./MuscleMap";
import {
  TrainingTimeline,
  quantities,
  type Metric,
  dateLabel,
  number,
  duration,
} from "./TrainingTimeline";
import "./progress.css";

// Broad exercise targets only. Two regions may share one rep. Never infer
// muscle recruitment, fatigue or force from a movement name or count.
const regionsByFamily: Record<(typeof moves)[number]["family"], Region[]> = {
  squat: ["quads", "glutes"],
  pushup: ["chest", "triceps"],
  jack: ["calves", "shoulders"],
  march: ["quads"],
  lunge: ["glutes", "quads"],
  raise: ["shoulders"],
  curl: ["biceps"],
  row: ["back"],
  pulldown: ["back"],
  press: ["shoulders", "triceps"],
  hinge: ["glutes"],
};
const targets = moves.map((m) => regionsByFamily[m.family]);
const ranges = [
  [28, "4 weeks"],
  [90, "90 days"],
  [365, "1 year"],
] as const;
const metrics = Object.keys(quantities) as Metric[];

// Keep all available dates in view. Partial calendar months are labelled
// with their actual start and end dates when selected.
function ExerciseTrend({ days, id }: { days: ProgressDay[]; id: number }) {
  const monthly = days.length > 90;
  const series = useMemo(() => {
    const bins: { start: number; end: number; n: number; missing: boolean }[] =
      [];
    for (const day of days) {
      if (
        !bins.length ||
        (monthly
          ? new Date(day.day * 86400000).getUTCDate() === 1
          : (days.at(-1)!.day - day.day + 1) % 7 === 0)
      )
        bins.push({ start: day.day, end: day.day, n: 0, missing: false });
      const bin = bins.at(-1)!;
      bin.end = day.day;
      bin.n += day.exerciseReps[id] ?? 0;
      if (day.logs.some((l) => !l.exerciseReps)) bin.missing = true;
    }
    return bins;
  }, [days, id, monthly]);
  const [choice, choose] = useState(() =>
    Math.max(
      0,
      series.findLastIndex((bin) => bin.n > 0),
    ),
  );
  const peak = Math.max(...series.map((b) => b.n), 1);
  const range = (b: (typeof series)[number]) =>
    dateLabel(b.start) + (b.end === b.start ? "" : " – " + dateLabel(b.end));
  const selection = series[choice];
  return (
    <div className="lift-history">
      <div>{moves[id].name}</div>
      <div
        className="lift-bars"
        role="group"
        aria-label={(monthly ? "Monthly" : "Weekly") + " exercise reps"}
      >
        {series.map((bin, i) => (
          <button
            key={bin.start}
            aria-label={
              range(bin) +
              ", " +
              bin.n +
              " recorded reps" +
              (bin.missing ? ", incomplete breakdown" : "")
            }
            aria-pressed={choice === i}
            onClick={() => choose(i)}
          >
            <i
              style={{
                height: bin.n ? Math.max(4, (100 * bin.n) / peak) + "%" : "2px",
              }}
            />
          </button>
        ))}
      </div>
      <small aria-live="polite">
        {range(selection)}
        <br />
        {repText(selection.n)} recorded
        {selection.missing ? " · incomplete breakdown" : ""}
      </small>
    </div>
  );
}

function BodyFocus({ days }: { days: ProgressDay[] }) {
  const [choice, focus] = useState<number | null>(null);
  const map = useRef<HTMLDivElement>(null);
  function inspect(id: number) {
    focus(id === choice ? null : id);
    if (id !== choice && (map.current?.getBoundingClientRect().top ?? 0) < 0) {
      map.current?.scrollIntoView({
        block: "start",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
    }
  }
  const exercises = useMemo(
    () =>
      moves
        .map((m, i) => ({
          label: m.name,
          id: i,
          n: days.reduce((n, d) => n + (d.exerciseReps[i] || 0), 0),
        }))
        .filter((m) => m.n > 0)
        .sort((a, b) => b.n - a.n),
    [days],
  );
  const total = days.reduce((n, d) => n + d.reps, 0);
  const mapped = exercises.reduce((n, m) => n + m.n, 0);
  const values: Partial<Record<Region, number>> = {};
  const selected = exercises.find((m) => m.id === choice);
  for (const m of exercises) {
    if (selected && m.id !== choice) continue;
    for (const target of targets[m.id])
      values[target] = (values[target] || 0) + m.n;
  }
  const regions = Object.entries(values)
    .sort((a, b) => b[1] - a[1])
    .map(([r]) => r);
  return (
    <section className="body-focus progress-panel">
      <div className="calendar-heading">
        <h2>Exercise mix</h2>
        {selected && (
          <button className="link" onClick={() => focus(null)}>
            <RotateCcw size={14} /> Show all
          </button>
        )}
      </div>
      <div className="focus-split">
        <div className="muscle-studio" ref={map}>
          <MuscleMap values={values} />
          <div>
            <span>Front</span>
            <span>Back</span>
          </div>
          <p aria-live="polite">
            {regions.length
              ? (selected ? "Targets · " : "Most targeted · ") +
                regions.slice(0, selected ? undefined : 2).join(" + ")
              : "No exercise breakdown"}
          </p>
          {selected && (
            <ExerciseTrend key={selected.id} days={days} id={selected.id} />
          )}
        </div>
        <div className="movement-bars">
          {exercises.length ? (
            <>
              <div className="rep-heading">
                <span>Choose an exercise</span>
                <span>Reps</span>
              </div>
              {exercises.map((m) => (
                <button
                  key={m.id}
                  aria-pressed={m.id === choice}
                  onClick={() => inspect(m.id)}
                >
                  <span>{m.label}</span>
                  <b>{number(m.n)}</b>
                  <i>
                    <u style={{ width: (100 * m.n) / exercises[0].n + "%" }} />
                  </i>
                </button>
              ))}
            </>
          ) : (
            <p>New workouts will show your reps by exercise here.</p>
          )}
        </div>
      </div>
      <p className="progress-note">
        {mapped < total &&
          number(total - mapped) + " reps have no exercise detail. "}
        Shading shows common exercise targets by rep count. One rep can involve
        several areas. Muscle activation isn’t measured.
      </p>
    </section>
  );
}

function SessionHistory({
  days,
  example,
}: {
  days: ProgressDay[];
  example: boolean;
}) {
  const [limit, show] = useState(6);
  const entries = days.toReversed().flatMap((d) => d.logs);
  return (
    <section className="progress-panel activity-entries">
      <div className="calendar-heading">
        <h2>{example ? "Example sessions" : "Workout history"}</h2>
        <span>{number(entries.length)}</span>
      </div>
      {!entries.length && <p>No workouts in this period.</p>}
      {entries.slice(0, limit).map((l, i) => (
        <details key={l.sessionId || l.date + "-" + i}>
          <summary>
            <span className="desc">
              <b>{l.title}</b>
              <small>
                {dateLabel(dayOf(l.date))} · {duration(l.seconds)} ·{" "}
                {l.complete ? "Completed" : "Partial"}
              </small>
            </span>
            <strong>{repText(l.reps)}</strong>
            <ChevronDown size={16} />
          </summary>
          <div>
            {l.exerciseReps &&
              Object.entries(l.exerciseReps).map(([k, n]) => (
                <p key={k}>
                  {moves[+k].name}
                  <span>× {n}</span>
                </p>
              ))}
            <small>
              {l.sets} {l.sets === 1 ? "set" : "sets"} completed
              {l.camera !== undefined &&
                " · " +
                  l.camera +
                  " camera · " +
                  (l.reps - l.camera) +
                  " manual"}
              {l.adapted
                ? " · Adjusted · " + (l.banked ?? 0) + " before change"
                : l.backup
                  ? " · Backup"
                  : ""}
            </small>
          </div>
        </details>
      ))}
      {limit < entries.length && (
        <button className="link" onClick={() => show((n) => n + 10)}>
          Show more sessions <ChevronDown size={15} />
        </button>
      )}
    </section>
  );
}

function Period({
  days,
  example,
  metric,
  measure,
}: {
  days: ProgressDay[];
  example: boolean;
  metric: Metric;
  measure: (value: Metric) => void;
}) {
  const [index, select] = useState(() =>
    Math.max(
      0,
      days.findLastIndex((d) => d.sessions),
    ),
  );
  const sum = (field: "sessions" | Metric) =>
    days.reduce((v, d) => v + d[field], 0);
  const activeDays = days.filter((d) => d.sessions).length;
  const sessions = sum("sessions"),
    reps = sum("reps"),
    sets = sum("sets");
  return (
    <>
      <section className="progress-panel training-chart">
        <div className="progress-summary">
          <div>
            <h2>
              {activeDays ? (
                <>
                  {number(reps)} {reps === 1 ? "rep" : "reps"}{" "}
                  <em>
                    across {number(activeDays)}{" "}
                    {activeDays === 1 ? "day" : "days"}
                  </em>
                </>
              ) : (
                "No sessions in this period"
              )}
            </h2>
            <p>
              {number(sessions)} {sessions === 1 ? "session" : "sessions"} <i />{" "}
              {duration(sum("seconds"))} <i /> {number(sets)} completed{" "}
              {sets === 1 ? "set" : "sets"}
            </p>
          </div>
          {!!sessions && (
            <div
              className="period-switch metric-switch"
              role="group"
              aria-label="Vertical axis"
            >
              {metrics.map((k) => (
                <button
                  key={k}
                  aria-pressed={metric === k}
                  onClick={() => measure(k)}
                >
                  {quantities[k]}
                </button>
              ))}
            </div>
          )}
        </div>
        {!!sessions && (
          <TrainingTimeline
            days={days}
            metric={metric}
            index={index}
            select={select}
          />
        )}
      </section>
      {!!sessions && (
        <div className="insight-panels">
          <BodyFocus days={days} />
          <SessionHistory days={days} example={example} />
        </div>
      )}
    </>
  );
}

type Props = {
  logs: Log[];
  today: number;
  example: boolean;
  changeExample: (value: boolean) => void;
  initialPanel: string;
  plan: Plan;
  lang: Lang;
  keepForm: boolean;
  toggleHistory: () => void;
  apply: (plan: Plan) => void;
  saveWeights: EditLog;
  synced: boolean;
  studio: () => void;
  writeFailed: boolean;
};
export function Progress({
  logs,
  today,
  example,
  changeExample,
  studio,
  writeFailed,
  initialPanel,
  plan,
  lang,
  keepForm,
  toggleHistory,
  apply,
  saveWeights,
  synced,
}: Props) {
  const [section, selectSection] = useState(initialPanel);
  const [metric, measure] = useState<Metric>("reps");
  const personalSpan = logs.some((l) => dayOf(l.date) > today - 28) ? 28 : 365;
  const [span, range] = useState<number>(example ? 365 : personalSpan);
  const [offset, move] = useState(0);
  const source = useMemo(
    () => (example ? exampleDetails(sampleLogs(today)) : logs),
    [example, today, logs],
  );
  const end = today - offset * span;
  const days = useMemo(
    () => progressDays(source, end, span, Date.now()),
    [source, end, span],
  );
  const visible = useMemo(() => days.flatMap((d) => d.logs), [days]);
  const earlier = source.some(
    (l) => l?.reps > 0 && dayOf(l.date) < days[0].day,
  );
  const toggle = () => {
    range(example ? personalSpan : 365);
    move(0);
    changeExample(!example);
  };
  return (
    <main className="activity progress-page">
      <div className="progress-title">
        <div>
          <h1>Activity</h1>
          <button
            className={"sample-button" + (example ? " sample-on" : "")}
            onClick={toggle}
          >
            {example ? <>Exit example</> : <>Explore example year</>}{" "}
            <ArrowUpRight size={15} />
          </button>
        </div>
        {section !== "Insights" && (example || !!logs.length) && (
          <div
            className="period-switch"
            role="group"
            aria-label="Training period"
          >
            {ranges.map(([n, label]) => (
              <button
                key={n}
                aria-pressed={n === span}
                onClick={() => {
                  range(n);
                  move(0);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div
        className="section-nav activity-mode"
        role="group"
        aria-label="Activity views"
      >
        {["Overview", "3D muscles", "Form history", "Insights"].map((name) => (
          <button
            key={name}
            aria-pressed={name === section}
            onClick={() => selectSection(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {writeFailed && (
        <p role="alert">
          Activity could not be updated. Check your browser storage.
        </p>
      )}
      {example && (
        <p className="sample-label">
          <b>Sample data</b> A fictional training year. Your workouts stay
          separate.
        </p>
      )}
      {section === "Insights" ? (
        <>
          <WeeklyReview
            logs={source}
            today={today}
            lang={lang}
            example={example}
          />
          <ProgressionPanel
            logs={source}
            today={today}
            plan={example ? initial : plan}
            apply={apply}
            example={example}
            synced={synced}
            save={saveWeights}
          />
        </>
      ) : example || !!logs.length || section !== "Overview" ? (
        <>
          <div className="dates-row">
            <button
              aria-label="Previous period"
              disabled={!earlier}
              onClick={() => move((n) => n + 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <span>
              <CalendarDays size={15} />
              {dateLabel(days[0].day)} – {dateLabel(end)}
            </span>
            <button
              aria-label="Next period"
              disabled={!offset}
              onClick={() => move((n) => n - 1)}
            >
              <ChevronRight size={16} />
            </button>
            {offset > 0 && (
              <button className="link" onClick={() => move(0)}>
                Today
              </button>
            )}
            {section === "Overview" && days.some((d) => d.sessions) && (
              <small>One point per training day</small>
            )}
          </div>
          {section === "3D muscles" ? (
            <MuscleStudio key={String(example)} logs={visible} today={end} />
          ) : section === "Form history" ? (
            <FormHistory
              key={String(example) + end + span}
              logs={visible}
              enabled={keepForm}
              toggle={toggleHistory}
              example={example}
            />
          ) : (
            <Period
              key={String(example) + "/" + span + "/" + end}
              days={days}
              example={example}
              metric={metric}
              measure={measure}
            />
          )}
        </>
      ) : (
        <section className="empty progress-panel">
          <ChartNoAxesColumn />
          <h2>Your first session starts here</h2>
          <p>Workouts with logged reps appear here.</p>
          <button className="primary" onClick={studio}>
            Go to studio
          </button>
        </section>
      )}
    </main>
  );
}
