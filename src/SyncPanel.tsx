import { Cloud, CloudCheck, CloudOff, RefreshCw } from "lucide-react";
import type { WorkoutSync } from "./useWorkoutSync";
import type { SyncData } from "./syncData";
import { totalReps } from "./workout";
import { moves, type Plan } from "./domain";

function routine(plan: Plan) {
  return (
    plan.title +
    " · " +
    plan.rounds +
    (plan.rounds === 1 ? " round" : " rounds") +
    " · " +
    plan.items.map(({ id, reps }) => moves[id].name + " × " + reps).join(", ")
  );
}

function describe(data: SyncData, field: string) {
  switch (field) {
    case "workout plan":
      return routine(data.plan);
    case "saved backup":
      return data.memory
        ? routine(data.memory.plan) +
            (data.memory.cue ? " · " + data.memory.cue : "")
        : "No backup";
    case "rest day":
      return data.restDay === null
        ? "No rest day"
        : new Date(data.restDay * 86400000).toLocaleDateString(undefined, {
            timeZone: "UTC",
          });
    default:
      return data.inProgress
        ? routine(data.inProgress.plan) +
            " · " +
            totalReps(data.inProgress) +
            " reps"
        : "No paused workout";
  }
}

export function SyncPanel({ sync, state }: WorkoutSync) {
  const { status, checked } = state;
  const busy = status === "syncing";
  const local = location.hostname === "localhost";
  const Icon =
    status === "synced"
      ? CloudCheck
      : status === "offline" || status === "error"
        ? CloudOff
        : Cloud;
  const message = {
    off: "Saved in this browser",
    synced:
      "Synced" +
      (checked
        ? " at " +
          new Date(checked).toLocaleTimeString(undefined, {
            hour: "numeric",
            minute: "2-digit",
          })
        : ""),
    pending: "Saving changes…",
    syncing: "Syncing…",
    offline: "Offline · Changes will sync when you reconnect.",
    error: "Couldn’t sync. Try again.",
    removed: "Server copy deleted. Sync is off. Local workouts are still here.",
    conflict: "Choose which changes to keep",
    deferred: "New changes will apply when you return to Studio.",
  }[status];
  return (
    <section className="sync-panel" aria-label="Workout sync">
      <div className="sync-title">
        <Icon size={19} aria-hidden />
        Workout sync
      </div>
      <p id="account-storage" role="status">
        {state.message ?? message}
      </p>
      {state.conflicts && state.local && state.remote ? (
        <>
          <p>
            Both devices changed the {state.conflicts.join(" and ")}. Other
            workouts will be combined.
          </p>
          {(["local", "remote"] as const).map((side) => (
            <button
              key={side}
              className="sync-choice"
              aria-labelledby={"sync-choose-" + side}
              aria-describedby={"sync-description-" + side}
              onClick={() => sync.resolve(side)}
            >
              <strong id={"sync-choose-" + side}>
                {side === "local"
                  ? "Keep this device’s version"
                  : "Keep the server version"}
              </strong>
              <span id={"sync-description-" + side}>
                {state
                  .conflicts!.map((field) => describe(state[side]!, field))
                  .join(" · ")}
              </span>
            </button>
          ))}
          <div className="sync-links">
            <button onClick={() => void sync.run()}>Check again</button>
            <button onClick={() => sync.disable()}>Turn off here</button>
          </div>
        </>
      ) : sync.enabled ? (
        <>
          <button className="secondary" disabled={busy} onClick={sync.refresh}>
            <RefreshCw size={15} aria-hidden />
            Sync now
          </button>
          <div className="sync-links">
            <button disabled={busy} onClick={() => sync.disable()}>
              Turn off here
            </button>
            <button
              disabled={busy}
              onClick={() => {
                if (
                  confirm(
                    "Delete the synced copy for this account and turn off sync on connected devices? Workouts saved in your browsers will stay there.",
                  )
                )
                  sync.erase();
              }}
            >
              Delete synced copy
            </button>
          </div>
        </>
      ) : (
        <>
          <p>
            Combine this profile’s history, current plan, backup and note, rest
            days and paused reps with your other devices. Turn on sync on each
            device.
          </p>
          <p>
            {local
              ? "Local test · Data stays on this computer."
              : "Forma stores a copy on its server."}{" "}
            Sync excludes guest workouts, audio and video.
          </p>
          <button className="primary" onClick={sync.enable}>
            Turn on sync
          </button>
        </>
      )}
    </section>
  );
}
