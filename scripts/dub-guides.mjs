// Run deliberately as a local build step. Only our fixed scripts go to
// Sarvam. No uploaded or recorded user content, cloning or runtime jobs.
import { SarvamAIClient } from "sarvamai";
import { mkdir, mkdtemp, readFile, writeFile, rename } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import { execFileSync } from "node:child_process";

const scripts = {
  squat:
    "Face sideways. Keep your feet planted as you lower. Bring your hips and chest up together.",
  pushup:
    "Use a side view. Watch the line from shoulders to ankles. Move your hips and shoulders together.",
  curl: "Stand sideways. Keep your elbow near your side. Curl your hand toward your shoulder and lower it slowly.",
  hinge:
    "Stand sideways. Keep your knees softly bent. Move your hips back, then return to standing.",
  press:
    "Face the camera. Keep both wrists visible. Press both hands up together, then lower them steadily.",
};
const languages = ["te-IN", "hi-IN"];
const options = { timeoutInSeconds: 20, maxRetries: 0 };
const target = fileURLToPath(new URL("../public/coaching/", import.meta.url));
const key = process.env.SARVAM_API_KEY?.trim();
const requested = process.argv.slice(2);
if (
  !key ||
  !requested.length ||
  requested.some((n) => !Object.hasOwn(scripts, n))
) {
  console.error(
    "Set SARVAM_API_KEY and name the guides to generate:",
    Object.keys(scripts).join(" "),
  );
  process.exit(1);
}
const client = new SarvamAIClient({ apiSubscriptionKey: key });
const temp = await mkdtemp(join(tmpdir(), "forma-guides-"));
function check(ok) {
  if (!ok) throw Error("Guide unavailable");
}
function signed(value) {
  const url = new URL(value);
  check(url.protocol === "https:" && !url.username && !url.password);
  return url;
}
async function build(name) {
  const line = scripts[name];
  const audio = await client.textToSpeech.convert(
    { text: line, language_code: "en-IN", model: "bulbul:v4-flash" },
    options,
  );
  const english = Buffer.from(audio.audios[0], "base64");
  const file = join(temp, name + ".wav");
  await writeFile(file, english);
  const duration = Number(
    execFileSync("ffprobe", [
      "-v",
      "quiet",
      "-show_entries",
      "format=duration",
      "-of",
      "csv=p=0",
      file,
    ]),
  );
  check(duration > 1 && duration <= 14);
  const { data } = await client.dubbing.create(
    {
      src_lang: "en-IN",
      target_langs: languages,
      voice_cloning: false,
      voice_id: "ishita",
      num_speakers: 1,
      register: "modern-colloquial",
      job_name: "Forma guide " + name,
      editor_flow: false,
      export_options: ["audio", "srt"],
    },
    options,
  );
  const put = await fetch(signed(data.upload_url), {
    method: "PUT",
    body: english,
    redirect: "error",
    signal: AbortSignal.timeout(30000),
    headers: { "Content-Type": "audio/wav", "x-ms-blob-type": "BlockBlob" },
  });
  check(put.ok);
  await client.dubbing.start(data.job_id, options);
  console.log(name, "started", Math.ceil(duration), "seconds");
  const ready = new Map();
  const end = Date.now() + 300000;
  while (ready.size < languages.length * 2 && Date.now() < end) {
    await wait(4000);
    const status = (await client.dubbing.getLiveStatus(data.job_id, options))
      .data.status;
    if (status === "failed") throw Error();
    if (status !== "completed" && status !== "partial_failure") continue;
    const items = (
      await client.dubbing.getExportStatus(data.job_id, { limit: 20 }, options)
    ).data.exports;
    for (const item of items) {
      if (
        !languages.includes(item.target_language) ||
        !["audio", "srt"].includes(item.export_type) ||
        item.is_stale ||
        item.status !== "completed"
      )
        continue;
      ready.set(item.target_language + "-" + item.export_type, item);
    }
  }
  check(ready.size === 4);
  const captions = { "en-IN": line };
  for (const lang of languages) {
    for (const type of ["audio", "srt"]) {
      const entry = ready.get(lang + "-" + type);
      const r = await fetch(signed(entry.download_url), {
        redirect: "error",
        signal: AbortSignal.timeout(30000),
      });
      check(r.ok);
      const bytes = Buffer.from(await r.arrayBuffer());
      check(bytes.length > 0 && bytes.length < 4000000);
      if (type === "srt") {
        const caption = bytes
          .toString("utf8")
          .replace(/^\uFEFF/, "")
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter((s) => s && !s.includes("-->") && !/^\d+$/.test(s))
          .join(" ");
        check(
          caption.length > 8 &&
            caption.length < 450 &&
            !/[<>]|https?:/i.test(caption),
        );
        captions[lang] = caption;
      } else {
        await writeFile(join(temp, name + "-" + lang + ".wav"), bytes);
      }
    }
  }
  await mkdir(target, { recursive: true });
  for (const lang of Object.keys(captions)) {
    const base = name + "-" + lang;
    const input = lang === "en-IN" ? file : join(temp, base + ".wav");
    const mp3 = join(temp, base + ".mp3");
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-nostdin",
      "-i",
      input,
      "-vn",
      "-map_metadata",
      "-1",
      "-ac",
      "1",
      "-b:a",
      "72k",
      mp3,
    ]);
    const buffer = await readFile(mp3);
    check(buffer.length > 5000 && buffer.length < 250000);
    await writeFile(join(target, base + ".mp3"), buffer);
  }
  await writeFile(
    join(temp, name + ".json"),
    JSON.stringify(captions, null, 2) + "\n",
  );
  await rename(join(temp, name + ".json"), join(target, name + ".json"));
  console.log(name, "ready", captions);
}
for (const name of new Set(requested)) {
  try {
    await build(name);
  } catch (e) {
    console.error(
      "Dubbing failed",
      name,
      e.constructor.name,
      Number(e.statusCode) || "check upload or export",
      e.body?.error?.code?.slice?.(0, 50),
    );
    process.exitCode = 1;
    break;
  }
}
