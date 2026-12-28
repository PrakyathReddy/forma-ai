import { voiceCommand } from "./voiceIntent.ts";
import { listen } from "./voice.ts";

// PCM comes from the same mono 16 kHz worklet as the conversation.
// At most five seconds in memory, including 240 ms before the onset.
// Only a missed spoken turn can trigger the independent stop check.
export function wavClip(frames: ArrayBuffer[]) {
  const bytes = frames.reduce((n, f) => n + f.byteLength, 0);
  const header = new ArrayBuffer(44),
    view = new DataView(header);
  const tag = (at: number, s: string) =>
    new Uint8Array(header, at, s.length).set(new TextEncoder().encode(s));
  tag(0, "RIFF");
  view.setUint32(4, 36 + bytes, true);
  tag(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, bytes, true);
  return new Blob([header, ...frames], { type: "audio/wav" });
}
type Halt = "stop" | "mute" | "pause";
export function interruptGuard(
  halt: (command: Halt) => void,
  transcribe = listen,
) {
  let frames: ArrayBuffer[] = [];
  let loud = 0,
    trailing = 0,
    voiced = false,
    tooLong = false,
    closed = false,
    attempts = 0;
  // A second stop can arrive while the first recheck is still in flight.
  // Bound the total work per conversation, without blocking a newer command.
  const requests = new Set<AbortController>();
  function clear() {
    frames = [];
    loud = 0;
    trailing = 0;
    voiced = false;
    tooLong = false;
  }
  function received() {
    for (const request of requests) request.abort();
    requests.clear();
    clear();
  }
  function check() {
    if (!voiced || tooLong || attempts >= 3) {
      clear();
      return;
    }
    const clip = wavClip(frames);
    clear();
    const ac = new AbortController();
    requests.add(ac);
    const signal = AbortSignal.any([ac.signal, AbortSignal.timeout(8000)]);
    attempts++;
    function unavailable() {
      // A cancellation from an actual transcript, a newer in-flight request
      // or a closed conversation must never force a late pause.
      if (closed || ac.signal.aborted || !requests.has(ac) || requests.size > 1)
        return;
      received();
      halt("pause");
    }
    void transcribe(clip, signal)
      .then((text) => {
        if (closed || ac.signal.aborted || !requests.has(ac)) return;
        if (signal.aborted || !text.trim()) return unavailable();
        const action = voiceCommand(text.trim());
        // Transcription fallback never grants consent or resumes tracking.
        if (action === "stop" || action === "mute" || action === "pause") {
          received();
          halt(action);
        }
      })
      .catch(unavailable)
      .finally(() => {
        requests.delete(ac);
      });
  }
  function push(data: ArrayBuffer) {
    if (closed || data.byteLength !== 1280 || attempts >= 3) return;
    let energy = 0;
    const pcm = new Int16Array(data);
    for (const x of pcm) energy += x * x;
    const above = energy / pcm.length > 430 * 430;
    if (!tooLong) frames.push(data);
    if (above) {
      if (++loud >= 3) voiced = true;
      trailing = 0;
    } else {
      loud = 0;
      trailing++;
    }
    if (!voiced && frames.length > 9) frames.shift();
    // Never clip the start of a longer utterance and lose a negation.
    if (frames.length > 125) {
      frames = [];
      tooLong = true;
    }
    if (voiced && trailing >= 25) check();
  }
  return {
    push,
    received,
    close() {
      closed = true;
      received();
    },
  };
}
