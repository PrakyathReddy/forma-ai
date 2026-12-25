import { createHash } from "node:crypto";
import {
  mkdir,
  readFile,
  writeFile,
  copyFile,
  readdir,
} from "node:fs/promises";
const target = "public/pose.task";
const expected =
  "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a";
const hash = (b) => createHash("sha256").update(b).digest("hex");
await mkdir("public/wasm", { recursive: true });
const base = "node_modules/@mediapipe/tasks-vision/wasm";
for (const name of await readdir(base))
  if (name.startsWith("vision_"))
    await copyFile(base + "/" + name, "public/wasm/" + name);
if (
  (await readFile(target)
    .then(hash)
    .catch(() => "")) !== expected
) {
  const res = await fetch(
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
  );
  if (!res.ok) throw Error("Pose model download failed");
  const data = Buffer.from(await res.arrayBuffer());
  if (hash(data) !== expected) throw Error("Unexpected pose model");
  await writeFile(target, data);
}
