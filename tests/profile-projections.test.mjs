// Independent of the hand-authored projections in profile-poses.mjs. Project
// Forma's packaged MIT-licensed 3D guides into the requested camera view, then
// run the real counter and scoring code. This is a compatibility regression
// for synthetic joint trajectories. It does not test MediaPipe or people.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { calibratedTracker } from "../src/calibration.ts";
import { moves, pulldownId } from "../src/domain.ts";
import { formMeter } from "../src/formMetrics.ts";
import { directory, parseCatalogue } from "../src/libraryData.ts";
import { scored } from "../src/movementProfiles.ts";

function asset(name) {
  const file = readFileSync(
    new URL("../public/" + name + ".bin", import.meta.url),
  );
  const data = name.startsWith("library/") ? gunzipSync(file) : file;
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
}

// Vertex groups influenced by adjacent bones approximate each joint. Their
// weighted skin centroids are useful for projected motion, not anatomical
// ground truth. The other side of the guide uses the second set of bones.
const pairs = [
  [11, 1, 6],
  [13, 6, 7],
  [15, 9, 10],
  [23, 0, 3],
  [25, 3, 4],
  [27, 4, 5],
  [12, 1, 14],
  [14, 14, 15],
  [16, 17, 18],
  [24, 0, 11],
  [26, 11, 12],
  [28, 12, 13],
];
function jointWeights(hand) {
  const mesh = asset(hand === -1 ? "library/overhead" : "study3d/body");
  const body = directory(mesh);
  const spans = body.bytes("spans"),
    bones = body.bytes("bones");
  const floats = (key) => new Float32Array(mesh, ...body.span(key));
  const bind = floats("bind").slice();
  if (hand === 1 || hand === 5) {
    const offsets = floats(hand === 1 ? "flat" : "grip");
    for (let i = 0; i < offsets.length; i += 5)
      bind.set(offsets.subarray(i + 1, i + 5), offsets[i]);
  }
  const centers = pairs.map(([joint]) => ({
    joint,
    weights: new Map(),
    total: 0,
  }));
  // Combine the rig's weighted homogeneous coordinates once, then each
  // frame only needs the guide's 3x4 skin transforms for those joints.
  let base = 0;
  for (const n of spans) {
    const indices = bones.subarray(base, base + n);
    for (const [index, [, a, b]] of pairs.entries()) {
      const ia = indices.indexOf(a),
        ib = indices.indexOf(b);
      if (ia < 0 || ib < 0) continue;
      const anchor = centers[index];
      const w = bind[(base + ia) * 4 + 3] * bind[(base + ib) * 4 + 3];
      anchor.total += w;
      for (let j = 0; j < n; j++) {
        const key = indices[j],
          coord = anchor.weights.get(key) ?? [0, 0, 0, 0];
        for (let k = 0; k < 4; k++) coord[k] += w * bind[4 * (base + j) + k];
        anchor.weights.set(key, coord);
      }
    }
    base += n;
  }
  return centers;
}

function project(path, index, centers, yaw) {
  const p = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
  for (const { joint, weights, total } of centers) {
    const value = [0, 0, 0];
    for (const [bone, q] of weights)
      for (let j = 0; j < 3; j++)
        for (let k = 0; k < 4; k++)
          value[j] += (path[index + bone * 12 + j * 4 + k] * q[k]) / total;
    const [x, y, z] = value;
    p[joint] = {
      x: 320 + 200 * (x * Math.sin(yaw) + z * Math.cos(yaw)),
      y: 436 - 200 * y,
      visibility: 0.95,
    };
  }
  return p;
}

// Side-on is zero. In a pure side view the projected arm can disappear
// against the shoulder, so test the slight offsets recommended in the app.
function viewAngle(id) {
  const move = moves[id];
  if (move.view === "Front") return 90;
  if (id > pulldownId && move.family === "pushup") return 15;
  if (id > pulldownId && move.family === "pulldown") return -35;
  return 0;
}

function replay(id, clip, centers, entry, shift = 0, mirrored = false) {
  const path = clip.floats("good");
  const n = path.length / (19 * 12);
  const dt = (1000 * entry.seconds) / (n - 1);
  const degrees = viewAngle(id) + shift;
  const yaw = ((mirrored ? 180 - degrees : degrees) * Math.PI) / 180;
  const tracker = calibratedTracker(id),
    meter = formMeter(id);
  let reps = 0,
    measured = 0;
  const settle = Math.ceil(600 / dt);
  for (let i = -settle; i < n + settle; i++) {
    const index = 228 * Math.min(n - 1, Math.max(0, i));
    const points = project(path, index, centers, yaw);
    // In profile the far limb may be hidden. The tracker cannot combine
    // flexion from one arm or leg with extension on the other.
    if (moves[id].view === "Side") {
      for (const j of [11, 13, 15, 23, 25, 27])
        points[mirrored ? j : j + 1].visibility = 0.52;
    }
    const time = dt * (i + settle);
    const frame = tracker(points, time, 640, 480);
    const { metrics } = meter.frame(points, frame, time, 480);
    if (frame.rep) reps++;
    if (metrics) {
      assert.ok(
        frame.rep && metrics.lowerMs > 0 && metrics.liftMs > 0,
        moves[id].name,
      );
      measured++;
    }
  }
  return { reps, measured };
}

test("all 50 packaged strength guides produce one complete measured cycle in the suggested view", (t) => {
  const book = parseCatalogue(asset("library/catalog"));
  const rigs = new Map();
  const betas = new Map();
  for (const [id, move] of moves.entries())
    if (id > pulldownId && scored(id)) betas.set(move.family, id);
  let count = 0,
    extraViews = 0,
    counts = 0,
    measures = 0,
    controls = 0;
  const incomplete = new Set();
  for (const [id, move] of moves.entries()) {
    if (!scored(id)) continue;
    const entry = book.entries.find((e) => e.id === move.slug);
    const clip = directory(asset("library/" + book.motions[entry.id])).extract(
      entry.id,
    );
    const hand = clip.head.scene.hand;
    if (!rigs.has(hand)) rigs.set(hand, jointWeights(hand));
    const centers = rigs.get(hand);
    for (const mirrored of [false, true]) {
      const exact = replay(id, clip, centers, entry, 0, mirrored);
      assert.deepEqual(
        exact,
        { reps: 1, measured: 1 },
        move.name + (mirrored ? " mirrored" : ""),
      );
      // A small camera shift may make a joint unobservable. Keep the raw
      // outcomes visible and reject any extra counts instead of forcing a score.
      for (const shift of [-8, 8]) {
        const { reps, measured } = replay(
          id,
          clip,
          centers,
          entry,
          shift,
          mirrored,
        );
        assert.ok(reps <= 1 && measured <= reps, move.name);
        if (!measured) incomplete.add(move.name);
        counts += reps;
        measures += measured;
        extraViews++;
      }
    }
    // Try the animation against each unrelated beta family, in the
    // camera placement that would be used by that family.
    for (const [family, candidate] of betas) {
      if (family === move.family) continue;
      const result = replay(candidate, clip, centers, entry);
      assert.equal(result.reps, 0, move.name + " detected as " + family);
      controls++;
    }
    count++;
  }
  assert.equal(count, 50);
  assert.equal(controls, 350);
  t.diagnostic(
    "Synthetic guide projections · " +
      count * 2 +
      " recommended views · " +
      controls +
      " other-family controls",
  );
  t.diagnostic(
    "Additional ±8° views · " +
      counts +
      "/" +
      extraViews +
      " counted · " +
      measures +
      "/" +
      extraViews +
      " measured · incomplete " +
      [...incomplete].join(", "),
  );
});
