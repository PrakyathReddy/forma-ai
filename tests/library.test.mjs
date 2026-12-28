import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { languages, moves } from "../src/domain.ts";
import {
  audioGuide,
  directory,
  matches,
  modelNames,
  parseCatalogue,
  skinClip,
} from "../src/libraryData.ts";
import { scored } from "../src/movementProfiles.ts";
import { studies } from "../src/study3d.ts";
import { figure } from "../src/study3d/geometry.ts";
const assets = new URL("../public/library/", import.meta.url);
function unpack(name) {
  const compressed = readFileSync(new URL(name + ".bin", assets));
  if (name !== "catalog" && name !== "overhead")
    assert.equal(
      createHash("sha256").update(compressed).digest("hex").slice(0, 20),
      name,
    );
  const data = gunzipSync(compressed);
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
}
const book = parseCatalogue(unpack("catalog"));

test("Illustrations carry both MIT notices and a single reachable pack for each asset", () => {
  const notice = readFileSync(new URL("LICENSE.txt", assets), "utf8");
  assert.equal(notice.match(/MIT License/g).length, 2);
  assert.match(notice, /Mustafa Cihat Aykaş/);
  assert.match(notice, /devteamdrew/);
  const wanted = new Set([
    "LICENSE.txt",
    "overhead.bin",
    "catalog.bin",
    ...[...Object.values(book.motions), ...Object.values(book.gear)].map(
      (s) => s + ".bin",
    ),
  ]);
  assert.deepEqual(new Set(readdirSync(assets)), wanted);
  assert.equal(Object.keys(book.motions).length, 680);
  assert.equal(new Set(book.entries.map((e) => e.id)).size, 681);
  for (const entry of book.entries) {
    for (const lang in languages) {
      const speech = audioGuide(entry, lang);
      assert(speech.length > 8 && speech.length <= 650);
    }
  }
});
test("All 53 camera profiles map to a unique guide, including all 50 scored movements", () => {
  const camera = book.entries.filter((e) => e.camera !== undefined);
  assert.equal(camera.length, 53);
  assert.equal(camera.filter((e) => scored(e.camera)).length, 50);
  assert.deepEqual(
    camera.map((e) => e.id),
    moves.map((m) => m.slug),
  );
  assert.equal(new Set(camera.map((e) => e.id)).size, moves.length);
  for (const e of camera.slice(studies.length)) {
    assert.ok(book.motions[e.id], e.id);
    assert.equal(e.name, moves[e.camera].name);
  }
  assert.equal(camera.filter((e) => e.id.includes("swim")).length, 0);
  assert.equal(camera.filter((e) => e.id.includes("isometric")).length, 0);
});
test("Catalogue filters never infer camera eligibility from a similar exercise name", () => {
  const list = (q = "", m = "", g = "", camera = false) =>
    book.entries.filter((e) => matches(e, q, m, g, camera));
  assert.deepEqual(
    list("", "", "", true).map((e) => e.camera),
    moves.map((_, i) => i),
  );
  assert.equal(list("high knees running")[0]?.camera, undefined);
  assert.equal(list("high knees", "", "", true)[0].camera, 3);
  assert.equal(
    list("barbell bench press", "Chest", "Barbell").find(
      (e) => e.id === "barbell-bench-press",
    )?.name,
    "Barbell Bench Press",
  );
  assert.equal(list("barbell bench press", "Chest", "Barbell", true).length, 0);
  assert.equal(list("pushup", "", "Bodyweight", true)[0].camera, 1);
  assert.equal(list("T bar row", "", "", true)[0].camera, 7);
  assert(list("barbell squats").some((e) => e.id === "barbell-squat"));
  assert.equal(list("band pulldown", "", "Cable").length, 0);
  assert.equal(list("impossible exercise").length, 0);
});
test("All 680 3D demos have complete reference and mistake poses, muscle patches and equipment", () => {
  const standard = readFileSync(
    new URL("../public/study3d/body.bin", import.meta.url),
  );
  const body = standard.buffer.slice(
    standard.byteOffset,
    standard.byteOffset + standard.byteLength,
  );
  const overhead = unpack("overhead");
  const pack = (key) => directory(unpack(key));
  const seen = new Set();
  for (const key of new Set(Object.values(book.motions))) {
    const group = pack(key);
    for (const id of Object.keys(group.head)) {
      const entry = book.entries.find((e) => e.id === id);
      assert(
        entry &&
          entry.error &&
          entry.region &&
          entry.equipment.length &&
          entry.seconds > 0,
      );
      const clip = group.extract(id),
        scene = clip.head.scene;
      assert.equal(book.motions[id], key);
      const model = figure(
        scene.hand,
        scene.hand === -1 ? overhead : body,
        skinClip(clip),
      );
      assert(entry.muscles.every((_, i) => model.patches[0].includes(i + 1)));
      assert(model.patches[1].includes(255));
      let good = clip.floats("good"),
        bad = clip.floats("fault");
      assert(
        good.length !== bad.length || good.some((v, i) => v !== bad[i]),
        id,
      );
      for (const wrong of [false, true]) {
        const path = wrong ? "fault" : "good";
        const n = clip.floats(path).length / 228;
        assert(Number.isInteger(n) && n >= 2);
        if (scene.rigid?.length)
          assert.equal(
            clip.floats(path + "Rigid").length,
            n * 7 * scene.rigid.length,
          );
        if (scene.prop && !scene.grips)
          assert.equal(clip.floats(path + "Bar").length, n * 3);
        const parts = scene.parts?.filter((p) => p.length === 4).length;
        if (parts)
          assert.equal(clip.floats(path + "Parts").length, n * 6 * parts);
        model.pose(0.44, wrong);
        assert(model.positions.every(Number.isFinite), id);
      }
      for (const obj of modelNames(scene)) {
        assert(book.gear[obj]);
        seen.add(obj);
      }
    }
  }
  assert.deepEqual(seen, new Set(Object.keys(book.gear)));
  for (const key of new Set(Object.values(book.gear))) {
    const group = pack(key);
    for (const id of Object.keys(group.head)) {
      const mesh = group.extract(id);
      assert.equal(book.gear[id], key);
      const n = mesh.floats("positions").length;
      assert.equal(mesh.bytes("normals").length, n);
      const faces = mesh.indices("indices");
      assert.equal(
        mesh.head.counts.reduce((a, b) => a + b, 0),
        faces.length,
      );
      assert(faces.every((i) => 3 * i < n));
    }
  }
});
