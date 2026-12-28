import type { RepMetrics, Trial } from "./formMetrics.ts";
import {
  validTraining,
  validSummary,
  type FormSummary,
  type SetLog,
} from "./training.ts";
import type { Log } from "./memory.ts";

// Private set accumulators live in a profile-scoped key outside sync. The
// app can reload halfway through a set without ever serializing a replay.
type PrivateSet = {
  id: number;
  target: number;
  reps: number;
  camera: number;
  form: FormSummary;
};
type PrivateRow = {
  session: string;
  date: number;
  summaries: (PrivateSet | null)[];
};
type Pending = PrivateSet & {
  min: number;
  max: number;
  last: number;
  totals: Record<string, number>;
};
type Buffer = { session: string; rows: (Pending | null)[] };
type KeyValue = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export const localKey = (prefix: string) => prefix + "movementHistory";
const pendingKey = (prefix: string) => prefix + "movementDraft";
export const repKey = (t: Trial) => t.set + "." + t.number;

function active(store: KeyValue, prefix: string, id: string): Buffer {
  const v = JSON.parse(store.getItem(pendingKey(prefix)) ?? "null");
  return v?.session === id && Array.isArray(v.rows)
    ? v
    : { session: id, rows: [] };
}
// Immediately before the next camera count, a completed correction can
// be linked to exactly one comparable rep in the same uninterrupted set.
export function captureForm(
  prefix: string,
  session: string,
  sets: SetLog[],
  metrics: RepMetrics,
  heard: boolean,
  resolved: boolean,
  store: KeyValue = localStorage,
) {
  if (store.getItem(prefix + "keepForm") !== "true" || !sets.length) return;
  const draft = active(store, prefix, session);
  const i = sets.length - 1,
    { id, reps, target, camera } = sets[i];
  const old = draft.rows[i];
  const continuing =
    old &&
    old.id === id &&
    old.target === target &&
    old.reps < reps &&
    old.camera < camera &&
    validSummary(old.form, old.camera);
  const f = continuing ? old.form : undefined;
  const n = (f?.n ?? 0) + 1;
  const totals: Record<string, number> = {};
  const average = (
    key: "score" | "range" | "liftMs" | "holdMs" | "lowerMs",
  ) => {
    totals[key] = (continuing ? old.totals[key] : 0) + metrics[key];
    return Math.round(totals[key] / n);
  };
  const min = continuing ? Math.min(old.min, metrics.range) : metrics.range;
  const max = continuing ? Math.max(old.max, metrics.range) : metrics.range;
  const cue = !!(continuing && old.last === reps - 1 && heard);
  const form: FormSummary = {
    n,
    score: average("score"),
    range: average("range"),
    spread: Math.round(max - min),
    liftMs: average("liftMs"),
    lowerMs: average("lowerMs"),
    holdMs: average("holdMs"),
    cues: (f?.cues ?? 0) + Number(cue),
    resolved: (f?.resolved ?? 0) + Number(cue && resolved),
    side: !f || metrics.side === f.side ? metrics.side : "mixed",
    visibility:
      metrics.visibility !== undefined
        ? Math.min(f?.visibility ?? 100, metrics.visibility)
        : undefined,
  };
  if (!validSummary(form, camera)) return;
  draft.rows[i] = {
    id,
    target,
    reps,
    camera,
    last: reps,
    min,
    max,
    totals,
    form,
  };
  store.setItem(pendingKey(prefix), JSON.stringify(draft));
}
function read(store: KeyValue, key: string): PrivateRow[] {
  const raw = JSON.parse(store.getItem(key) ?? "[]");
  return Array.isArray(raw)
    ? raw.filter(
        (x) => x && typeof x.session === "string" && Array.isArray(x.summaries),
      )
    : [];
}
export function finishHistory(
  prefix: string,
  entry: Log,
  store: KeyValue = localStorage,
) {
  if (
    !entry.sessionId ||
    !validTraining(entry.training, entry.reps) ||
    store.getItem(prefix + "keepForm") !== "true"
  )
    return;
  const draft = active(store, prefix, entry.sessionId);
  if (!draft.rows.length) return;
  const summaries = entry.training.map(({ id, target, reps, camera }, i) => {
    const prior = draft.rows[i];
    if (
      !prior ||
      prior.id !== id ||
      prior.target !== target ||
      prior.reps > reps ||
      prior.camera > camera ||
      !validSummary(prior.form, camera)
    )
      return null;
    return { id, target, reps, camera, form: prior.form };
  });
  if (summaries.some(Boolean)) {
    const key = localKey(prefix);
    const prior = read(store, key).filter((x) => x.session !== entry.sessionId);
    store.setItem(
      key,
      JSON.stringify([
        { session: entry.sessionId, date: entry.date, summaries },
        ...prior,
      ]),
    );
  }
  store.removeItem(pendingKey(prefix));
}
export function withHistory(
  logs: Log[],
  prefix: string,
  store?: KeyValue,
): Log[] {
  try {
    const byId = new Map(
      read(store ?? localStorage, localKey(prefix)).map((row) => [
        row.session,
        row,
      ]),
    );
    return logs.map((log) => {
      const record = log.sessionId && byId.get(log.sessionId);
      if (
        !record ||
        record.date !== log.date ||
        !validTraining(log.training, log.reps)
      )
        return log;
      const training = log.training.map((row, i) => {
        const saved = record.summaries[i];
        return saved &&
          saved.id === row.id &&
          saved.target === row.target &&
          saved.reps === row.reps &&
          saved.camera === row.camera &&
          validSummary(saved.form, row.camera)
          ? { ...row, form: saved.form }
          : row;
      });
      return { ...log, training };
    });
  } catch {
    return logs;
  }
}
export function pruneHistory(
  prefix: string,
  logs: Log[],
  store: KeyValue = localStorage,
) {
  const key = localKey(prefix);
  const existing = read(store, key);
  const keep = new Set(logs.map((l) => l.sessionId));
  const next = existing.filter((r) => keep.has(r.session));
  if (next.length !== existing.length) {
    if (next.length) store.setItem(key, JSON.stringify(next));
    else store.removeItem(key);
  }
  const draft = store.getItem(pendingKey(prefix));
  if (
    draft &&
    JSON.parse(draft)?.session !==
      JSON.parse(store.getItem(prefix + "inProgress") ?? "null")?.id
  )
    store.removeItem(pendingKey(prefix));
}
export function eraseHistory(prefix: string, store: KeyValue = localStorage) {
  store.removeItem(localKey(prefix));
  store.removeItem(pendingKey(prefix));
}
