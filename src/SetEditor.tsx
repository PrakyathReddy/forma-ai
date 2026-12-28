import { useState } from "react";
import { Check, PencilLine } from "lucide-react";
import { moves, validKg } from "./domain";
import type { Log } from "./memory";
import { validTraining, type SetLog } from "./training";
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
}: {
  log: Log;
  save: EditLog;
  synced: boolean;
  open?: boolean;
}) {
  const [edit, toggle] = useState(open);
  const [message, notify] = useState("");
  const [values, setValues] = useState(() =>
    (log.training ?? []).map((s) => ({
      kg: s.kg?.toString() ?? "",
      effort: s.effort?.toString() ?? "",
    })),
  );
  if (!validTraining(log.training, log.reps)) return null;
  const sets = log.training;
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
        onClick={() => toggle(!edit)}
      >
        <PencilLine size={16} />
        {edit ? "Hide set details" : "Log weight & effort"}
      </button>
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
