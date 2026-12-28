import { useEffect, useLayoutEffect, useState } from "react";
import { AccountError, authRequest } from "./auth";
import { initial } from "./domain";
import { validSyncData, type SyncData } from "./syncData";
import { mergeSync } from "./syncMerge";

type Snapshot = { revision: number; reset: number; data: SyncData | null };
type Choice = "local" | "remote";
type Status =
  | "off"
  | "pending"
  | "syncing"
  | "synced"
  | "offline"
  | "conflict"
  | "removed"
  | "deferred"
  | "error";
type Display = {
  status: Status;
  message?: string;
  checked?: number;
  conflicts?: string[];
  local?: SyncData;
  remote?: SyncData;
};
const empty: SyncData = {
  plan: initial,
  memory: null,
  restDay: null,
  activity: [],
  inProgress: null,
};
const fields = Object.keys(empty) as (keyof SyncData)[];
const encode = JSON.stringify;
const equal = (a: unknown, b: unknown) => encode(a) === encode(b);
class SyncProblem extends Error {}

function deviceData(prefix: string) {
  const data = Object.fromEntries(
    fields.map((field) => {
      const value = localStorage.getItem(prefix + field);
      return [field, value === null ? empty[field] : JSON.parse(value)];
    }),
  );
  if (data.inProgress?.pendingAt !== undefined)
    throw new SyncProblem(
      "Finish saving the paused workout to Activity before syncing.",
    );
  if (!validSyncData(data))
    throw new SyncProblem(
      "Some workout data needs review. This device’s copy is unchanged.",
    );
  return data;
}

// Write the common base last. On quota failure restore any fields that
// changed so the next retry doesn't mistake a partial download for edits.
function commitBrowser(changes: Map<string, string | null>) {
  const undo = new Map<string, string | null>();
  function write(key: string, value: string | null) {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  }
  try {
    for (const [key, value] of changes) {
      const before = localStorage.getItem(key);
      write(key, value);
      undo.set(key, before);
    }
  } catch (error) {
    for (const [key, value] of Array.from(undo).reverse()) write(key, value);
    throw error;
  }
}

function checkSnapshot(x: Snapshot) {
  if (
    !Number.isSafeInteger(x.revision) ||
    x.revision < 0 ||
    !Number.isSafeInteger(x.reset) ||
    x.reset < 0 ||
    x.reset > x.revision ||
    (x.data !== null && !validSyncData(x.data))
  )
    throw new SyncProblem("Couldn’t verify the saved workouts. Sync paused.");
  return x;
}

// Only this checkpoint implies consent. A guest, another account, or a new
// browser never uploads anything until that browser explicitly opts in.
export function syncEnabled(prefix: string) {
  try {
    return localStorage.getItem(prefix + "sync") !== null;
  } catch {
    return false;
  }
}

class Sync {
  prefix: string;
  account: string;
  key: string;
  enabled: boolean;
  blocked = false;
  active = false;
  timer?: number;
  request?: AbortController;
  pending = false;
  rehydrate = false;
  decision?: { revision: number; local: SyncData };
  report: (state: Display) => void;
  apply: (data: SyncData) => void = () => {};
  constructor(account: string, report: (state: Display) => void) {
    this.account = account;
    this.prefix = "forma.user." + account + ".";
    this.key = this.prefix + "sync";
    this.enabled = !!account && syncEnabled(this.prefix);
    this.report = report;
  }
  cancel() {
    window.clearTimeout(this.timer);
    this.timer = undefined;
    this.request?.abort();
    this.request = undefined;
    this.pending = false;
  }
  enable = () => {
    if (!this.account || this.enabled) return;
    try {
      localStorage.setItem(this.key, "null");
      this.enabled = true;
      this.schedule(0);
    } catch {
      this.report({
        status: "off",
        message: "Allow browser storage to enable sync.",
      });
    }
  };
  disable = (removed = false) => {
    try {
      localStorage.removeItem(this.key);
    } catch {
      this.report({
        status: "error",
        message: "Couldn’t update browser storage.",
      });
      return;
    }
    this.cancel();
    this.enabled = false;
    this.decision = undefined;
    this.report({ status: removed ? "removed" : "off" });
  };
  schedule = (delay = 700) => {
    if (!this.enabled || !this.active || this.decision) return;
    if (this.request) {
      this.pending = true;
      return;
    }
    if (this.timer !== undefined && delay > 0) return;
    window.clearTimeout(this.timer);
    this.report({ status: delay > 0 ? "pending" : "syncing" });
    this.timer = window.setTimeout(() => {
      this.timer = undefined;
      void this.run();
    }, delay);
  };
  refresh = () => this.schedule(0);
  progress = (immediate: boolean) => this.schedule(immediate ? 0 : 3500);
  resolve = (prefer: Choice) => void this.run(prefer);
  erase = () => void this.run("erase");

