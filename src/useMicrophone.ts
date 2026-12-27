import { useEffect, useRef, useState } from "react";
import { listen, quiet } from "./voice";

// Both coaches are push-to-talk. Only an intentional stop or the 22s limit
// sends audio. Losing visibility, closing the panel or opening settings cancels it.
export function useMicrophone(
  blocked: boolean,
  onText: (text: string, started: number) => void,
  onError: (message: string) => void,
) {
  const [state, setState] = useState<
    "opening" | "recording" | "reading" | "idle"
  >("idle");
  type Job = {
    cancel: AbortController;
    recorder?: MediaRecorder;
    timer?: number;
  };
  const active = useRef<Job | null>(null);
  const latest = useRef({ onText, onError });
  latest.current = { onText, onError };
  function discard() {
    const job = active.current;
    if (!job) return;
    active.current = null;
    job.cancel.abort();
    window.clearTimeout(job.timer);
    if (job.recorder) {
      job.recorder.onstop = null;
      if (job.recorder.state === "recording") job.recorder.stop();
      job.recorder.stream.getTracks().forEach((t) => t.stop());
    }
    setState("idle");
  }
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) {
        discard();
        quiet();
      }
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      discard();
      quiet();
    };
  }, []);
  useEffect(() => {
    if (blocked) {
      discard();
      quiet();
    }
  }, [blocked]);

  async function toggle() {
    if (blocked || document.hidden) return;
    if (active.current) {
      const rec = active.current.recorder;
      if (rec?.state === "recording") rec.stop();
      return;
    }
    quiet();
    const cancel = new AbortController();
    const job: Job = { cancel };
    active.current = job;
    setState("opening");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (cancel.signal.aborted) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const rec = (job.recorder = new MediaRecorder(stream));
      const parts: Blob[] = [];
      const started = Date.now();
      rec.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      rec.onerror = () => {
        if (!cancel.signal.aborted) {
          discard();
          latest.current.onError("Recording failed. Try typing instead.");
        }
      };
      rec.onstop = async () => {
        window.clearTimeout(job.timer);
        rec.stream.getTracks().forEach((t) => t.stop());
        if (cancel.signal.aborted) return;
        setState("reading");
        try {
          const text = await listen(
            new Blob(parts, { type: rec.mimeType || parts[0]?.type }),
            cancel.signal,
          );
          if (!text?.trim())
            throw Error("I missed that. Try again or type below.");
          if (!cancel.signal.aborted) latest.current.onText(text, started);
        } catch (e) {
          if (!cancel.signal.aborted)
            latest.current.onError((e as Error).message);
        } finally {
          if (!cancel.signal.aborted) {
            active.current = null;
            setState("idle");
          }
        }
      };
      rec.start();
      setState("recording");
      job.timer = window.setTimeout(() => {
        if (rec.state === "recording") rec.stop();
      }, 22000);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      if (!cancel.signal.aborted) {
        discard();
        latest.current.onError(
          "Microphone unavailable. Check permissions or type below.",
        );
      }
    }
  }
  return {
    recording: state === "recording",
    busy:
      state === "opening"
        ? "Opening microphone…"
        : state === "reading"
          ? "Listening back…"
          : "",
    toggle,
  };
}
