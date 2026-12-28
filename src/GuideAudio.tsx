import { useEffect, useRef, useState } from "react";
import { Pause, Volume2 } from "lucide-react";
import { languages, type Lang } from "./domain";
import type { MechanicsKey } from "./biomechanics";
import { quiet } from "./voice";

const locales = ["en-IN", "te-IN", "hi-IN"] as const;
type Locale = (typeof locales)[number];
export function GuideAudio({
  movement,
  lang,
}: {
  movement: MechanicsKey;
  lang: Lang;
}) {
  const [locale, pick] = useState<Locale>(
    locales.find((l) => lang === l) ?? "en-IN",
  );
  const [text, captions] = useState<Record<Locale, string>>();
  const [playing, mark] = useState(false);
  const [failed, fail] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const base = "/coaching/" + movement;
  useEffect(() => {
    const ac = new AbortController();
    void fetch(base + ".json", { signal: ac.signal })
      .then((r) => r.json())
      .then((r) => {
        if (
          !ac.signal.aborted &&
          locales.every((l) => typeof r[l] === "string")
        )
          captions(r);
      })
      .catch(() => {
        if (!ac.signal.aborted) fail(true);
      });
    return () => ac.abort();
  }, [base]);
  useEffect(() => {
    const el = audio.current;
    function stop() {
      el?.pause();
    }
    function hide() {
      if (document.hidden) stop();
    }
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", stop);
    return () => {
      stop();
      window.removeEventListener("pagehide", stop);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [locale]);
  return (
    <section className="guide-audio" aria-label="Narrated movement guide">
      <div className="row">
        <button
          className="link"
          disabled={!text}
          onClick={() => {
            const el = audio.current;
            if (!el) return;
            if (!el.paused) {
              el.pause();
              return;
            }
            quiet();
            fail(false);
            void el.play().catch((e) => {
              if (e?.name !== "AbortError") fail(true);
            });
          }}
        >
          {playing ? <Pause size={18} /> : <Volume2 size={18} />}
          {playing ? "Pause guide" : "Listen to guide"}
        </button>
        <select
          aria-label="Guide language"
          value={locale}
          onChange={(e) => {
            mark(false);
            fail(false);
            pick(e.target.value as Locale);
          }}
        >
          {locales.map((l) => (
            <option key={l} value={l}>
              {languages[l]}
            </option>
          ))}
        </select>
      </div>
      <audio
        key={locale}
        ref={audio}
        src={base + "-" + locale + ".mp3"}
        preload="none"
        onPlaying={() => mark(true)}
        onPause={() => mark(false)}
        onEnded={() => mark(false)}
        onError={() => {
          mark(false);
          fail(true);
        }}
      />
      {text && <p lang={locale}>{text[locale]}</p>}
      {failed && (
        <small role="status">Audio unavailable. Use the written guide.</small>
      )}
    </section>
  );
}
