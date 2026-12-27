import { createHash } from "node:crypto";
import {
  mkdir,
  readFile,
  writeFile,
  copyFile,
  readdir,
} from "node:fs/promises";
const models = [
  {
    name: "pose",
    url: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
    sha256: "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a",
  },
  {
    name: "gesture",
    url: "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task",
    sha256: "97952348cf6a6a4915c2ea1496b4b37ebabc50cbbf80571435643c455f2b0482",
  },
];
const hash = (b) => createHash("sha256").update(b).digest("hex");
await mkdir("public/wasm", { recursive: true });
const base = "node_modules/@mediapipe/tasks-vision/wasm";
for (const name of await readdir(base))
  if (name.startsWith("vision_"))
    await copyFile(base + "/" + name, "public/wasm/" + name);
for (const { name, url, sha256 } of models) {
  const target = `public/${name}.task`;
  const cached = await readFile(target)
    .then(hash)
    .catch(() => "");
  if (cached === sha256) continue;
  const res = await fetch(url);
  if (!res.ok) throw Error(`Could not download ${name} model (${res.status})`);
  const data = Buffer.from(await res.arrayBuffer());
  if (hash(data) !== sha256) throw Error(`Unexpected ${name} model checksum`);
  await writeFile(target, data);
}
