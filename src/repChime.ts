// A single bell strike, with a quieter upper partial and a short glassy
// transient. A small attack avoids clicks. No samples or network requests.
export function ring(audio: BaseAudioContext) {
  const t = audio.currentTime;
  for (const [hz, peak, decay] of [
    [880, 0.032, 0.44],
    [1762, 0.009, 0.28],
    [2672, 0.0028, 0.105],
  ]) {
    const sine = audio.createOscillator(),
      envelope = audio.createGain();
    sine.frequency.value = hz;
    envelope.gain.setValueAtTime(0, t);
    envelope.gain.linearRampToValueAtTime(peak, t + 0.006);
    envelope.gain.exponentialRampToValueAtTime(0.00001, t + decay);
    sine.connect(envelope).connect(audio.destination);
    sine.start(t);
    sine.stop(t + decay + 0.005);
  }
}
