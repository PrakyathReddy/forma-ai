import { localizedExplanation } from "./cueExplanations.ts";
import type { MechanicsFeedback } from "./biomechanics.ts";
import type { Lang } from "./domain.ts";
import { trainerCopy } from "./trainerCopy.ts";
import { voiceCommand } from "./voiceIntent.ts";

// Only offer the secondary model questions. Timing, plan changes, symptoms,
// confirmations and explicit commands belong to the existing local controls.
export function isCueQuestion(text: string) {
  const q = text.normalize("NFKC").trim().toLowerCase();
  if (
    !q ||
    q.length > 200 ||
    voiceCommand(q) !== null ||
    /[\p{N}]|[?!.।]\s*\S|\b(and|but|skip|avoid|change my|seconds?|minutes?|time|rest|pause|resume|repeat|stop|yes|no|start|finish|pain|hurt|dizzy|tired|injury|can't|cannot)\b|వద్దు|ఆపు|నొప్పి|रुको|दर्द/iu.test(
      q,
    )
  )
    return false;
  if (/\b(?:encourage|encouragement|motivate|motivation|cheer)\b/iu.test(q))
    return false;
  return (
    /^(?:(?:hey )?(?:coach|forma)[, ]+)?(?:why|how|explain|what|can you|could you|did|was|which|tell me|do you|show me|does|is that|is my|when|where|should|ela|enduku|kyun|kaise)\b/i.test(
      q,
    ) ||
    /ఎందుకు|ఎలా|ఏంటి|కారణం|क्या|क्यों|कैसे|समझा|எப்படி|ஏன்|ಹೇಗೆ|ಏಕೆ|কেন|কীভাবে|का सांगितले|कसे|કેમ|કેવી|എങ്ങനെ|എന്തിന്|ਕਿਵੇਂ|ਕਿਉਂ|କିପରି|କାହିଁକି/u.test(
      q,
    )
  );
}
export type CueContext = Pick<MechanicsFeedback, "key" | "state">;
export const topics = ["why", "how", "observation", "count", "other"] as const;
export type Topic = (typeof topics)[number];
export function isTopic(value: unknown): value is Topic {
  return typeof value === "string" && topics.some((v) => v === value);
}
// Never infer a cause, injury, muscle activation or percentage from a phone.
// Each explanation describes a quantity that this particular check compares.
export function answerCue(
  topic: Exclude<Topic, "other" | "count">,
  lang: Lang,
  last: string,
  context?: CueContext,
) {
  if (!context || topic === "observation") return last;
  const { key, state } = context;
  const c = trainerCopy(lang);
  const explanation = localizedExplanation(lang, key, topic);
  if (topic === "how") return explanation;
  const seen = state === "improved" ? c.better[key] : c.noticed[key];
  return seen + " " + explanation;
}
