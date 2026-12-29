import { prepareClip } from "./countAudio";
import type { Lang } from "./domain";

// Only fetch fixed, public phrases. No recording, workout or landmarks.
// A warm clip is usable only for the exact language and observation.
export function warmReaction(line: string, lang: Lang) {
  let clip: Blob | undefined;
  void prepareClip(line, lang, AbortSignal.timeout(4500))
    .then((audio) => {
      clip = audio;
    })
    .catch(() => {});
  return (actual: string, language: Lang) =>
    actual === line && language === lang ? clip : undefined;
}