  async run(choice?: Choice | "erase") {
    if (!this.enabled || !this.active || this.request) return;
    window.clearTimeout(this.timer);
    this.timer = undefined;
    const change = this.decision;
    this.decision = undefined;
    if (!navigator.onLine) {
      this.report({ status: "offline" });
      return;
    }
    const controller = new AbortController();
    this.request = controller;
    this.report({ status: "syncing" });
    const job = async () => {
      const { signal } = controller;
      signal.throwIfAborted();
      if (this.rehydrate && !this.blocked) {
        this.apply(deviceData(this.prefix));
        this.rehydrate = false;
      }
      const raw = localStorage.getItem(this.key);
      if (raw === null) return;
      const previous = JSON.parse(raw) as Snapshot | null;
      if (previous) checkSnapshot(previous);
      const api = (payload: object) =>
        authRequest<Snapshot>(
          "sync",
          { account: this.account, ...payload },
          signal,
        );
      if (choice === "erase") {
        if (!previous)
          throw new SyncProblem("Sync once before removing the server copy.");
        await api({ revision: previous.revision, data: null });
        if (!signal.aborted) this.disable(true);
        return;
      }
      for (let attempt = 0; attempt < 3; attempt++) {
        const result = await api({ revision: previous?.revision });
        signal.throwIfAborted();
        // Use cached data only if the server confirmed that exact revision.
        const remote = checkSnapshot(
          result.data === undefined && previous?.revision === result.revision
            ? { ...result, data: previous.data }
            : result,
        );
        if (previous && remote.reset > previous.revision) {
          this.disable(true);
          return;
        }
        if (previous && remote.revision < previous.revision)
          throw new SyncProblem(
            "The server has an older copy. Your workouts are safe on this device.",
          );
        const local = deviceData(this.prefix);
        const prefer =
          change?.revision === remote.revision && equal(change.local, local)
            ? choice
            : undefined;
        const { data, conflicts } = mergeSync(
          previous?.data ?? null,
          local,
          remote.data,
          prefer,
        );
        if (conflicts.length) {
          this.decision = { revision: remote.revision, local };
          this.report({
            status: "conflict",
            conflicts,
            local,
            remote: remote.data!,
          });
          return;
        }
        if (!validSyncData(data))
          throw new SyncProblem("Unable to combine these workouts safely.");
        const incoming = !equal(local, data);
        // A remote plan change must not block an active workout's outgoing
        // reps. Only defer the on-screen replacement and advancing our base.
        let next = remote;
        if (!equal(data, remote.data)) {
          try {
            const saved = await api({ revision: remote.revision, data });
            next = checkSnapshot({ ...saved, data });
          } catch (error) {
            if (error instanceof AccountError && error.status === 409) continue;
            throw error;
          }
        }
        signal.throwIfAborted();
        if (localStorage.getItem(this.key) !== raw) {
          this.pending = true;
          return;
        }
        // Reps logged while the request was in flight belong to the next
        // pass. A late response must never roll them back.
        const changed = !equal(local, deviceData(this.prefix));
        if (incoming && (changed || this.blocked)) {
          this.report({ status: "deferred" });
          if (!this.blocked) this.pending = true;
          return;
        }
        const updates = new Map<string, string | null>();
        if (incoming) {
          for (const field of fields) {
            if (!equal(data[field], local[field]))
              updates.set(
                this.prefix + field,
                field === "inProgress" && data[field] === null
                  ? null
                  : encode(data[field]),
              );
          }
        }
        if (!previous || next.revision !== previous.revision)
          updates.set(this.key, encode(next));
        commitBrowser(updates);
        if (incoming) this.apply(data);
        if (changed) this.pending = true;
        this.report({ status: "synced", checked: Date.now() });
        return;
      }
      throw new SyncProblem(
        "Another device is updating your workouts. Try syncing again.",
      );
    };
    try {
      if (navigator.locks)
        await navigator.locks.request(
          this.key,
          { signal: controller.signal },
          job,
        );
      else await job();
    } catch (error) {
      if (controller.signal.aborted) return;
      const status = error instanceof AccountError ? error.status : 0;
      const message =
        error instanceof SyncProblem
          ? error.message
          : status === 413
            ? "This history is too large to sync. It is still on this device."
            : status === 401 || status === 403
              ? "Sign in again to resume syncing."
              : status === 409
                ? "The server copy changed. Sync again before deleting it."
                : error instanceof DOMException &&
                    error.name === "QuotaExceededError"
                  ? "Browser storage full. Free space and retry."
                  : "Couldn’t sync. Your local changes will retry when connected.";
      this.report(
        navigator.onLine ? { status: "error", message } : { status: "offline" },
      );
    } finally {
      if (this.request === controller) {
        this.request = undefined;
        if (this.pending) {
          this.pending = false;
          this.schedule(this.blocked ? 3500 : 600);
        }
      }
    }
  }

  start() {
    if (!this.account) return;
    this.active = true;
    const visible = () => {
      if (!document.hidden) this.refresh();
    };
    const receive = (e: StorageEvent) => {
      if (e.key === this.key || e.key === null) {
        this.enabled = syncEnabled(this.prefix);
        this.decision = undefined;
        if (!this.enabled) {
          this.cancel();
          this.report({ status: "off" });
          return;
        }
        this.rehydrate = true;
        this.refresh();
      }
    };
    this.refresh();
    window.addEventListener("storage", receive);
    window.addEventListener("online", this.refresh);
    window.addEventListener("focus", visible);
    document.addEventListener("visibilitychange", visible);
    const interval = window.setInterval(visible, 30000);
    return () => {
      this.active = false;
      this.cancel();
      window.clearInterval(interval);
      window.removeEventListener("storage", receive);
      window.removeEventListener("online", this.refresh);
      window.removeEventListener("focus", visible);
      document.removeEventListener("visibilitychange", visible);
    };
  }
}

export function useWorkoutSync(
  account: string | undefined,
  blocked: boolean,
  apply: (data: SyncData) => void,
) {
  const [state, setState] = useState<Display>({ status: "off" });
  const [sync] = useState(() => new Sync(account ?? "", setState));
  useLayoutEffect(() => {
    sync.apply = apply;
    sync.blocked = blocked;
  });
  useEffect(() => sync.start(), [sync]);
  useEffect(() => {
    if (!blocked) sync.refresh();
  }, [sync, blocked]);
  return { sync, state };
}
export type WorkoutSync = ReturnType<typeof useWorkoutSync>;
