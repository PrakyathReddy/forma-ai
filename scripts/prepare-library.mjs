// Prepare from a local checkout of the pinned upstream revision. No installer,
// runtime CDN, external media, or credentials are involved.
// node scripts/prepare-library.mjs /path/to/talktofit-3d-exercises
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const revision = "bb23e63eb1ffb52d192842584e12abadb783ffe4";
const source = process.argv[2];
assert(source, "Pass the root of the upstream data checkout.");
const target = new URL("../public/library/", import.meta.url);
mkdirSync(target, { recursive: true });
const read = (name) => readFileSync(join(source, name));
const data = (name) => read("data/" + name);
const json = (name) => JSON.parse(data(name + ".json"));
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const save = (name, value) => writeFileSync(new URL(name, target), value);
const zip = (buf) => gzipSync(buf, { level: 9 });
const upstream =
  "https://github.com/cihataykas/talktofit-3d-exercises/tree/" + revision;
const license = read("LICENSE").toString();
const equipmentLicense = data("equipment/gym3d-LICENSE.txt").toString();
assert(
  license.includes("MIT License") && equipmentLicense.includes("MIT License"),
);
save(
  "LICENSE.txt",
  "Motion paths, labels and rig data adapted from TalktoFit 3D Exercises.\n" +
    upstream +
    "\n\n" +
    license +
    "\nMachine and bench geometry adapted from gym3d.\n" +
    "https://github.com/devteamdrew/gym3d\n\n" +
    equipmentLicense,
);

// Layout matches Forma's existing packed skin format. Small, independently
// compressed groups keep mobile downloads bounded, even for rare motions.
function pack(fields, meta = {}) {
  const arrays = [],
    layout = { ...meta };
  let at = 0;
  for (const [name, arr] of Object.entries(fields)) {
    const raw = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    layout[name] = [at, arr.length];
    const padding = (4 - (raw.length % 4)) % 4;
    arrays.push(raw, Buffer.alloc(padding));
    at += raw.length + padding;
  }
  const header = Buffer.from(JSON.stringify(layout));
  const head = Buffer.alloc(4 + Math.ceil(header.length / 4) * 4, 32);
  head.writeUInt32LE(head.length);
  header.copy(head, 4);
  return Buffer.concat([head, ...arrays]);
}
function chunks(entries) {
  const names = {};
  let group = {},
    bytes = 0;
  function finish() {
    if (!bytes) return;
    const content = zip(pack(group));
    const name = sha(content).slice(0, 20);
    save(name + ".bin", content);
    for (const key of Object.keys(group)) names[key] = name;
    group = {};
    bytes = 0;
  }
  for (const [key, buffer] of entries) {
    if (bytes + buffer.length > 640 * 1024) finish();
    group[key] = buffer;
    bytes += buffer.length;
  }
  finish();
  return names;
}
function unpack(raw, { layout }, base = 0) {
  return function take(name, Type = Float32Array) {
    const [start, length] = layout[name];
    assert(base + start + length <= raw.byteLength);
    return new Type(
      raw.buffer,
      raw.byteOffset + base + start,
      length / Type.BYTES_PER_ELEMENT,
    );
  };
}
function compact(arr) {
  return Int16Array.from(arr, (x) => {
    assert(Number.isFinite(x) && Math.abs(x) < 3.999);
    return Math.round(x * 8192);
  });
}

const rigs = new Map();
function rig(name, hash) {
  if (!rigs.has(name)) {
    const bin = data("rigs/" + name + ".bin");
    assert.equal(hash, sha(bin));
    const values = unpack(bin, json("rigs/" + name));
    const weld = values("weld", Uint16Array);
    const triangles = values("indices", Uint16Array).map((i) => weld[i]);
    const spans = values("spans", Uint8Array);
    const id = {
      "body-palm-male": 0,
      "body-grip-male": 5,
      "body-palm-flat-male": 1,
      "body-overhead-male": -1,
    }[name];
    assert(id !== undefined);
    if (id === -1)
      save(
        "overhead.bin",
        zip(
          pack({
            triangles,
            spans,
            bones: values("bones", Uint8Array),
            bind: values("bind"),
          }),
        ),
      );
    rigs.set(name, { triangles, spans, id });
  }
  return rigs.get(name);
}

