// Offline, repeatable data preparation. The app doesn't need GitHub, this
// script, a player dependency, textures, or any network service at runtime.
import { writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const base =
  "https://raw.githubusercontent.com/cihataykas/talktofit-3d-exercises/bb23e63eb1ffb52d192842584e12abadb783ffe4";
const target = new URL("../../public/study3d/", import.meta.url);
const save = (name, value) => writeFile(new URL(name, target), value);
async function get(path) {
  const res = await fetch(base + "/" + path);
  if (!res.ok) throw new Error(path + " " + res.status);
  return Buffer.from(await res.arrayBuffer());
}
const moves = [
  ["bodyweight-squat", "knees", "knees"],
  ["push-up", "sag", "hips"],
  ["jumping-jack", "half", "shoulders"],
  ["high-knees-running", "slouch", "torso"],
  ["bodyweight-alternating-reverse-lunges", "lean", "torso"],
  ["dumbbell-lateral-raise", "bent", "elbows"],
  ["dumbbell-curl", "drift", "elbows"],
  ["landmine-t-bar-rows", "swing", "back"],
  ["lat-pulldown", "swing", "back"],
];
// One common triangulated body, plus the few skin weights that vary with hand pose.
function unpack(header, bytes, start = 0) {
  return (key, Type = Float32Array) => {
    const [offset, size] = header.layout[key];
    return new Type(
      bytes.buffer,
      bytes.byteOffset + start + offset,
      size / Type.BYTES_PER_ELEMENT,
    );
  };
}
function pack(fields) {
  const arrays = [],
    layout = {};
  let n = 0;
  for (const [key, a] of Object.entries(fields)) {
    const buf = Buffer.from(a.buffer, a.byteOffset, a.byteLength);
    layout[key] = [n, a.length];
    arrays.push(buf, Buffer.alloc((4 - (buf.length % 4)) % 4));
    n += Math.ceil(buf.length / 4) * 4;
  }
  const head = Buffer.from(JSON.stringify(layout));
  const prefix = Buffer.alloc(4 + Math.ceil(head.length / 4) * 4, 32);
  prefix.writeUInt32LE(prefix.length);
  head.copy(prefix, 4);
  return Buffer.concat([prefix, ...arrays]);
}
const clips = await Promise.all(
  moves.map(async ([name]) => {
    const data = await get("data/clips/" + name + "-male.bin");
    assert.equal(data.toString("ascii", 0, 4), "TTF1");
    const start = data.readUInt32LE(4);
    const meta = JSON.parse(data.toString("utf8", 8, start));
    return { read: unpack(meta, data, start), meta };
  }),
);
const body = {};
for (const key of [0, 1, 6]) {
  const { rig, rigHash } = clips[key].meta;
  const path = "data/rigs/" + rig;
  const data = await get(path + ".bin");
  assert.equal(createHash("sha256").update(data).digest("hex"), rigHash);
  const read = unpack(JSON.parse(await get(path + ".json")), data);
  const weld = read("weld", Uint16Array);
  const triangles = read("indices", Uint16Array).map((i) => weld[i]);
  const spans = read("spans", Uint8Array),
    bones = read("bones", Uint8Array),
    bind = read("bind");
  if (!key) Object.assign(body, { triangles, spans, bones, bind });
  else {
    for (const [k, v] of Object.entries({ triangles, spans, bones }))
      assert.deepEqual(body[k], v);
    const patch = [];
    // All differing entries belong to 4-float bind records.
    for (let j = 0; j < bind.length; j += 4)
      if (bind.subarray(j, j + 4).some((v, k) => v !== body.bind[j + k]))
        patch.push(j, ...bind.subarray(j, j + 4));
    body[key === 1 ? "flat" : "grip"] = new Float32Array(patch);
  }
}
await save("body.bin", pack(body));
// Forma uses a grounded march. Build a new alternating cycle on a neutral
// standing pose, never use the running path or its airborne intervals.
function march(mistake) {
  const standing = clips[2].read("good").slice(0, 228);
  const result = new Float32Array(65 * 228);
  for (let frame = 0; frame <= 64; frame++) {
    const pose = new Float32Array(standing);
    const phase = (frame * Math.PI) / 32;
    function pitch(indices, angle, pivot, y, z) {
      const row = 12 * pivot;
      const a = pose[row + 5] * y + pose[row + 6] * z + pose[row + 7];
      const b = pose[row + 9] * y + pose[row + 10] * z + pose[row + 11];
      const c = Math.cos(angle),
        s = Math.sin(angle);
      for (const j of indices)
        for (let i = 0; i < 4; i++) {
          const offset = j * 12 + 4 + i;
          const dy = pose[offset] - (i === 3 ? a : 0),
            dz = pose[offset + 4] - (i === 3 ? b : 0);
          pose[offset] = c * dy - s * dz + (i === 3 ? a : 0);
          pose[offset + 4] = s * dy + c * dz + (i === 3 ? b : 0);
        }
    }
    for (const side of [0, 8]) {
      const step = Math.sin(phase) * (side ? -1 : 1);
      const lift = Math.max(0, step) ** 2;
      pitch(
        [3 + side, 4 + side, 5 + side],
        -1.45 * lift,
        3 + side,
        0.955,
        -0.015,
      );
      pitch([4 + side, 5 + side], 1.52 * lift, 4 + side, 0.53, -0.045);
      pitch(
        [6 + side, 7 + side, 8 + side, 9 + side, 10 + side],
        0.49 * step,
        6 + side,
        1.42324,
        -0.05278,
      );
      pitch(
        [7 + side, 8 + side, 9 + side, 10 + side],
        -1,
        7 + side,
        1.16662,
        -0.05824,
      );
    }
    if (mistake)
      pitch(
        [1, 2, 6, 7, 8, 9, 10, 14, 15, 16, 17, 18],
        0.52 * Math.sin(phase) ** 2,
        1,
        1.1,
        -0.02,
      );
    result.set(pose, frame * 228);
  }
  return result;
}
for (const [id, [name, mistake, site]] of moves.entries()) {
  const { read, meta } = clips[id];
  const groups = read("faces", Uint16Array);
  const zone = new Uint8Array(body.spans.length);
  // Mark primary and secondary surface patches. No activation percentages.
  for (const [group, intensity] of [
    [1, 135],
    [0, 255],
  ]) {
    const from = group === 0 ? 0 : meta.counts[1] / 3;
    for (const i of groups.subarray(from, from + meta.counts[1 + group] / 3))
      for (let j = 0; j < 3; j++) zone[body.triangles[3 * i + j]] = intensity;
  }
  const issue = new Uint8Array(zone.length);
  // The march uses the same body as lunges. Use the whole torso patch.
  const region = id === 3 ? clips[4].read : read;
  for (const side of ["L", "R"])
    for (const i of region(site + side, Uint16Array)) {
      assert(i < zone.length);
      issue[i] = 255;
    }
  // Keep the torso cue visible from the front as well as the rear.
  if (site === "torso") {
    const chest = clips[1]
      .read("faces", Uint16Array)
      .subarray(0, clips[1].meta.counts[1] / 3);
    for (const i of chest)
      for (let j = 0; j < 3; j++) issue[body.triangles[3 * i + j]] = 255;
  }
  const good = id === 3 ? march(false) : read("good"),
    fault = id === 3 ? march(true) : read(mistake);
  const fields = { good, fault, zone, issue };
  if (id === 7)
    Object.assign(fields, {
      bar: read("goodParts"),
      faultBar: read(mistake + "Parts"),
    });
  assert.equal(good.length % 228, 0);
  assert.equal(fault.length % 228, 0);
  assert(read("depth").every((x, i, a) => Math.abs(x - i / a.length) < 0.0001));
  await save((id === 3 ? "high-knees" : name) + ".bin", pack(fields));
}
await save(
  "LICENSE.txt",
  "Study illustrations adapted from TalktoFit 3D Exercises.\n" +
    base
      .replace("raw.githubusercontent.com", "github.com")
      .replace("/talktofit-3d-exercises/", "/talktofit-3d-exercises/tree/") +
    "\nSelected motion paths, muscle and region patches and body data.\nForma uses a custom grounded march, schematic equipment and a local player.\n\n" +
    (await get("LICENSE")),
);
