import { useEffect, useRef, useState } from "react";
import { Play, Square } from "lucide-react";
import { voices, type Voice } from "./coachVoices";
import { chooseVoice, currentVoice } from "./voicePreference";
import { handWelcome } from "./handWelcome";
import type { Lang } from "./domain";
import { apiPost } from "./voice";
import "./voicePicker.css";

export function VoicePicker({
  lang,
  running,
}: {
  lang: Lang;
  running: boolean;
}) {
  const [chosen, select] = useState(currentVoice);
  const [playing, mark] = useState<Voice>();
  const [error, fail] = useState(false);
  const [saved, persist] = useState(true);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    mark(undefined);
    fail(false);
    const stop = () => {
      if (document.hidden) {
        pending.current?.abort();
        mark(undefined);
      }
    };
    document.addEventListener("visibilitychange", stop);
    return () => {
      pending.current?.abort();
      document.removeEventListener("visibilitychange", stop);
    };
  }, [lang, running]);
  async function preview(voice: Voice) {
    pending.current?.abort();
    fail(false);
    if (voice === playing) {
      mark(undefined);
      return;
    }
    mark(voice);
    const ac = new AbortController();
    pending.current = ac;
    const audio = new Audio();
    function end(failed: boolean) {
      if (ac.signal.aborted) return;
      ac.abort();
      mark(undefined);
      fail(failed);
    }
    ac.signal.onabort = () => {
      audio.onended = audio.onerror = null;
      audio.pause();
      if (audio.src) URL.revokeObjectURL(audio.src);
    };
    try {
      const post = await apiPost({ text: handWelcome[lang], lang, voice });
      const res = await fetch("/api/speak", {
        ...post,
        signal: AbortSignal.any([ac.signal, AbortSignal.timeout(8000)]),
      });
      if (!res.ok) throw Error();
      const blob = await res.blob();
      if (ac.signal.aborted) return;
      audio.onended = () => end(false);
      audio.onerror = () => end(true);
      audio.src = URL.createObjectURL(blob);
      audio.defaultPlaybackRate = audio.playbackRate = 1.15;
      await audio.play();
    } catch {
      end(true);
    }
  }
  if (running)
    return (
      <div className="row option">
        Coach voice <span>{chosen} · Change after workout</span>
      </div>
    );
  return (
    <fieldset className="voice-picker">
      <legend>Coach voice</legend>
      <div>
        {(Object.keys(voices) as Voice[]).map((voice) => (
          <div key={voice}>
            <label>
              <input
                type="radio"
                name="coach-voice"
                checked={chosen === voice}
                onChange={() => {
                  pending.current?.abort();
                  mark(undefined);
                  fail(false);
                  select(voice);
                  persist(chooseVoice(voice));
                }}
              />
              {voice}
            </label>
            <button
              type="button"
              aria-label={(playing === voice ? "Stop " : "Preview ") + voice}
              onClick={() => void preview(voice)}
            >
              {playing === voice ? (
                <Square size={14} fill="currentColor" />
              ) : (
                <Play size={15} fill="currentColor" />
              )}
            </button>
          </div>
        ))}
      </div>
      <small aria-live="polite">
        {error
          ? "Preview unavailable. Try again."
          : !saved
            ? "Saved for this tab only."
            : chosen === "Shubh"
              ? "Shubh has the fastest live replies."
              : "Live replies may take a little longer with " + chosen + "."}
      </small>
    </fieldset>
  );
}
