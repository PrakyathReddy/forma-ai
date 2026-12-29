import { handTestName, moves, type Lang } from "./domain.ts";
import { exercise, totalReps, type Workout } from "./workout.ts";
import { trainerCopy } from "./trainerCopy.ts";

export const lookups = [
  "remaining",
  "completed",
  "total",
  "target",
  "next",
  "current",
  "round",
  "form",
  "why",
  "progress",
  "replay",
  "repeatReply",
] as const;
export type Lookup = (typeof lookups)[number];
export function isLookup(value: unknown): value is Lookup {
  return typeof value === "string" && lookups.some((name) => name === value);
}

// Whole turns only. Composite requests still go to the contextual interpreter.
export function liveQuestion(text: string): Lookup | undefined {
  const q = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’']/gu, "")
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")
    .trim()
    .replace(
      /^(?:(?:ok|okay|hey|coach|forma|please|just|so|and|can you|could you|would you|tell me|remind me|let me know|what about|how about) )+/,
      "",
    )
    .replace(/(?: (?:please|coach|forma|again|right now))+$/, "");
  if (
    /^(?:how many (?:more(?: (?:reps|of these))?(?: (?:do i|have i|have we) (?:need|got|have|gotta do|to do))?|(?:reps )?(?:(?:do i|do we) have |have i got |are )?(?:left|remaining))(?: (?:to go|in this set|for this set|to do))?|whats left in this set|whats (?:the |my )?remaining count|how many to go|inka enni (?:reps )?(?:unnayi|cheyali)|aur kitne (?:reps )?baaki hai)$/.test(
      q,
    )
  )
    return "remaining";
  if (
    /^(?:how many (?:reps )?(?:did i do|have i (?:done|completed|finished)|did you (?:get|count)|have you counted)(?: so far)?|(?:how many )?(?:reps )?(?:so far|done already)|whats (?:the |my )?(?:rep )?count|what (?:number|rep) am i on|where am i in (?:this|the) set|enni reps chesanu|kitne reps ho gaye)$/.test(
      q,
    )
  )
    return "completed";
  if (
    /^(?:how many (?:reps )?(?:have i done|did i do|so far) (?:in total|overall|altogether|this workout)|(?:my )?total (?:reps|count)(?: so far)?|(?:in )?total|overall)$/.test(
      q,
    )
  )
    return "total";
  if (
    /^(?:whats (?:my |the )?target(?: for this set)?|how many (?:reps )?(?:are we doing|am i supposed to do|do i need to do|in this set)|how many is the goal)$/.test(
      q,
    )
  )
    return "target";
  if (
    /^(?:whats (?:coming |up )?next|what (?:comes|is) (?:up )?next|what (?:comes |is )?after this(?: one| set)?|(?:which|what) (?:move|exercise) (?:is next|comes next|are we doing next)|whats (?:my |the )?next (?:exercise|move|set)|what (?:do i|do we) do next|next enti|ab kya hai|తర్వాత ఏంటి|आगे क्या है)$/.test(
      q,
    )
  )
    return "next";
  if (
    /^(?:what (?:are we|am i) doing|what (?:exercise|move) is this|what are we working on|whats this (?:move|exercise) called)$/.test(
      q,
    )
  )
    return "current";
  if (
    /^(?:(?:which|what) round (?:are we|am i) (?:on|in)|what round is (?:this|it))$/.test(
      q,
    )
  )
    return "round";
  if (
    /^(?:how (?:did (?:i|that|that one|my last rep) look|do i look|am i doing|was (?:that one|my technique))|hows my (?:technique|form)|(?:check|watch) my (?:form|technique)|am i doing (?:this|it) (?:right|correctly)|what should i (?:fix|correct)|did i do that right)$/.test(
      q,
    )
  )
    return "form";
  if (
    /^(?:was that (?:any )?better|did (?:that|the) (?:change|adjustment|correction) (?:make (?:a|any) difference|help|work)|did (?:that|i) (?:improve|fix it)|did i (?:correct|fix) that|am i improving)$/.test(
      q,
    )
  )
    return "progress";
  if (
    /^(?:what did you notice|what made you say that|why did you (?:say that|correct me)|explain (?:that|your) correction)$/.test(
      q,
    )
  )
    return "why";
  if (
    /^(?:(?:show me|play back|replay|let me see) (?:that|my last|the last)(?: one| rep| repetition)?|play (?:it|that) back)$/.test(
      q,
    )
  )
    return "replay";
  if (
    /^(?:say (?:that|it)|repeat (?:that|your answer|what you said)|what did you (?:just )?say|i (?:missed|didnt catch) that)$/.test(
      q,
    )
  )
    return "repeatReply";
}

