import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, Mic, MicOff, PencilLine } from "lucide-react";
import { htmlLang, moves, validKg, type Lang } from "./domain";
import type { Log } from "./memory";
import { validTraining, type SetLog } from "./training";
import { dictateSets, type Dictation } from "./dictate";
import "./dictate.css";

export type EditLog = (before: Log, after: Log) => boolean;

function extract(row: SetLog) {
  const { form, ...plain } = row;
  return plain;
}
export function SetEditor({
  log,
  save,
  synced,
  open = false,
  lang,
  autoDictate = false,
  onDictating,
  dictateBlocked = false,
}: {
  log: Log;
  save: EditLog;
  synced: boolean;
  open?: boolean;
  lang?: Lang;
  autoDictate?: boolean;
  onDictating?: (active: boolean) => void;
  dictateBlocked?: boolean;
}) {
  const [edit, toggle] = useState(open);
  const [message, notify] = useState("");
  const [values, setValues] = useState(() =>
    (log.training ?? []).map((s) => ({
      kg: s.kg?.toString() ?? "",
      effort: s.effort?.toString() ?? "",
    })),
  );
  const [turn, show] = useState<Dictation>();
  const job = useRef<AbortController | null>(null);
  const interacted = useRef(false);
  const status = useRef<HTMLDivElement>(null);
  const setsReady = validTraining(log.training, log.reps);
  const canDictate =
    setsReady &&
    !!lang &&
    !dictateBlocked &&
    log.training!.some(
      (row) => row.kg === undefined && row.effort === undefined,
    ) &&
    log.training!.every(
      (row, i) =>
        values[i]?.kg === (row.kg?.toString() ?? "") &&
        values[i]?.effort === (row.effort?.toString() ?? ""),
    );
  function stop() {
    if (!job.current) return;
    job.current.abort();
    job.current = null;
    onDictating?.(false);
    show(undefined);
    notify("Voice logging stopped. Only confirmed entries were saved.");
  }
  useLayoutEffect(() => {
    if (!lang) return;
    function hide() {
      if (document.hidden) stop();
    }
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", stop);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [lang, log.sessionId, dictateBlocked, setsReady]);
  useLayoutEffect(() => {
    if (turn) status.current?.scrollIntoView({ block: "nearest" });
  }, [turn?.line]);
  useEffect(() => {
    if (!autoDictate || !canDictate || interacted.current) return;
    const id = window.setTimeout(() => {
      if (!interacted.current && !document.hidden) void start();
    }, 0);
    return () => window.clearTimeout(id);
  }, [autoDictate, canDictate, lang, log.sessionId]);
  if (!validTraining(log.training, log.reps)) return null;
  const sets = log.training;
  async function start() {
    if (
      !canDictate ||
      !lang ||
      job.current ||
      document.hidden ||
      document.querySelector("dialog[open]")
    )
      return;
    interacted.current = true;
    const ac = new AbortController();
    job.current = ac;
    onDictating?.(true);
    notify("");
    let before = { ...log, training: sets.map(extract) };
    try {
      const message = await dictateSets(
        sets,
        lang,
        ac.signal,
        show,
        (i, pair) => {
          if (
            ac.signal.aborted ||
            document.hidden ||
            document.querySelector("dialog[open]")
          )
            return false;
          const training = before.training.map((row, j) =>
            i === j ? { ...row, ...pair } : row,
          );
          const next = { ...before, training };
          if (!validTraining(training, log.reps) || !save(before, next))
            return false;
          before = next;
          setValues((old) =>
            old.map((row, j) =>
              i === j
                ? { kg: String(pair.kg), effort: String(pair.effort) }
                : row,
            ),
          );
          return true;
        },
      );
      if (!ac.signal.aborted) notify(message);
    } catch {
      if (!ac.signal.aborted)
        notify(
          "Voice logging unavailable. Enter the remaining details manually.",
        );
    } finally {
      if (job.current === ac) {
        job.current = null;
        onDictating?.(false);
        show(undefined);
      }
    }
  }
  function patch(i: number, field: "kg" | "effort", value: string) {
    notify("");
    setValues((old) =>
      old.map((row, j) => (i === j ? { ...row, [field]: value } : row)),
    );
  }
  function commit() {
    const updated = sets.map((row, i) => {
      const { kg: previous, effort: rpe, ...base } = extract(row);
      const { kg, effort } = values[i];
      return {
        ...base,
        ...(kg !== "" ? { kg: Number(kg) } : {}),
        ...(effort !== "" ? { effort: Number(effort) } : {}),
      };
    });
    if (!validTraining(updated, log.reps))
      return notify("Check weight and effort for each set.");
    const previous = { ...log, training: sets.map(extract) };
    if (!save(previous, { ...previous, training: updated }))
      return notify(
        "Changes weren’t saved. Check storage or reopen the latest session.",
      );
    notify("Set details saved");
    toggle(false);
  }
  return (
    <div className="set-editor">
      <button
        type="button"
        className="set-toggle"
        aria-expanded={edit}
        disabled={!!turn}
        onClick={() => {
          interacted.current = true;
          toggle(!edit);
        }}
      >
        <PencilLine size={16} />
        {edit ? "Hide set details" : "Log weight & effort"}
      </button>
      {turn && lang ? (
        <div className="dictate-panel" ref={status} data-phase={turn.phase}>
          <div role="status" aria-live="polite">
            <strong>
              {turn.phase === "listening"
                ? "Listening · Up to 8 seconds"
                : turn.phase === "opening"
                  ? "Opening microphone…"
                  : turn.phase === "checking"
                    ? "Checking your reply · Mic off"
                    : "Forma speaking · Mic off"}
            </strong>
            <p lang={htmlLang(lang)}>{turn.line}</p>
          </div>
          <button type="button" className="secondary" onClick={stop}>
            <MicOff size={16} /> Stop voice logging
          </button>
        </div>
      ) : (
        !edit &&
        canDictate && (
          <div className="dictate-panel">
            <button type="button" className="secondary" onClick={start}>
              <Mic size={16} /> Dictate set details
            </button>
            <small>
              Short replies go to Sarvam. Say total kg and effort from 1 to 10.
              Use 0 kg for bodyweight. Confirm each set or say “skip” or “stop”.{" "}
              {synced && "Saved details sync to your account."}
            </small>
          </div>
        )
      )}
      {edit && (
        <>
          <p>
            Optional per set. Log total external weight in kg, or 0 for
            bodyweight. Effort runs from 1 (easy) to 10 (maximal).{" "}
            {synced
              ? "These entries sync to your account."
              : "Saved with this workout."}
          </p>
          <div className="set-fields set-head">
            <span>Set · reps</span>
            <span>Weight (kg)</span>
            <span>Effort /10</span>
          </div>
          {sets.map((row, i) => {
            const name = moves[row.id].name;
            const label = "Set " + (i + 1) + " " + name;
            return (
              <div className="set-fields" key={i}>
                <div>
                  <b>
                    {i + 1} · {name}
                  </b>
                  <small>
                    {row.reps} / {row.target} reps
                  </small>
                </div>
                <input
                  inputMode="decimal"
                  type="number"
                  min="0"
                  max="1000"
                  step="0.01"
                  placeholder="—"
                  aria-label={label + " kg"}
                  value={values[i].kg}
                  onChange={(e) => patch(i, "kg", e.target.value)}
                />
                <select
                  aria-label={label + " effort"}
                  value={values[i].effort}
                  onChange={(e) => patch(i, "effort", e.target.value)}
                >
                  <option value="">—</option>
                  {Array.from({ length: 10 }, (_, j) => (
                    <option key={j} value={j + 1}>
                      {j + 1}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
          <button
            className="primary"
            type="button"
            disabled={values.some((v) => v.kg !== "" && !validKg(Number(v.kg)))}
            onClick={commit}
          >
            <Check size={16} />
            Save set details
          </button>
          {values.some((v) => v.kg !== "" && !validKg(Number(v.kg))) && (
            <small role="alert">
              Enter 0–1,000 kg with up to two decimals.
            </small>
          )}
        </>
      )}
      {message && <span role="status">{message}</span>}
    </div>
  );
}
