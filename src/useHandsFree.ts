import { useEffect, useRef } from "react";

// A phone may otherwise lock in the middle of a set. The browser can refuse
// the request or revoke it at any time. A late grant must not outlive consent.
export function useKeepAwake(enabled: boolean) {
  useEffect(() => {
    if (!enabled || document.hidden || !navigator.wakeLock) return;
    let ended = false;
    let lock: WakeLockSentinel | undefined;
    void navigator.wakeLock
      .request("screen")
      .then((granted) => {
        if (ended || document.hidden) return granted.release();
        lock = granted;
      })
      .catch(() => {});
    return () => {
      ended = true;
      void lock?.release().catch(() => {});
    };
  }, [enabled]);
}

// One follow-up for a deliberate pause or a stalled set. A missed reply never
// rearms the mic. The remaining time is for local camera controls only.
export function useHandsFreeWait(
  state: "moving" | "silent" | "checkBack" | "paused" | undefined,
  reps: number,
  onCheck: () => void,
  onTimeout: () => void,
  voiceActivity = 0,
) {
  const latest = useRef({ onCheck, onTimeout });
  latest.current = { onCheck, onTimeout };
  useEffect(() => {
    if (!state) return;
    const timer = window.setTimeout(
      () => {
        if (document.hidden) return;
        if (state === "paused" || state === "silent")
          latest.current.onTimeout();
        else latest.current.onCheck();
      },
      state === "paused" || state === "silent" ? 45000 : 15000,
    );
    return () => window.clearTimeout(timer);
  }, [state, reps, voiceActivity]);
}

// Give immediate, eyes-free feedback without a network round trip per rep.
export function useRepSound(enabled: boolean) {
  const context = useRef<AudioContext | undefined>(undefined);
  useEffect(() => {
    if (!enabled || !window.AudioContext) return;
    try {
      const audio = new AudioContext();
      context.current = audio;
      void audio.resume().catch(() => {});
      return () => {
        context.current = undefined;
        // Let the final short decay finish when the summary replaces the set.
        setTimeout(() => void audio.close().catch(() => {}), 240);
      };
    } catch {
      // Optional feedback. Keep the counter usable without an audio device.
    }
  }, [enabled]);
  return (kind: "clean" | "count" | "changed" | "unclear" = "count") => {
    const audio = context.current;
    if (audio?.state !== "running") return;
    // Same pitch on the double tick. A short, distinct signal avoids
    // competing with the next voice instruction or starting a mic window.
    for (const delay of kind === "changed" ? [0, 0.125] : [0]) {
      const tick = audio.createOscillator();
      const volume = audio.createGain();
      tick.connect(volume).connect(audio.destination);
      const t = audio.currentTime + delay;
      tick.frequency.value = kind === "unclear" ? 392 : 880;
      volume.gain.setValueAtTime(0, t);
      const accent = kind === "clean" || kind === "changed";
      volume.gain.linearRampToValueAtTime(accent ? 0.018 : 0.009, t + 0.009);
      if (kind === "clean")
        tick.frequency.exponentialRampToValueAtTime(660, t + 0.12);
      volume.gain.exponentialRampToValueAtTime(
        0.0001,
        t + (accent ? 0.12 : 0.08),
      );
      tick.start(t);
      tick.stop(t + 0.13);
    }
  };
}
