import { maxFrameGapMs } from "./tracker.ts";

// Measure motion in video time. Browser scheduling and inference can jitter,
// and a frozen camera can stop delivering callbacks altogether.
export function watchVideoFrames(
  video: HTMLVideoElement,
  onFrame: (timestampMs: number) => void,
  onStall: () => void,
  host: Window = window,
) {
  let stopped = false,
    stalled = false,
    native = typeof video.requestVideoFrameCallback === "function",
    request = 0,
    lastArrival = host.performance.now(),
    lastMedia: number | undefined,
    lastPresented: number | undefined,
    timestamp = 0;

  function interrupt() {
    if (stalled || stopped) return;
    stalled = true;
    onStall();
  }

  // Keep a single watchdog. Recompute the deadline only when it wakes.
  function check() {
    if (stopped) return;
    const remaining = lastArrival + maxFrameGapMs - host.performance.now();
    if (remaining < 0) interrupt();
    else timer = host.setTimeout(check, Math.floor(remaining) + 1);
  }
  let timer = host.setTimeout(check, maxFrameGapMs + 1);

  function schedule() {
    if (native) {
      try {
        request = video.requestVideoFrameCallback(tick);
        return;
      } catch {
        native = false;
      }
    }
    request = host.requestAnimationFrame(tick);
  }

  function tick(_now: number, metadata?: VideoFrameCallbackMetadata) {
    if (stopped) return;
    schedule();
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;

    // Some WebKit MediaStreams present fresh frames with mediaTime stuck
    // at zero. Only use playback time when a new presentation is proven.
    let seconds = metadata?.mediaTime ?? video.currentTime;
    if (metadata && Number.isSafeInteger(metadata.presentedFrames)) {
      const count = metadata.presentedFrames;
      if (seconds === 0 && lastPresented !== undefined) {
        if (count === lastPresented) return;
        if (count > lastPresented && video.currentTime > 0)
          seconds = video.currentTime;
      }
      lastPresented = metadata.mediaTime === 0 ? count : undefined;
    }
    const media = Math.round(seconds * 1000);
    if (!Number.isSafeInteger(media) || media < 0 || media === lastMedia)
      return;
    const wall = host.performance.now();
    const elapsed = wall - lastArrival;
    const delta = lastMedia === undefined ? 0 : media - lastMedia;
    if (
      elapsed > maxFrameGapMs ||
      elapsed < 0 ||
      delta < 0 ||
      delta > maxFrameGapMs
    )
      interrupt();
    if (stopped) return;

    // MediaPipe needs a strictly increasing clock, even when a camera restarts
    // at zero. A gap also tells every tracker to discard partial movement.
    if (lastMedia === undefined) timestamp = media;
    else timestamp += stalled ? Math.max(maxFrameGapMs + 1, delta) : delta;
    lastArrival = wall;
    lastMedia = media;
    if (stalled) {
      host.clearTimeout(timer);
      timer = host.setTimeout(check, maxFrameGapMs + 1);
      stalled = false;
    }
    onFrame(timestamp);
  }

  schedule();
  return () => {
    stopped = true;
    host.clearTimeout(timer);
    if (native) video.cancelVideoFrameCallback?.(request);
    else host.cancelAnimationFrame(request);
  };
}
