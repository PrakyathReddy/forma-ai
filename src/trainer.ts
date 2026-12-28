import { mechanicsFeedback, mechanicsKey } from "./biomechanics.ts";
import { changeCue } from "./changeCopy.ts";
import type { Lang } from "./domain.ts";
import type { Trial } from "./formMetrics.ts";
import { liftCue } from "./liftCues.ts";
import { compareReps, type Comparison } from "./repInsights.ts";
import { trainerCopy } from "./trainerCopy.ts";

// All three consumers (meter, voice turn, recap) use the same priority.
// No attempt to rate technique from a path score or a single noisy frame.
export function trainerComparison(
  previous?: Trial,
  current?: Trial,
): Comparison | undefined {
  if (
    current &&
    mechanicsKey(current.id) &&
    [previous, current].some(
      (t) => !t?.metrics || (t.metrics.visibility ?? 0) < 80,
    )
  )
    return;
  const mechanics = mechanicsFeedback(previous, current);
  if (!mechanics) {
    const path = compareReps(previous, current);
    if (
      path?.resolved === "elbow" &&
      current &&
      mechanicsKey(current.id) === "curl"
    )
      return;
    return path;
  }
  return {
    label: mechanics.label,
    before: mechanics.previousDegrees + "°",
    after: mechanics.degrees + "°",
    mechanics,
  };
}

type Topic = "mechanics" | "path";
export type Delivered = { trial: Trial; topic: Topic };
export function responseToCue(
  previous: Trial | undefined,
  delivered: Delivered | undefined,
  comparison?: Comparison,
) {
  if (!delivered || delivered.trial !== previous || !comparison) return;
  if (delivered.topic === "mechanics") {
    return comparison.mechanics?.state;
  }
  if (comparison.mechanics) return;
  return comparison.resolved ? "improved" : "unresolved";
}

export function guidance(
  trial: Trial,
  comparison: Comparison | undefined,
  lang: Lang,
) {
  const m = comparison?.mechanics;
  if (m) {
    const copy = trainerCopy(lang);
    const improved = m.state === "improved";
    return {
      topic: "mechanics",
      line: improved ? copy.better[m.key] : copy.fix[m.key],
      kind: improved ? "change" : "cue",
    } as const;
  }
  if (comparison?.resolved)
    return {
      topic: "path",
      kind: "change",
      line: changeCue(lang, comparison.resolved),
    } as const;
  const trusted =
    !mechanicsKey(trial.id) || (trial.metrics?.visibility ?? 0) >= 80;
  const focus = trusted ? (trial.metrics?.focus ?? "view") : "view";
  // The older single-rep drift heuristic and the sustained curl measure
  // observe the same joint. Don't let an isolated spike bypass the latter.
  const wait =
    focus === "repeat" ||
    (focus === "elbow" && mechanicsKey(trial.id) === "curl");
  return {
    topic: "path",
    kind: wait ? "wait" : focus === "view" ? "view" : "cue",
    line: liftCue(lang, wait ? "repeat" : focus),
  } as const;
}

// Keep just the answer for the current check-in. No landmarks, angles,
// workout history or score are included in a request to a speech service.
export function repAnswer(lang: Lang, trial?: Trial, comparison?: Comparison) {
  const c = trainerCopy(lang);
  if (!trial?.metrics || (trial.metrics.visibility ?? 0) < 80) return c.unseen;
  const message = guidance(trial, comparison, lang);
  if (comparison?.mechanics?.state === "repeated") {
    return c.noticed[comparison.mechanics.key] + " " + message.line;
  }
  if (message.kind !== "wait") return message.line;
  return trial.metrics.biomechanics ? c.steady : c.unseen;
}

function normalize(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’']/gu, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim()
    .replace(/^(?:(?:hey )?forma|coach|okay coach|hey coach) /u, "")
    .replace(/ (?:please|coach|forma)$/u, "");
}

// Deliberately whole utterances. "How was that, but skip squats" must
// never silently discard a constraint or authorize a pending proposal.
const form = new Set(
  [
    "how was that",
    "how was that one",
    "how was my rep",
    "how was that rep",
    "how was my last rep",
    "how was the last rep",
    "how did i do",
    "how am i doing",
    "how did that look",
    "how was my form",
    "hows my form",
    "how is my form",
    "what should i fix",
    "what can i improve",
    "did that look better",
    "was that better",
    "check my form",
    "any tips",
    "what should i work on",
    "what did you see",
    "why that cue",
    "why did you say that",
    "what should i change",
    "ఎలా చేశాను",
    "ఎలా చేసాను",
    "ఎలా ఉంది",
    "నా ఫామ్ ఎలా ఉంది",
    "ఫార్మ్ ఎలా ఉంది",
    "నా ఫార్మ్ ఎలా ఉంది",
    "నా ఫాం ఎలా ఉంది",
    "form ఎలా ఉంది",
    "ela chesanu",
    "form ela undi",
    "कैसा था",
    "मेरा फॉर्म कैसा है",
    "मेरा फॉर्म कैसा था",
    "कैसा किया",
    "form kaisa tha",
  ].map(normalize),
);
const count = new Set(
  [
    "how many left",
    "how many more",
    "how many are left",
    "how many reps left",
    "how many reps are left",
    "how many reps do i have left",
    "how many do i have left",
    "how many more reps",
    "how many to go",
    "whats left in this set",
    "how many left in this set",
    "ఇంకా ఎన్ని",
    "ఇంకా ఎన్ని ఉన్నాయి",
    "ఇంకెన్ని",
    "ఇంకా ఎన్ని రెప్స్",
    "inka enni",
    "कितने बचे हैं",
    "कितने बाकी हैं",
    "कितने और",
    "कितने रेप्स बचे हैं",
    "kitne baaki hain",
  ].map(normalize),
);

export function trainerQuestion(text: string, lang: Lang) {
  const words = normalize(text);
  const c = trainerCopy(lang);
  if (form.has(words) || words === normalize(c.formQuestion)) return "form";
  if (count.has(words) || words === normalize(c.countQuestion)) return "count";
}
