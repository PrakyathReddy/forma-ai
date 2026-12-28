// 40 ms packets, with a short pre-roll so soft onsets are retained.
// Drop an overlong utterance in full instead of treating a fragment as consent.
export function segmentSpeech(
  onStart: () => void,
  onClip: (frames: ArrayBuffer[] | null) => void,
) {
  let frames: ArrayBuffer[] = [],
    loud = 0,
    silence = 0,
    active = false,
    overflow = false;
  return (data: ArrayBuffer) => {
    if (data.byteLength !== 1280) return;
    let energy = 0;
    for (const n of new Int16Array(data)) energy += n * n;
    const sound = energy / 640 > 500 * 500;
    if (!overflow) frames.push(data);
    loud = sound ? loud + 1 : 0;
    silence = sound ? 0 : silence + 1;
    if (!active && loud >= 3) {
      active = true;
      onStart();
    }
    if (!active) {
      if (frames.length > 9) frames.shift();
      return;
    }
    if (frames.length > 200) {
      overflow = true;
      frames = [];
    }
    if (silence >= (frames.length - silence < 31 && !overflow ? 12 : 17)) {
      onClip(overflow ? null : frames);
      frames = [];
      active = overflow = false;
      loud = silence = 0;
    }
  };
}
