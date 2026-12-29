// Projected angular speed, in degrees per second. Use capture times, not
// render frequency. A median of pairwise slopes limits landmark jitter.
export function jointSpeed() {
  const window: { degrees: number; at: number }[] = [];
  function reset() {
    window.length = 0;
  }
  function read(degrees: number, at: number) {
    if (
      !Number.isFinite(at) ||
      !Number.isFinite(degrees) ||
      degrees < 0 ||
      degrees > 180
    ) {
      reset();
      return;
    }
    const last = window.at(-1);
    if (last && (at <= last.at || at - last.at > 125)) reset();
    window.push({ degrees, at });
    while (window.length > 32 || at - window[0].at > 240) window.shift();
    if (window.length < 4 || at - window[0].at < 120) return;
    const slopes: number[] = [];
    for (let i = 0; i < window.length; i++)
      for (let j = i + 1; j < window.length; j++) {
        const a = window[i],
          b = window[j];
        slopes.push((1000 * (b.degrees - a.degrees)) / (b.at - a.at));
      }
    slopes.sort((a, b) => a - b);
    const mid = Math.floor(slopes.length / 2);
    const rate =
      slopes.length % 2 ? slopes[mid] : (slopes[mid - 1] + slopes[mid]) / 2;
    const span = at - window[0].at;
    // A centered fit must also explain the latest observation. Don't report
    // the pre-turn rate when the arm has already reversed direction.
    const residuals = window
      .map((p) => p.degrees + (rate * (at - p.at)) / 1000)
      .sort((a, b) => a - b);
    const fitted = residuals[Math.floor(window.length / 2)];
    if (
      Math.abs(fitted - degrees) > 5 ||
      residuals.filter((x) => Math.abs(x - fitted) > 5).length > 1
    )
      return;
    if (Math.abs(rate) * span < 3000) return 0;
    return Math.round(Math.abs(rate));
  }
  return { read, reset };
}
