import { useLayoutEffect, useRef } from "react";
import type { Lang } from "./domain";
import type { Alignment } from "./calibration";
import { framingSpeech } from "./framingCopy";
import { speakAndWait } from "./voice";

// A changing view can produce many different messages in a second.
// Wait for a persistent one and abort it as soon as it stops applying.
export function useFramingVoice(
  enabled: boolean,
  lang: Lang,
  id: number,
  status: Alignment | null,
  onError: () => void,
) {
  const prior = useRef({ last: "", sent: -Infinity, count: 0 });
  const fail = useRef(onError);
  fail.current = onError;
  useLayoutEffect(() => {
    if (!enabled || status === "ready") {
      prior.current = { last: "", sent: prior.current.sent, count: 0 };
      return;
    }
    if (!status || status === "steady" || document.hidden) return;
    const text = framingSpeech(lang, id, status);
    const record = prior.current;
    if (record.last === text || record.count >= 4) return;
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => {
        if (document.hidden || controller.signal.aborted) return;
        record.last = text;
        record.sent = performance.now();
        record.count++;
        void speakAndWait(text, lang, controller.signal).catch((e) => {
          if (!controller.signal.aborted && e?.name !== "AbortError")
            fail.current();
        });
      },
      Math.max(1250, record.sent + 6000 - performance.now()),
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [enabled, lang, id, status]);
}