// Keep the plan, counts and measurements on the device. Exercise names match the catalog.
const labels: Record<Lang, string[]> = {
  "en-IN": ["This set", "Total reps", "Target", "Up next", "Last set", "Round"],
  "te-IN": ["ఈ సెట్", "మొత్తం రెప్స్", "లక్ష్యం", "తర్వాత", "చివరి సెట్", "రౌండ్"],
  "hi-IN": ["इस सेट में", "कुल रेप्स", "लक्ष्य", "अगला", "आखिरी सेट", "राउंड"],
  "ta-IN": ["இந்த செட்", "மொத்தம்", "இலக்கு", "அடுத்து", "கடைசி செட்", "சுற்று"],
  "kn-IN": ["ಈ ಸೆಟ್", "ಒಟ್ಟು", "ಗುರಿ", "ಮುಂದೆ", "ಕೊನೆಯ ಸೆಟ್", "ಸುತ್ತು"],
  "bn-IN": ["এই সেট", "মোট", "লক্ষ্য", "এরপর", "শেষ সেট", "রাউন্ড"],
  "mr-IN": ["हा सेट", "एकूण", "लक्ष्य", "पुढे", "शेवटचा सेट", "फेरी"],
  "gu-IN": ["આ સેટ", "કુલ", "લક્ષ્ય", "આગળ", "છેલ્લો સેટ", "રાઉન્ડ"],
  "ml-IN": ["ഈ സെറ്റ്", "ആകെ", "ലക്ഷ്യം", "അടുത്തത്", "അവസാന സെറ്റ്", "റൗണ്ട്"],
  "pa-IN": ["ਇਹ ਸੈੱਟ", "ਕੁੱਲ", "ਟੀਚਾ", "ਅੱਗੇ", "ਆਖਰੀ ਸੈੱਟ", "ਰਾਊਂਡ"],
  "od-IN": ["ଏହି ସେଟ୍", "ମୋଟ", "ଲକ୍ଷ୍ୟ", "ପରେ", "ଶେଷ ସେଟ୍", "ରାଉଣ୍ଡ"],
};
export function liveAnswer(
  q: Lookup,
  w: Workout,
  lang: Lang,
  observed?: string,
  previous?: string,
) {
  const [set, total, target, next, last, round] = labels[lang];
  const item = exercise(w),
    { items, rounds } = w.plan;
  const name = (id: number) => moves[id]?.name ?? handTestName;
  const c = trainerCopy(lang);
  switch (q) {
    case "remaining":
      return c.remaining(item.reps - w.count);
    case "completed":
      return lang === "en-IN"
        ? `You've done ${w.count} of ${item.reps} in this set.`
        : `${set}, ${w.count}. ${target}, ${item.reps}.`;
    case "total":
      return `${total}, ${totalReps(w)}.`;
    case "target":
      return `${target}, ${item.reps}.`;
    case "round":
      return `${round} ${Math.floor(w.index / items.length) + 1}.`;
    case "current":
      return name(item.id) + ".";
    case "next": {
      if (w.index + 1 >= items.length * rounds)
        return lang === "en-IN" ? "This is your last set." : last + ".";
      const upcoming = items[(w.index + 1) % items.length];
      return `${next}, ${name(upcoming.id)}. ${target}, ${upcoming.reps}.`;
    }
    case "form":
      return observed ?? c.unseen;
    case "repeatReply":
      return previous;
  }
}

// A narrow fast path for small talk and general questions, not session data.
export function generalConversation(text: string) {
  const t = text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .trim();
  return (
    /^[\x00-\x7F’]*$/.test(text) &&
    !/\b(?:i|me|my|mine|we|our|this|that|these|those|it|left|remaining|next|current|count|last|again|more|less|reps?|set|camera|replay|rest|switch|replace|move on|instead|done|today)\b/.test(
      t,
    ) &&
    /^(?:hey|hi|hello|thanks|thank you|nice|great|who are you|how are you|what muscles? .+|which muscles? .+|what is .+|whats .+|who (?:is|was) .+|why (?:is|do|does) .+|how (?:do|does) .+)$/.test(
      t,
    )
  );
}
