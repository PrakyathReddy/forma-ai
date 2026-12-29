import type { Plot, Trial } from "./formMetrics.ts";
import { familyOf, lowerFirst } from "./movementProfiles.ts";
import { tracksElbow } from "./domain.ts";
import { clearMechanics } from "./biomechanics.ts";

// Reserve the final gap for a committed rep. The outbound sweep slows
// beyond the effort gate. The return follows this rep's observed peak.
export function repSweep(id: number) {
  const family = familyOf(id);
  const [start, turn] =
    family === "raise"
      ? [35, 73]
      : family === "press"
        ? [105, 145]
        : [154, tracksElbow(id) ? 108 : 118];
  const outward = lowerFirst(id) ? "lower" : "lift";
  let peak = 0,
    returnAt = -Infinity;
  return (plot?: Pick<Plot, "degrees" | "phase">, time = 0) => {
    if (
      !plot ||
      !Number.isFinite(plot.degrees) ||
      plot.degrees < 0 ||
      plot.degrees > 180
    ) {
      peak = 0;
      returnAt = -Infinity;
      return 0;
    }
    if (plot.phase === "ready") {
      peak = 0;
      // The counter requires a stable return. Keep the gap open during that hold.
      return time >= returnAt && time - returnAt <= 300 ? 91 : 5;
    }
    const depth = Math.max(0, (plot.degrees - start) / (turn - start));
    peak = Math.max(peak, depth);
    if (plot.phase === "hold") return 50;
    if (plot.phase === outward) {
      returnAt = -Infinity;
      return (
        5 +
        32 * Math.min(1, depth) +
        12 * (1 - Math.exp(-Math.max(0, depth - 1)))
      );
    }
    returnAt = time;
    return 50 + 41 * (1 - depth / Math.max(1, peak));
  };
}

export function cleanRep(t: Trial) {
  const m = t.metrics;
  return (
    !!m &&
    m.score >= 95 &&
    m.score <= 100 &&
    (m.visibility ?? 0) >= 80 &&
    (m.visibility ?? 0) <= 100 &&
    m.focus === "repeat" &&
    !t.variable &&
    !t.pathCue &&
    (!t.match || t.match.range >= 90) &&
    clearMechanics(t)
  );
}
