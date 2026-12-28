export const replyWindowMs = 8000;
// Allow a longer thinking pause once a reply spans multiple words.
export function trailingSilenceMs(speechMs: number) {
  return speechMs < 900 ? 480 : 680;
}

// Capture one reply locally. The caller decides whether to send a non-silent
// clip to Saaras. Closing the window at any point discards the entire clip.
export async function captureReply(
  signal: AbortSignal,
  onOpen: () => void,
): Promise<Blob | null> {
  signal.throwIfAborted();
  const interrupted = new DOMException("Listening cancelled.", "AbortError");
  if (document.hidden) throw interrupted;
  if (
    !navigator.mediaDevices?.getUserMedia ||
    !window.MediaRecorder ||
    !window.AudioContext
  )
    throw new Error("Voice replies are unavailable in this browser.");

  return new Promise<Blob | null>((resolve, reject) => {
    let closed = false;
    let stream: MediaStream | undefined,
      context: AudioContext | undefined,
      recorder: MediaRecorder | undefined;
    let poll: number | undefined, timer: number | undefined;
    const cancel = () => finish(null, interrupted);
    const hide = () => {
      if (document.hidden) cancel();
    };
    const timeout = () =>
      finish(null, new DOMException("Microphone timed out.", "TimeoutError"));
    const unavailable = () =>
      finish(null, new Error("Microphone disconnected."));
    function release() {
      window.clearInterval(poll);
      stream?.getTracks().forEach((track) => {
        track.onended = null;
        track.stop();
      });
      stream = undefined;
      void context?.close().catch(() => {});
      context = undefined;
    }
    function finish(clip: Blob | null, error?: unknown) {
      if (closed) return;
      closed = true;
      signal.removeEventListener("abort", cancel);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", cancel);
      window.clearTimeout(timer);
      if (recorder) {
        recorder.onstop = recorder.ondataavailable = recorder.onerror = null;
        if (recorder.state === "recording") recorder.stop();
      }
      release();
      if (error) reject(error);
      else resolve(clip);
    }
    async function open() {
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      // A pending browser permission prompt cannot be cancelled by JS.
      if (closed) {
        mic.getTracks().forEach((track) => track.stop());
        return;
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(timeout, 2000);
      stream = mic;
      const [track] = mic.getAudioTracks();
      if (track?.readyState !== "live") return unavailable();
      track.onended = unavailable;
      const audio = (context = new AudioContext());
      if (audio.state !== "running") await audio.resume();
      if (closed) return;
      const analyser = audio.createAnalyser();
      analyser.fftSize = 2048;
      audio.createMediaStreamSource(mic).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const rec = (recorder = new MediaRecorder(mic));
      const chunks: Blob[] = [];
      let loudFrames = 0,
        heard = false,
        firstSound = 0,
        lastSound = 0,
        sending = false;
      rec.ondataavailable = ({ data }) => {
        if (data.size) chunks.push(data);
      };
      rec.onerror = unavailable;
      rec.onstop = () => {
        if (!sending || !chunks.length) return unavailable();
        finish(new Blob(chunks, { type: rec.mimeType || chunks[0].type }));
      };
      function stop() {
        if (!heard) return finish(null);
        if (rec.state !== "recording") return unavailable();
        sending = true;
        rec.stop();
        // Stop the hardware immediately, even if the encoder stalls.
        release();
        window.clearTimeout(timer);
        timer = window.setTimeout(timeout, 1500);
      }
      rec.start();
      window.clearTimeout(timer);
      timer = window.setTimeout(stop, replyWindowMs);
      poll = window.setInterval(() => {
        if (audio.state !== "running" || track.readyState !== "live")
          return unavailable();
        analyser.getFloatTimeDomainData(samples);
        let power = 0;
        for (const value of samples) power += value * value;
        const now = performance.now();
        // Require sustained energy above about -38 dBFS, ignoring brief clicks.
        if (Math.sqrt(power / samples.length) >= 0.012) {
          lastSound = now;
          if (++loudFrames >= 3 && !heard) {
            firstSound = now - 80;
            heard = true;
          }
        } else {
          loudFrames = 0;
          if (
            heard &&
            now - lastSound >= trailingSilenceMs(lastSound - firstSound)
          )
            stop();
        }
      }, 40);
      onOpen();
    }
    signal.addEventListener("abort", cancel);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", cancel);
    timer = window.setTimeout(timeout, 12000);
    void open().catch((error) => finish(null, error));
  });
}
