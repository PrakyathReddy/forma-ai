import { useState, useLayoutEffect, useRef } from "react";
import { moves, type Plan } from "./domain";
import {
  equipmentFor,
  changes,
  reorder,
  type SetupPriority,
} from "./preparation";
import { apiPost } from "./voice";
export function PreparePlan({
  plan,
  apply,
}: {
  plan: Plan;
  apply: (p: Plan) => void;
}) {
  const [key, choose] = useState<SetupPriority>("view");
  const [draft, preview] = useState<Plan>();
  const [busy, pending] = useState(false);
  const [error, warn] = useState(false);
  const task = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => task.current?.abort(), [plan]);
  const current = draft ?? plan;
  const equipment = [
    ...new Set(
      current.items
        .map(({ id, kg }) => equipmentFor(id, !!kg))
        .filter((g) => g !== "Bodyweight"),
    ),
  ];
  const changed = draft?.items.some((row, i) => row.id !== plan.items[i].id);
  async function run() {
    if (busy) return;
    const ac = new AbortController();
    task.current = ac;
    pending(true);
    warn(false);
    preview(undefined);
    try {
      const post = await apiPost({
        ids: plan.items.map((row) => row.id),
        priority: key,
        loaded: plan.items
          .filter((row) => !!row.kg && moves[row.id].gear === "Bodyweight")
          .map((row) => row.id),
      });
      const r = await fetch("/api/prepare", {
        ...post,
        signal: AbortSignal.any([ac.signal, AbortSignal.timeout(24500)]),
      });
      if (!r.ok) throw Error();
      const next = reorder(plan, (await r.json()).order, key);
      if (!next) throw Error();
      if (!ac.signal.aborted) preview(next);
    } catch {
      if (!ac.signal.aborted) warn(true);
    } finally {
      if (!ac.signal.aborted) pending(false);
    }
  }
  return (
    <section className="station-plan">
      <h2>Prepare your space</h2>
      <p>
        Keep the first exercise and group the rest to reduce setup changes. You
        review the order before it changes.
      </p>
      <div className="prep-tabs" role="group" aria-label="Prioritize">
        {(["view", "gear"] as const).map((k) => (
          <button
            key={k}
            disabled={busy}
            aria-pressed={key === k}
            onClick={() => {
              choose(k);
              preview(undefined);
              warn(false);
            }}
          >
            {k === "view" ? "Camera view" : "Equipment"}
          </button>
        ))}
      </div>
      <div className="prep-stats" aria-live="polite">
        {(["view", "gear"] as const).map((k) => (
          <span key={k}>
            {k === "view" ? "View changes" : "Equipment changes"}{" "}
            <b>
              {changes(plan, k)}
              {draft && " → " + changes(draft, k)}
            </b>
          </span>
        ))}
      </div>
      <small>
        {equipment.length
          ? "Have ready · " + equipment.join(", ")
          : "No equipment listed"}{" "}
        · {plan.rounds} {plan.rounds === 1 ? "round" : "rounds"}
      </small>
      <ol>
        {current.items.map(({ id, reps, kg }) => (
          <li key={id}>
            <strong>
              {moves[id].name} × {reps}
              {kg !== undefined ? " · " + kg + " kg" : ""}
            </strong>
            <small>
              {moves[id].view} view · {equipmentFor(id, !!kg)}
            </small>
          </li>
        ))}
      </ol>
      {draft ? (
        changed ? (
          <>
            <p role="status">
              Proposed order. Reps, rounds and loads stay the same. Keep your
              original order if it matters for your workout.
            </p>
            <button className="primary" onClick={() => apply(draft)}>
              Use this order
            </button>
          </>
        ) : (
          <p role="status">
            Cowork kept your current order. You’re ready to set up.
          </p>
        )
      ) : (
        <>
          <small>
            Send exercise names, views, equipment and your priority to Sarvam
            Cowork. Weights and workout history stay out of this request.
          </small>
          {error && (
            <p role="alert">
              Couldn’t verify a setup. Your original order is unchanged.
            </p>
          )}
          <button className="primary" disabled={busy} onClick={run}>
            {busy ? "Preparing…" : "Prepare with Cowork"}
          </button>
        </>
      )}
    </section>
  );
}