function equipment(id, clip) {
  const tags = new Set();
  const desc = [id, clip.prop, ...(clip.pieces ?? []).map((p) => p[0])].join(
    "-",
  );
  for (const [label, pattern] of [
    ["Dumbbell", /dumbbell/],
    ["Kettlebell", /kettlebell|swing-bell/],
    [
      "Barbell",
      /barbell|landmine|trap-bar|trapbar|ez-bar|cambered|(?:^|-)t-bar/,
    ],
    ["Cable", /cable|lat-pulldown|pushdown|^narrow-pulldown/],
    ["Bench", /bench|incline-press|decline-press/],
    ["Band", /band/],
    ["Suspension", /suspension/],
    ["Pull-up bar", /pull-up|chin-up|hang|muscle-up|toes-to-bar/],
    [
      "Machine",
      /smith|machine|leg-press|leg-extension|iso-|lever-|elliptical|leg-curl-machine|treadmill|rower|bike|cycling|pec-deck|hack-squat|pendulum-squat|gym-(?:seated|lying)-leg-curl|climber|ski-erg|arc-trainer|steady-state-ride/,
    ],
    ["Ball", /ball/],
    ["Pool", /swim/],
    [
      "Box or step",
      /box-jump|box-squat|step-up|step-down|deficit-reverse-lunge/,
    ],
    ["Parallel bars", /parallel-bar|dip-bar/],
    ["Wall", /wall-sit|standing-wall|knee-to-wall/],
    ["Plate", /plate-pinch|plate-front|plate-forward/],
    [
      "Bench",
      /(?:^|-)bulgarian-split|incline-push-up|decline-push-up|elevated-push-up|single-leg-hip-thrust|copenhagen-plank/,
    ],
  ])
    if (pattern.test(desc)) tags.add(label);
  // A cable column also appears as decoration on selectorized machines.
  if (tags.has("Machine") && !id.includes("cable")) tags.delete("Cable");
  if (tags.has("Band")) tags.delete("Cable");
  if (
    !tags.size &&
    /^(?:hill-climb-repeats|trail-run|hiking|timed-side-hop-test|2-to-1-landing|pilates-mermaid|knee-flexion-extension-range-of-motion|supine-overhead-shoulder-flexion-test|abdominals-stretch-variation-\w+|quadruped-thoracic-rotation|frog-rock-backs|prone-press-up-spinal-extension|half-kneeling-hip-flexor-rock|leg-swings-front-to-back|seated-hip-rotation-range-test|neck-curl|neck-extension)$/.test(
      id,
    )
  )
    tags.add("Bodyweight");
  if (!tags.size && clip.prop?.startsWith("bar")) tags.add("Barbell");
  if (!tags.size)
    tags.add(
      !clip.prop &&
        !clip.rigid &&
        !clip.pieces &&
        !clip.parts &&
        (!clip.stationary ||
          /^(?:bodyweight-knee-push-ups|glute-bridge|frog-pump|single-leg-glute-bridge|supermans|bodyweight-hip-abduction|fire-hydrants|quadruped-bent-knee-hip-extension|crunches|sit-up|v-up|hollow-body-hold|lying-straight-leg-raise|reverse-crunch|bicycle-crunches|dead-bug|front-plank-on-elbows|rkc-plank|hand-plank|bird-dog|elbow-side-plank|bodyweight-russian-twist|open-book-rotation|cat-camel|lunge-sprint|90-90-hip-switches)$/.test(
            id,
          ))
        ? "Bodyweight"
        : "Other equipment",
    );
  return [...tags];
}

const clips = [],
  gear = new Set(),
  entries = [];
