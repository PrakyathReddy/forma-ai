import assert from "node:assert/strict";

export const exercises = ["squat", "pushup", "jack", "knee", "lunge", "raise"];
export const toleranceSeconds = 0.6;
export const sampleRate = 15;

export function validateClips(clips) {
  assert.ok(Array.isArray(clips) && clips.length, "Empty benchmark");
  for (const key of ["id", "file", "source"]) {
    assert.equal(
      new Set(clips.map((c) => c[key])).size,
      clips.length,
      "Duplicate " + key,
    );
  }
  for (const clip of clips) {
    assert.match(clip.id, /^[a-z0-9_-]+$/i);
    assert.match(clip.file, /^[a-z0-9_-]+\.mp4$/i);
    assert.ok(exercises.includes(clip.move), clip.id);
    assert.match(clip.source, /^https:\/\//);
    assert.ok(
      Number.isFinite(clip.start) &&
        clip.start >= 0 &&
        Number.isFinite(clip.end) &&
        clip.end > clip.start,
      clip.id,
    );
    assert.ok(Array.isArray(clip.returns), clip.id);
    checkTimes(clip.returns, clip.end - clip.start);
  }
}
function checkTimes(list, duration = Infinity) {
  assert.ok(
    list.every(
      (t, i) =>
        Number.isFinite(t) &&
        t >= 0 &&
        t <= duration &&
        (!i || list[i - 1] < t),
    ),
    "Invalid or unsorted rep times",
  );
}

// A rep can only match one annotated return in the same clip. The earliest
// feasible pair always leaves at least as many future matches as skipping it.
export function compareReps(expected, detected, tolerance = toleranceSeconds) {
  checkTimes(expected);
  checkTimes(detected);
  assert.ok(Number.isFinite(tolerance) && tolerance >= 0);
  let i = 0,
    j = 0,
    matched = 0;
  const missed = [],
    extra = [];
  while (i < expected.length && j < detected.length) {
    const diff = detected[j] - expected[i];
    if (diff < -tolerance - 1e-9) extra.push(detected[j++]);
    else if (diff > tolerance + 1e-9) missed.push(expected[i++]);
    else {
      matched++;
      i++;
      j++;
    }
  }
  return {
    matched,
    missed: missed.concat(expected.slice(i)),
    extra: extra.concat(detected.slice(j)),
  };
}

// A correct set total can hide a missed first rep. Compare the first
// annotated return separately. Report timing only for matched pairs, using
// the same order-preserving alignment as the counter benchmark.
export function returnTiming(rows) {
  let firstExpected = 0,
    firstMatched = 0,
    neverReady = 0;
  const errors = [];
  for (const row of rows) {
    if (!row.returns.length) continue;
    firstExpected++;
    if (row.frames > 0 && row.frames === row.missing) neverReady++;
    const missed = new Set(row.missed),
      extra = new Set(row.extra);
    if (!missed.has(row.returns[0])) firstMatched++;
    const hits = row.times.filter((t) => !extra.has(t));
    let i = 0;
    for (const t of row.returns) {
      if (!missed.has(t)) errors.push(Math.abs(hits[i++] - t) * 1000);
    }
    assert.equal(i, hits.length);
  }
  errors.sort((a, b) => a - b);
  const n = errors.length;
  return {
    firstExpected,
    firstMatched,
    neverReady,
    matched: n,
    medianErrorMs: n
      ? Math.round(
          (errors[Math.floor((n - 1) / 2)] + errors[Math.floor(n / 2)]) / 2,
        )
      : null,
    p90ErrorMs: n ? Math.round(errors[Math.ceil(n * 0.9) - 1]) : null,
  };
}

export function summarizeClips(rows) {
  const total = (f) => rows.reduce((sum, r) => sum + f(r), 0);
  return {
    clips: rows.length,
    expected: total((r) => r.returns.length),
    counted: total((r) => r.times.length),
    matched: total((r) => r.matched),
    missed: total((r) => r.missed.length),
    extra: total((r) => r.extra.length),
    exactCounts: total((r) => Number(r.returns.length === r.times.length)),
    exactEvents: total((r) => Number(!r.missed.length && !r.extra.length)),
    frames: total((r) => r.frames),
    unavailable: total((r) => r.missing),
  };
}

// Keep video observations independent of manual annotations. A label audit can
// be rescored without touching the detector, the recordings or the network.
export function scoreReplay(clips, replay) {
  validateClips(clips);
  assert.equal(replay.sampleRate, sampleRate);
  assert.equal(replay.clips.length, clips.length);
  const byId = new Map(replay.clips.map((r) => [r.id, r]));
  const rows = clips.map((clip) => {
    const observation = byId.get(clip.id);
    assert.ok(observation, "Missing observation " + clip.id);
    const { id, move, sha256, times, duration, frames, missing, measured } =
      observation;
    assert.equal(move, clip.move);
    if (clip.sha256) assert.equal(sha256, clip.sha256, id + " video changed");
    assert.ok(
      Number.isInteger(frames) &&
        frames > 0 &&
        Number.isInteger(missing) &&
        missing >= 0 &&
        missing <= frames,
      id,
    );
    assert.ok(Math.abs(duration - (clip.end - clip.start)) < 0.15, id);
    checkTimes(times, duration);
    assert.ok(
      Number.isInteger(measured) &&
        measured >= 0 &&
        measured <= times.length &&
        times.length <= frames - missing,
      id,
    );
    return {
      id,
      move,
      sha256,
      duration,
      frames,
      missing,
      measured,
      times,
      returns: clip.returns,
      ...compareReps(clip.returns, times),
    };
  });
  const positive = rows.filter((r) => r.returns.length > 0);
  const controls = rows.filter((r) => !r.returns.length);
  const byMove = Object.fromEntries(
    exercises
      .filter((m) => positive.some((r) => r.move === m))
      .map((m) => [m, summarizeClips(positive.filter((r) => r.move === m))]),
  );
  return {
    browser: replay.browser,
    sampleRate,
    toleranceSeconds,
    total: summarizeClips(rows),
    positive: summarizeClips(positive),
    controls: summarizeClips(controls),
    byMove,
    timing: Object.fromEntries([
      ...Object.keys(byMove).map((m) => [
        m,
        returnTiming(positive.filter((r) => r.move === m)),
      ]),
      ["all", returnTiming(positive)],
    ]),
    clips: rows,
  };
}
