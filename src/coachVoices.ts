export const voices = {
  Shubh: "shubh_enhi_ads",
  Ishita: "ishita_enhi_companion",
} as const;
export type Voice = keyof typeof voices;
export function isVoice(key: unknown): key is Voice {
  return typeof key === "string" && Object.hasOwn(voices, key);
}
export function clipKey(lang: string, text: string, voice: Voice) {
  return (voice === "Shubh" ? "" : voice + ":") + lang + ":" + text;
}