for (const { id, name, frames, fps, muscles, mistakes } of json("catalog")) {
  const raw = data("clips/" + id + "-male.bin");
  assert.equal(raw.toString("ascii", 0, 4), "TTF1");
  const start = raw.readUInt32LE(4);
  const h = JSON.parse(raw.toString("utf8", 8, start));
  const take = unpack(raw, h, start);
  assert(take("depth").every((x, i, d) => Math.abs(x - i / d.length) < 0.0001));
  const { triangles, spans, id: hand } = rig(h.rig, h.rigHash);
  const error = mistakes.find((m) => h.paths[m.id] !== "good");
  assert(error);
  const groups = take("faces", Uint16Array);
  const zone = new Uint8Array(spans.length),
    issue = new Uint8Array(spans.length);
  // First listed muscle is the primary target. Illustrated regions are
  // intentionally categorical, never a quantitative estimate of activation.
  let i = 0;
  const labels = [];
  muscles.forEach((muscle, group) => {
    let marked = false;
    const end = i + h.counts[group + 1] / 3;
    for (; i < end; i++)
      for (let n = 0; n < 3; n++) {
        const p = triangles[groups[i] * 3 + n];
        if (!zone[p]) {
          zone[p] = labels.length + 1;
          marked = true;
        }
      }
    // Do not offer an isolation control when the upstream patch is empty.
    if (marked) labels.push(muscle.name);
  });
  for (const side of ["L", "R"])
    for (const p of take(error.region + side, Uint16Array)) issue[p] = 255;
  assert(zone.some(Boolean) && issue.some(Boolean));
  const { prop, propJoints, stationary, pieces, rigid, parts, camera, water } =
    h;
  const fields = { zone, issue };
  for (const [key, path] of [
    ["good", "good"],
    ["fault", h.paths[error.id]],
  ]) {
    fields[key] = compact(take(path));
    const samples = fields[key].length / 228;
    assert(Number.isInteger(samples) && samples > 1);
    for (const [suffix, count] of [
      ["Bar", prop && !propJoints ? 3 : 0],
      ["Rigid", (rigid?.length ?? 0) * 7],
      ["Parts", (parts?.filter((p) => p.length === 4).length ?? 0) * 6],
    ])
      if (count) {
        const points = take(path + suffix);
        assert.equal(points.length, samples * count);
        fields[key + suffix] = compact(points);
      }
  }
  for (const x of [
    prop,
    stationary,
    ...(rigid ?? []),
    ...(pieces ?? []).map((p) => p[0]),
  ])
    if (x) gear.add(x);
  const grips = propJoints?.map((j) => {
    assert(["gripL", "gripR"].includes(j));
    return j === "gripL" ? 10 : 18;
  });
  clips.push([
    id,
    pack(fields, {
      scene: {
        hand,
        prop,
        grips,
        stationary,
        pieces,
        rigid,
        parts,
        camera,
        water,
      },
    }),
  ]);
  entries.push({
    id,
    name,
    seconds: frames / fps,
    muscles: labels,
    equipment: equipment(id, h),
    error: error.label,
    region: error.region,
  });
}
assert.equal(entries.length, 680);
const meshes = [];
for (const item of gear) {
  const key = "equipment/" + item;
  const head = json(key);
  const take = unpack(data(key + ".bin"), head);
  const positions = compact(take("positions"));
  const normals = Int8Array.from(take("normals"), (v) =>
    Math.round(Math.min(1, Math.max(-1, v)) * 127),
  );
  const indices = take("indices", Uint16Array);
  assert.equal(positions.length, normals.length);
  assert(indices.every((i) => 3 * i < positions.length));
  meshes.push([
    item,
    pack(
      { positions, normals, indices },
      { counts: head.counts, colors: head.colors },
    ),
  ]);
}
save(
  "catalog.bin",
  zip(
    Buffer.from(
      JSON.stringify({ entries, motions: chunks(clips), gear: chunks(meshes) }),
    ),
  ),
);
console.log(
  "Prepared %d exercise illustrations and %d equipment models.",
  entries.length,
  meshes.length,
);
