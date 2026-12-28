import { useState, useEffect } from "react";
import {
  Bookmark,
  Check,
  Clock3,
  Feather,
  Footprints,
  Languages,
  Moon,
  PencilLine,
  Play,
  RotateCcw,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { moves, languages, htmlLang, type Plan, type Lang } from "./domain";
import { buildBackup, durationSeconds, type Limits } from "./backup";
import {
  repText,
  durationText,
  type Backup,
  type Memory,
  type History,
} from "./memory";
import { preview, quiet, speak } from "./voice";
import { Photo } from "./Photo";
import { MoveSearch, matchesMove } from "./cameraPicker";

export function PlanVoice({ plan, lang }: { plan: Plan; lang: Lang }) {
  const [text, setText] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => quiet, []);
  const play = (line: string) => {
    setError("");
    speak(line, lang).catch(() =>
      setError("Audio unavailable. Follow the text instead."),
    );
  };
  const english = lang === "en-IN";
  async function getPreview() {
    setBusy(true);
    setError("");
    try {
      const result = await preview(plan, lang);
      setText(result);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="planvoice">
      {text ? (
        <div>
          <span lang={htmlLang(lang)}>{text}</span>{" "}
          <button
            type="button"
            aria-label="Play workout overview"
            className="inline"
            onClick={() => play(text)}
          >
            <Volume2 size={17} />
          </button>
        </div>
      ) : (
        <button
          className="link"
          disabled={busy}
          type="button"
          onClick={getPreview}
        >
          <Languages size={16} />
          {busy
            ? "Preparing overview…"
            : english
              ? "Preview instructions"
              : "Preview in " + languages[lang]}
        </button>
      )}
      {error && (
        <div role="alert" className="error">
          {error}
        </div>
      )}
    </div>
  );
}

export function BackupBar({
  memory,
  history,
  edit,
  start,
  rest,
  comeback,
}: {
  memory: Memory | null;
  history: History;
  edit: () => void;
  start: () => void;
  rest: () => void;
  comeback: () => void;
}) {
  const { wins, returning, last } = history;
  const shortDate = (ts: number) =>
    new Date(ts).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  const title = returning
    ? "Welcome back"
    : memory
      ? memory.cue || "Your saved backup"
      : "Change of plans?";
  return (
    <section
      className={"backup-bar" + (returning ? " returning" : "")}
      aria-label="Backup and comeback"
    >
      <div className="bar-info">
        <div className="memory-symbol">
          {returning ? <RotateCcw /> : memory ? <Bookmark /> : <Feather />}
        </div>
        <div>
          <h3>{title}</h3>
          <p>
            {returning && last && (
              <>
                Last session · {shortDate(last.date)} · {repText(last.reps)}
                {last.complete ? "" : " saved"}
                {". "}
              </>
            )}
            {memory ? (
              <>
                {returning && memory.cue ? memory.cue + " · " : ""}
                {memory.limits.quiet ? "Quiet backup" : "Backup"} · ~
                {durationText(durationSeconds(memory.plan))}
                {wins.length > 0 && (
                  <>
                    {" "}
                    · Completed {wins.length}×, last on{" "}
                    {shortDate(wins[0].date)}
                  </>
                )}
              </>
            ) : returning ? (
              "Pick a pace that fits today."
            ) : (
              "Keep a shorter version ready for busy days."
            )}
          </p>
        </div>
      </div>
      <div className="bar-actions">
        {memory && (
          <button aria-label="Edit backup" className="icon" onClick={edit}>
            <PencilLine size={17} />
          </button>
        )}
        {memory ? (
          <button className="secondary" onClick={start}>
            <Play size={15} fill="currentColor" />
            Start backup
          </button>
        ) : (
          <button className="secondary" onClick={edit}>
            <Clock3 size={16} />
            Plan a backup
          </button>
        )}
        {last && history.daysAway !== 0 && (
          <button
            title="Ask Sarvam using your last workout totals and saved backup"
            onClick={comeback}
            className="link coach-return"
          >
            Coach me back
          </button>
        )}
        <button className="link rest-today" onClick={rest}>
          <Moon size={16} />
          Rest today
        </button>
      </div>
    </section>
  );
}

export const defaultLimits: Limits = {
  seconds: 300,
  quiet: false,
  standing: false,
  avoid: [],
};
export type Draft = {
  base: Plan;
  cue: string;
  limits: Limits;
  completedAt?: number;
  editing?: boolean;
};
export function BackupEditor({
  draft,
  lang,
  memory,
  regular,
  save,
  start,
  forget,
  adapt,
}: {
  draft: Draft;
  lang: Lang;
  memory: Memory | null;
  regular: Plan;
  save: (choice: Backup) => void;
  start: (choice: Backup) => void;
  forget: () => void;
  adapt: (choice: Backup) => void;
}) {
  const [query, search] = useState("");
  const [base, setBase] = useState(draft.base);
  const [cue, setCue] = useState(draft.cue);
  const [limits, setLimits] = useState<Limits>(draft.limits);
  const plan = buildBackup(base, limits);
  const choice = plan ? { plan, limits, cue: cue.trim() } : null;
  const times = [
    ...new Set([60, 90, 180, 300, 480, 600, 900, draft.limits.seconds]),
  ].sort((a, b) => a - b);
  function change(fields: Partial<Limits>) {
    quiet();
    setLimits({ ...limits, ...fields });
  }
  return (
    <div className="backup-form">
      <div className="eyebrow">
        <Bookmark size={14} />
        PERSONAL MEMORY
      </div>
      <h2>
        {draft.editing
          ? "Your saved backup"
          : draft.completedAt
            ? "Remember this session"
            : "Plan a backup"}
      </h2>
      <label className="cue-label">
        {draft.completedAt
          ? "What helped you get started?"
          : "When would this help?"}
        <input
          className="title"
          value={cue}
          maxLength={100}
          placeholder="Late home from work, before dinner…"
          onChange={(e) => setCue(e.target.value)}
        />
      </label>
      <div className="row limit-row">
        <label>
          Time available
          <select
            aria-label="Time available"
            value={limits.seconds}
            onChange={(e) => change({ seconds: Number(e.target.value) })}
          >
            {times.map((t) => (
              <option key={t} value={t}>
                {durationText(t)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => change({ quiet: !limits.quiet })}
          aria-pressed={limits.quiet}
        >
          <VolumeX size={16} />
          Quiet
        </button>
        <button
          type="button"
          onClick={() => change({ standing: !limits.standing })}
          aria-pressed={limits.standing}
        >
          <Footprints size={16} />
          Standing only
        </button>
      </div>
      {limits.quiet && (
        <small>Voice starts off. No jumping jacks or high knees.</small>
      )}
      <details className="exclude">
        <summary>
          Exercises to avoid
          {limits.avoid.length ? " (" + limits.avoid.length + ")" : ""}
        </summary>
        <MoveSearch
          label="Find exercises to avoid"
          value={query}
          onChange={search}
        />
        <div className="move-exclusions" key={query}>
          {!moves.some((_, id) => matchesMove(id, query)) && (
            <small>No exercises match.</small>
          )}
          {moves.map(
            (m, id) =>
              matchesMove(id, query) && (
                <label key={id}>
                  <input
                    type="checkbox"
                    checked={limits.avoid.includes(id)}
                    onChange={(e) =>
                      change({
                        avoid: e.target.checked
                          ? [...limits.avoid, id]
                          : limits.avoid.filter((n) => n !== id),
                      })
                    }
                  />
                  {m.name}
                </label>
              ),
          )}
        </div>
      </details>
      {plan && choice ? (
        <div className="backup-preview">
          <div className="row">
            <strong>
              {plan.rounds} round{plan.rounds === 1 ? "" : "s"} · ~
              {durationText(durationSeconds(plan))}
            </strong>
            <button className="link" onClick={() => adapt(choice)}>
              Adjust with Forma
            </button>
          </div>
          {plan.items.map(({ id, reps, kg }) => (
            <div className="preview-exercise" key={id}>
              <Photo id={id} />
              <b>{moves[id].name}</b>
              <span>
                {kg ? kg + " kg " : ""}× {reps}
              </span>
            </div>
          ))}
          <small>
            {plan.rounds * plan.items.length > 1
              ? "Includes 30 sec of rest between sets. "
              : ""}
            Use your own pace.
          </small>
          <PlanVoice
            key={lang + JSON.stringify(plan)}
            plan={plan}
            lang={lang}
          />
        </div>
      ) : (
        <div className="error" role="alert">
          No familiar movements fit. Adjust your exclusions or start from
          today’s plan.
        </div>
      )}
      {base !== regular && (
        <button
          className="link rebase"
          onClick={() => {
            quiet();
            setBase(regular);
          }}
        >
          <RotateCcw size={13} />
          Rebuild from today’s plan
        </button>
      )}
      <p className="privacy">
        This note, routine and limits sync if you turn on workout sync. Forma
        shares them with Sarvam when you ask the coach. Your regular plan stays
        the same.
      </p>
      <div className="actions">
        {!draft.completedAt && (
          <button
            disabled={!choice}
            className="secondary"
            onClick={() => choice && start(choice)}
          >
            Use once
          </button>
        )}
        <button
          disabled={!choice}
          className="primary"
          onClick={() => choice && save(choice)}
        >
          <Check size={17} />
          {memory
            ? draft.editing
              ? "Save changes"
              : "Replace backup"
            : "Save backup"}
        </button>
      </div>
      {memory && draft.editing && (
        <button onClick={forget} className="link delete-memory">
          <Trash2 size={15} />
          Forget backup
        </button>
      )}
    </div>
  );
}
