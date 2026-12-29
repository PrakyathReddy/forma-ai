import {currentVoice} from "./voicePreference.ts";
import {clipKey} from "./coachVoices.ts";
import type { Lang } from "./domain";
import manifest from "../hosting/speech/index.json";

// Only the selected stock clip is fetched. No dynamic speech or recordings
// are written to disk. Keep this lookup separate from live generated answers.
const assets = import.meta.glob<string>("../hosting/speech/*.wav", {
  eager: true,
  query: "?url",
  import: "default",
});
export async function prepareClip(
  text: string,
  lang: Lang,
  signal: AbortSignal,
) {
  const key = clipKey(lang,text,currentVoice());
  const file = manifest[key as keyof typeof manifest];
  const url = assets["../hosting/speech/" + file];
  if (!url) throw Error("No prepared clip");
  const response = await fetch(url, { signal });
  if (!response.ok) throw Error("Prepared clip unavailable");
  const blob = await response.blob();
  if (!(blob.type.startsWith("audio/") && blob.size > 44))
    throw Error("Invalid prepared clip");
  return blob;
}
