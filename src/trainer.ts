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

// Keep a question about the last squeeze separate from a new time budget.
// Never match a fragment of a longer instruction or apply it to other lifts.
const timing = new Set(
  [
    "how long did that take",
    "how long did that one take",
    "how long did my last rep take",
    "how long was that rep",
    "how long was my last squeeze",
    "how fast was that",
    "what was my time",
    "ఎంత సమయం పట్టింది",
    "ఎంత టైం పట్టింది",
    "ఎన్ని సెకన్లు పట్టింది",
    "ఎంత time పట్టింది",
    "कितना समय लगा",
    "कितना टाइम लगा",
    "எவ்வளவு நேரம் ஆனது",
    "ಎಷ್ಟು ಸಮಯ ತೆಗೆದುಕೊಂಡಿತು",
    "কত সময় লাগল",
    "किती वेळ लागला",
    "કેટલો સમય લાગ્યો",
    "എത്ര സമയം എടുത്തു",
    "ਕਿੰਨਾ ਸਮਾਂ ਲੱਗਿਆ",
    "କେତେ ସମୟ ଲାଗିଲା",
  ].map(normalize),
);
export function handTimingQuestion(text: string) {
  return timing.has(normalize(text));
}

// A direct request to see an already captured rep. It never opens the
// camera, authorizes a proposal, or asks a model for missing movement.
export const replayPhrases: Record<Lang, [string, string]> = {
  "en-IN": ["Show me that rep", "Here's your last rep."],
  "te-IN": ["ఆ రెప్ చూపించు", "ఇది మీ చివరి రెప్."],
  "hi-IN": ["पिछला रेप दिखाओ", "ये आपका पिछला रेप है।"],
  "ta-IN": ["கடைசி ரெப்பைக் காட்டு", "இது உங்கள் கடைசி ரெப்."],
  "kn-IN": ["ಹಿಂದಿನ ರೆಪ್ ತೋರಿಸು", "ಇದು ನಿಮ್ಮ ಕೊನೆಯ ರೆಪ್."],
  "bn-IN": ["শেষ রেপটা দেখাও", "এটা আপনার শেষ রেপ।"],
  "mr-IN": ["मागचा रेप दाखव", "हा तुमचा मागचा रेप आहे."],
  "gu-IN": ["છેલ્લો રેપ બતાવો", "આ તમારો છેલ્લો રેપ છે."],
  "ml-IN": ["അവസാന റെപ്പ് കാണിക്കൂ", "ഇതാണ് നിങ്ങളുടെ അവസാന റെപ്പ്."],
  "pa-IN": ["ਪਿਛਲਾ ਰੈਪ ਦਿਖਾਓ", "ਇਹ ਤੁਹਾਡਾ ਪਿਛਲਾ ਰੈਪ ਹੈ।"],
  "od-IN": ["ଶେଷ ରେପ୍ ଦେଖାଅ", "ଏହା ଆପଣଙ୍କ ଶେଷ ରେପ୍।"],
};
const requests = new Set(
  [
    ...Object.values(replayPhrases).map((p) => p[0]),
    "replay that rep",
    "replay my rep",
    "replay my last rep",
    "show me my last rep",
    "show that rep",
    "show my last rep",
    "show the last rep",
    "play back my last rep",
    "చివరి రెప్ చూపించు",
    "లాస్ట్ రెప్ చూపించు",
    "last rep చూపించు",
    "ఆ రెప్ చూపించండి",
    "last rep chupinchu",
    "आखिरी रेप दिखाओ",
    "लास्ट रेप दिखाओ",
    "last rep dikhao",
  ].map(normalize),
);
export function replayRequested(text: string) {
  return requests.has(normalize(text));
}

// Predict the response audio, never the result. Playback still requires
// a comparable camera rep and a completed, matching spoken correction.
export function possibleChange(
  trial: Trial,
  comparison: Comparison | undefined,
  lang: Lang,
) {
  const m = comparison?.mechanics;
  if (m?.state === "repeated") return trainerCopy(lang).better[m.key];
  const key = trial.metrics?.focus;
  if (key && key !== "view" && key !== "repeat") return changeCue(lang, key);
}
export function confirmedChange(
  previous: Trial | undefined,
  current: Trial,
  delivered: Delivered | undefined,
  comparison: Comparison | undefined,
  lang: Lang,
) {
  if (
    !previous ||
    !current.metrics ||
    !previous.metrics ||
    (previous.metrics.visibility ?? 0) < 80 ||
    (current.metrics.visibility ?? 0) < 80 ||
    responseToCue(previous, delivered, comparison) !== "improved"
  )
    return;
  if (
    delivered?.topic === "path" &&
    comparison?.resolved !== previous.metrics.focus
  )
    return;
  const advice = guidance(current, comparison, lang);
  if (advice.kind === "change") return advice.line;
}
