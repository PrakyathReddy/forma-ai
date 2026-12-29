export const voices = {
  Shubh: "shubh_enhi_ads",
  Dev: "dev_en_conversational",
  Ishita: "ishita_enhi_companion",
  Roopa: "roopa_en_conversational",
} as const;
export type Voice = keyof typeof voices;
export function isVoice(key: unknown): key is Voice {
  return typeof key === "string" && Object.hasOwn(voices, key);
}
export function clipKey(lang: string, text: string, voice: Voice) {
  return (voice === "Shubh" ? "" : voice + ":") + lang + ":" + text;
}
