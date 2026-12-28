import { useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
} from "lucide-react";
import { moves, type Plan } from "./domain";
import { dayOf, type Log } from "./memory";
import {
  validTraining,
  usableForm,
  type SetLog,
  type FormSummary,
} from "./training";
import { SetEditor, type EditLog } from "./SetEditor";
import { progression, loadLabel } from "./progression";
import { phaseNames, lowerFirst } from "./movementProfiles";
import { measuresForm } from "./formMetrics";

const shortDate = (date: number) =>
  new Date(date).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
const seconds = (ms: number) => Number((ms / 1000).toFixed(2)) + " s";

export function FormConsent({
  enabled,
  toggle,
}: {
  enabled: boolean;
  toggle: () => void;
}) {
  return (
    <div className="private-option">
      <div>
        <b>
          <ShieldCheck size={18} /> Movement history
        </b>
        <p>
          Save set averages for range, tempo, control and cue follow-up in this
          browser only. No recordings or joint positions. Turning this off
          deletes these summaries.
        </p>
      </div>
      <button
        className="secondary"
        role="switch"
        aria-label="Save movement history"
        aria-checked={enabled}
        onClick={toggle}
      >
        {enabled ? "On" : "Off"}
      </button>
    </div>
  );
}

type Point = { log: Log; row: SetLog; form: FormSummary; index: number };
const metrics = [
  { label: "Control", value: (f: FormSummary) => f.score, unit: "/100" },
  { label: "Range", value: (f: FormSummary) => f.range, unit: "°" },
  {
    label: "Rep time",
    value: (f: FormSummary) =>
      Number(((f.liftMs + f.lowerMs + f.holdMs) / 1000).toFixed(2)),
    unit: " s",
  },
  { label: "Range spread", value: (f: FormSummary) => f.spread, unit: "°" },
];
function Chart({ points }: { points: Point[] }) {
  const [metric, pick] = useState(0);
  const [which, select] = useState(points.length - 1);
  const i = Math.min(which, points.length - 1);
  const { row, log, index, form: f } = points[i];
  // Page from most recent to oldest. The arrows on the detail panel can
  // also cross page boundaries, retaining the selected metric.
  const end = points.length - Math.floor((points.length - i - 1) / 24) * 24;
  const start = Math.max(0, end - 24);
  const { value, unit } = metrics[metric];
  const values = points.map((p) => value(p.form)),
    high =
      metric === 0
        ? 100
        : values.reduce((max, value) => Math.max(max, value), 1) * 1.1;
  const gap = values[i] - values[i - 1];
  const names = phaseNames(row.id);
  const phaseData: [string, number][] = [
    [names.lift, f.liftMs],
    [names.hold, f.holdMs],
    [names.lower, f.lowerMs],
  ];
  if (lowerFirst(row.id)) phaseData.reverse();
  const total = f.liftMs + f.holdMs + f.lowerMs;
  return (
    <div className="bio-stats">
      <div>
        <div role="group" aria-label="Movement metric" className="bio-choose">
          {metrics.map((m, j) => (
            <button
              key={m.label}
              aria-pressed={metric === j}
              onClick={() => pick(j)}
            >
              {m.label}
            </button>
          ))}
        </div>
        <div className="bio-value" aria-live="polite">
          <strong>
            {values[i]}
            <small>{unit}</small>
          </strong>
          <span>
            {i
              ? (gap === 0
                  ? "Unchanged"
                  : (gap > 0 ? "+" : "") +
                    Number(gap.toFixed(2)) +
                    (metric === 0 ? " pts" : unit)) + " from previous set"
              : "First comparable set in view"}
          </span>
        </div>
        <div
          className="bio-columns"
          role="group"
          aria-label="Measured sets, oldest first"
        >
          {points.slice(start, end).map(({ log, index }, offset) => {
            const j = start + offset;
            const title =
              shortDate(log.date) +
              " · Set " +
              (index + 1) +
              " · " +
              values[j] +
              unit;
            return (
              <button
                key={j}
                title={title}
                aria-label={title}
                aria-pressed={i === j}
                onClick={() => select(j)}
              >
                <i
                  style={{
                    height: Math.max(1, (values[j] / high) * 100) + "%",
                  }}
                />
              </button>
            );
          })}
        </div>
        <div className="bio-axis">
          <span>{shortDate(points[start].log.date)}</span>
          <span>
            {points.length > 24 ? start + 1 + "–" + end + " of " : ""}
            {points.length} {points.length === 1 ? "set" : "sets"}
          </span>
          <span>{shortDate(points[end - 1].log.date)}</span>
        </div>
        {points.length > 24 && (
          <div className="bio-pages">
            <button disabled={!start} onClick={() => select(start - 1)}>
              <ChevronLeft size={16} />
              Earlier sets
            </button>
            <button
              disabled={end === points.length}
              onClick={() => select(Math.min(end + 23, points.length - 1))}
            >
              Later sets
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
      <div className="bio-detail">
        <div className="bio-select">
          <button
            disabled={!i}
            aria-label="Previous measured set"
            onClick={() => select(i - 1)}
          >
            <ChevronLeft size={17} />
          </button>
          <b>
            {shortDate(log.date)} · Set {index + 1}
          </b>
          <button
            disabled={i === points.length - 1}
            aria-label="Next measured set"
            onClick={() => select(i + 1)}
          >
            <ChevronRight size={17} />
          </button>
        </div>
        <small>
          {row.reps} reps ·{" "}
          {row.kg === undefined ? "Load unknown" : loadLabel(row.kg)}
          {row.effort ? " · Effort " + row.effort + "/10" : ""}
        </small>
        <div className="phase-rail" aria-hidden>
          {phaseData.map(([label, v]) => (
            <i
              key={label}
              style={{ width: (v * 100) / Math.max(1, total) + "%" }}
            />
          ))}
        </div>
        <div className="phase-values">
          {phaseData.map(([label, v]) => (
            <span key={label}>
              {label}
              <b>{seconds(v)}</b>
            </span>
          ))}
        </div>
        <dl>
          {[
            ["Range", f.range + "°"],
            ["Range spread", f.spread + "°"],
            ["Control", f.score + "/100"],
            ["Scored coverage", f.n + " / " + row.reps + " reps"],
            [
              "Lowest landmark visibility",
              f.visibility === undefined ? "—" : f.visibility + "%",
            ],
            [
              "Improvement after voice cue",
              f.cues ? f.resolved + " / " + f.cues : "No cues",
            ],
          ].map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
export function FormHistory({
  logs,
  example,
  enabled,
  toggle,
}: {
  logs: Log[];
  example: boolean;
  enabled: boolean;
  toggle: () => void;
}) {
  const [choice, choose] = useState("");
  const groups = new Map<string, Point[]>();
  let camera = 0,
    scored = 0,
    filtered = 0;
  for (const log of logs.slice().sort((a, b) => a.date - b.date)) {
    if (!validTraining(log.training, log.reps)) continue;
    log.training.forEach((row, index) => {
      if (!measuresForm(row.id)) return;
      camera += row.camera;
      if (!row.form) return;
      scored += row.form.n;
      if (!usableForm(row)) {
        filtered++;
        return;
      }
      const key =
        moves[row.id].name +
        " · " +
        (row.form.side ?? "unlabelled") +
        " side" +
        (row.kg === undefined ? " · load unknown" : " · " + loadLabel(row.kg));
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push({ row, log, form: row.form, index });
    });
  }
  const key = groups.has(choice)
    ? choice
    : [...groups.keys()].sort(
        (a, b) => groups.get(b)!.length - groups.get(a)!.length,
      )[0];
  const points = groups.get(key) ?? [];
  return (
    <section className="progress-panel bio-panel">
      <div className="bio-top">
        <div>
          <span className="insight-label">
            {example ? "Illustrative data" : "On this device"}
          </span>
          <h2>Movement over time</h2>
        </div>
        {points.length > 0 && (
          <select
            value={key}
            onChange={(e) => choose(e.target.value)}
            aria-label="Movement history exercise"
          >
            {[...groups.keys()].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        )}
      </div>
      {points.length > 0 ? (
        <Chart
          key={key + "/" + points.at(-1)!.log.date + "/" + points.length}
          points={points}
        />
      ) : (
        <p className="bio-empty">
          {enabled || example
            ? "No comparable sets in this period."
            : "Turn on movement history to start a personal baseline."}{" "}
          Finish a scored camera set, such as a squat, curl, hip hinge or
          overhead press. Keep the same camera side and distance.
        </p>
      )}
      {camera > 0 && (
        <p className="bio-evidence">
          {scored} saved scores across {camera} camera reps in supported
          exercises.{" "}
          {filtered
            ? filtered + " sets below coverage or with mixed sides."
            : ""}
        </p>
      )}
      <p className="bio-note">
        Each bar is a set average, grouped by movement, camera side and logged
        weight. Only sets with ≥3 scored reps and ≥80% coverage appear. Unknown
        loads may differ. Camera position can change 2D estimates.
      </p>
      <details>
        <summary>How to read these measurements</summary>
        <p>
          Control compares the angular path out and back with the full path
          travelled. Range spread is the difference between the widest and
          narrowest scored rep in a set. Rep time combines lift, hold and
          lowering. Visibility is the lowest pose model visibility across the
          scored movements’ tracked joints. It does not measure accuracy.
          Follow-up counts a change only on the next comparable rep after a
          completed voice cue. It cannot establish cause. Scores cannot assess
          injury risk.
        </p>
      </details>
      {!example && <FormConsent enabled={enabled} toggle={toggle} />}
    </section>
  );
}

type Props = {
  logs: Log[];
  today: number;
  plan: Plan;
  apply: (p: Plan) => void;
  save: EditLog;
  synced: boolean;
  example: boolean;
};
export function ProgressionPanel({
  logs,
  today,
  plan,
  apply,
  save,
  synced,
  example,
}: Props) {
  const { decisions, next, changes } = progression(plan, logs, today);
  const [selected, choose] = useState("");
  const detailed = logs.filter(
    (l) =>
      l.sessionId &&
      dayOf(l.date) <= today &&
      validTraining(l.training, l.reps),
  );
  const log = detailed.find((l) => l.sessionId === selected) ?? detailed[0];
  return (
    <div className="next-grid">
      <section className="progress-panel next-plan">
        <span className="insight-label">Progression · last 28 days</span>
        <h2>{example ? "Example targets" : "Your next targets"}</h2>
        <p>
          {plan.title} · {plan.rounds} {plan.rounds === 1 ? "round" : "rounds"}
        </p>
        {decisions.map(({ id, change, reason }, i) => {
          const item = plan.items[i];
          return (
            <div className="next-decision" key={id}>
              <div>
                <b>{moves[id].name}</b>
                <span>
                  {item.reps} reps
                  {(change?.kg ?? item.kg)
                    ? " · " + (change?.kg ?? item.kg) + " kg"
                    : ""}
                  {change && (
                    <strong>
                      <ArrowRight size={14} />
                      {change.to} reps
                      {change.nextKg ? " · " + change.nextKg + " kg" : ""}
                    </strong>
                  )}
                </span>
              </div>
              <p>{reason}</p>
            </div>
          );
        })}
        {!!changes.length && !example && (
          <button className="primary" onClick={() => apply(next)}>
            Apply new targets <ArrowRight size={17} />
          </button>
        )}
        <details>
          <summary>Why these targets?</summary>
          <p>
            These are optional planning rules. Forma checks matching sets on two
            different days at the same load, with effort of 7/10 or less. For
            camera sets, it also checks coverage, control and range. Normally
            the next step is one rep. For weighted lifts from 12 reps, the
            suggestion may trade two reps for up to 2.5% more weight. Confirm
            only what feels appropriate. Paused sets stay unchanged.
          </p>
        </details>
      </section>
      <section className="progress-panel next-plan">
        <span className="insight-label">
          {example ? "Example log" : "Workout log"}
        </span>
        <h2>Set by set</h2>
        {log ? (
          <>
            <select
              aria-label="Session to review"
              value={log.sessionId}
              onChange={(e) => choose(e.target.value)}
            >
              {detailed.map((l) => (
                <option key={l.sessionId} value={l.sessionId}>
                  {shortDate(l.date)} ·{" "}
                  {new Date(l.date).toLocaleTimeString("en-IN", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  · {l.title}
                </option>
              ))}
            </select>
            <div className="log-rows">
              {log.training!.map((s, i) => (
                <div key={i}>
                  <span>
                    {i + 1} · {moves[s.id].name}
                    <small>
                      {s.camera} camera · {s.reps - s.camera} manual
                    </small>
                  </span>
                  <b>
                    {s.reps}/{s.target}
                    <small>reps</small>
                  </b>
                  <b>
                    {s.kg ?? "—"}
                    <small>kg</small>
                  </b>
                  <b>
                    {s.effort ?? "—"}
                    <small>effort</small>
                  </b>
                </div>
              ))}
            </div>
            {!example && (
              <SetEditor
                key={log.sessionId + JSON.stringify(log.training)}
                log={log}
                save={save}
                synced={synced}
              />
            )}
          </>
        ) : (
          <p>
            New workouts appear here with reps for every set. Weight and effort
            can be added afterwards. Older workouts keep their original totals.
          </p>
        )}
      </section>
    </div>
  );
}
