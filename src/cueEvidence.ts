import { cueOutcome, mechanicsKey, type MechanicsKey } from "./biomechanics.ts";
import {
  compareReps,
  duration,
  timeLabel,
  type Comparison,
  type Correction,
} from "./repInsights.ts";
import { lowerFirst } from "./movementProfiles.ts";
import { changeCue } from "./changeCopy.ts";
import { liftCue } from "./liftCues.ts";
import { pathExplanation } from "./pathExplanation.ts";
import type { Lang } from "./domain.ts";
import type { Trial } from "./formMetrics.ts";
import {
  evidenceFor,
  matchedSample,
  reliableClock,
} from "./replayAlignment.ts";
import { trainerCopy } from "./trainerCopy.ts";
import { localizedExplanation } from "./cueExplanations.ts";
import { evidencePrompts } from "./evidenceVoice.ts";

export type CueStatus = "pending" | "improved" | "inconclusive" | "unavailable";
export type CueSummary = { key: MechanicsKey; status: CueStatus };
export type CueReview = CueSummary & {
  cue: Trial;
  next?: Trial;
};

// confirmedAt is set by the two-rep check, never by the path score. A
// question about a correction can refer only to it or its immediate result.
export function cueReview(
  previous?: Trial,
  current?: Trial,
): CueReview | undefined {
  if (!current) return;
  const follows =
    previous?.confirmedAt !== undefined &&
    previous.id === current.id &&
    previous.set === current.set &&
    previous.number + 1 === current.number;
  const cue = follows ? previous : current;
  const m = cue.metrics,
    key = mechanicsKey(cue.id);
  if (
    !key ||
    cue.confirmedAt === undefined ||
    !m?.replay ||
    m.biomechanics?.key !== key ||
    (m.visibility ?? 0) < 80 ||
    m.biomechanics.visibility < 80
  )
    return;
  if (!follows) return { cue, key, status: "pending" };
  return { cue, key, next: current, status: cueOutcome(cue, current) };
}

// The degree labels describe sustained changes over each rep. The next
// frame is sampled at the corresponding phase, not at an invented peak.
export function cueFrames({ cue, next, status }: CueReview) {
  const r = cue.metrics!;
  const observed = evidenceFor(cue.id, r);
  if (!observed) return;
  const b = next?.metrics;
  const matched =
    status !== "unavailable" && b && reliableClock(b)
      ? matchedSample(cue.id, r, b, observed.frame.ms, true)
      : undefined;
  const paired =
    matched &&
    observed.segments.every(([a, b]) => matched.points[a] && matched.points[b])
      ? matched
      : undefined;
  return { observed, paired };
}

// Only localized sentences leave the device for speech. The replay, values
// and even the rep numbers remain with the local renderer.
export function explainEvidence(
  question: "why" | "progress",
  lang: Lang,
  review?: EvidenceSummary,
) {
  const prompt = evidencePrompts(lang);
  if (!review || review.status === "unavailable") return prompt.unavailable;
  if ("path" in review) {
    const { path, status } = review;
    const feedback =
      status === "improved" ? changeCue(lang, path) : liftCue(lang, path);
    if (question === "progress")
      return status === "improved" ? feedback : prompt[status];
    return pathExplanation(lang, path) + " " + feedback;
  }
  const { key, status } = review;
  const c = trainerCopy(lang);
  if (question === "progress")
    return status === "improved" ? c.better[key] : prompt[status];
  return (
    c.noticed[key] +
    " " +
    localizedExplanation(lang, key, "why") +
    (status === "improved" ? " " + c.better[key] : "")
  );
}

export type PathReview = {
  path: Correction;
  cue: Trial;
  next?: Trial;
  status: CueStatus;
  change?: Comparison;
};

export type Review = CueReview | PathReview;
export type EvidenceSummary = CueSummary | Pick<PathReview, "path" | "status">;

// Remember which path cue was selected when the rep finished. A timing
// correction must never highlight an unrelated secondary joint observation.
export function withPathCue(row: Trial, comparison?: Comparison): Trial {
  const m = row.metrics;
  if (
    !m ||
    !m.segment ||
    !m.replay ||
    !reliableClock(m) ||
    (m.visibility ?? 0) < 80 ||
    m.focus === "repeat" ||
    m.focus === "view" ||
    (m.focus === "elbow" && mechanicsKey(row.id) === "curl") ||
    comparison?.mechanics ||
    comparison?.resolved
  )
    return row;
  return { ...row, pathCue: m.focus };
}

export function reviewFor(
  previous?: Trial,
  current?: Trial,
): Review | undefined {
  if (!current) return;
  const mechanics = cueReview(previous, current);
  if (mechanics) return mechanics;
  const prior =
    previous?.pathCue &&
    previous.id === current.id &&
    previous.set === current.set &&
    previous.number + 1 === current.number;
  const cue = prior ? previous : current;
  const path = cue.pathCue;
  if (!path || !cue.metrics?.replay || cue.metrics.focus !== path) return;
  if (!prior) return { path, cue, status: "pending" };
  const m = current.metrics,
    a = cue.metrics;
  const change =
    m &&
    (m.visibility ?? 0) >= 80 &&
    reliableClock(m) &&
    Math.abs(a.range - m.range) <= a.range * 0.15 &&
    (a.fullRange === undefined
      ? m.fullRange === undefined
      : m.fullRange !== undefined &&
        Math.abs(m.fullRange - a.fullRange) <= 0.15 * a.fullRange)
      ? compareReps(cue, current)
      : undefined;
  return {
    path,
    cue,
    next: current,
    change,
    status: !change
      ? "unavailable"
      : change.resolved === path
        ? "improved"
        : "inconclusive",
  };
}

export function summaryFor(review: Review): EvidenceSummary {
  return "path" in review
    ? { path: review.path, status: review.status }
    : { key: review.key, status: review.status };
}

// A timing issue belongs to a full phase. A return difference is visible
// at the end. Drift or reversals require reviewing the complete trajectory.
export function pathDetails({ cue, path }: PathReview) {
  const r = cue.metrics!;
  if (path === "lower" || path === "slowReturn") {
    const from = lowerFirst(cue.id) ? 0 : r.liftMs + r.holdMs;
    const label = path === "lower" ? "Lower" : "Return";
    const other = path === "lower" ? "lift" : "pull";
    return {
      from,
      to: from + r.lowerMs,
      label:
        label +
        " " +
        timeLabel(r.lowerMs) +
        " · " +
        other +
        " " +
        timeLabel(r.liftMs),
    };
  }
  if (path === "return")
    return {
      from: duration(r),
      to: duration(r),
      label: "Start " + r.start + "° · finish " + r.finish + "°",
    };
  const label =
    path === "smooth"
      ? "Joint path " + r.path + "° · arc " + r.range + "°"
      : (path === "elbow" ? "Upper-arm shift " : "Torso movement ") +
        r.drift +
        "°";
  return { from: 0, to: duration(r), label };
}

// Inspecting the second member of a pair must not shift the story forward
// if that rep also triggered a cue. The rep picker starts a fresh selection.
export function reviewAt(attempts: Trial[], index: number, pinned?: number) {
  const base =
    pinned !== undefined &&
    attempts[pinned]?.metrics?.replay &&
    (pinned === index || pinned + 1 === index)
      ? pinned
      : index;
  const anchor = attempts[base];
  const forward =
    anchor && (anchor.confirmedAt !== undefined || anchor.pathCue)
      ? reviewFor(anchor, attempts[base + 1])
      : undefined;
  return forward && forward.cue === anchor
    ? forward
    : reviewFor(attempts[index - 1], attempts[index]);
}
