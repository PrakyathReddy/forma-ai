import { moves, type Lang } from "./domain.ts";
import { cues } from "./sessionCopy.ts";
import { studies } from "./study3d.ts";

export type Entry = {
  id: string;
  name: string;
  seconds: number;
  muscles: string[];
  equipment: string[];
  error: string;
  region: string;
  camera?: number;
};
export type Catalogue = {
  entries: Entry[];
  motions: Record<string, string>;
  gear: Record<string, string>;
};
export type Scene = {
  hand: number;
  prop?: string;
  grips?: number[];
  stationary?: string;
  pieces?: [string, ...number[]][];
  rigid?: string[];
  parts?: number[][];
  water?: number;
  camera: { center: number[]; from: number[]; height: number; width: number };
};

export function parseCatalogue(bytes: ArrayBuffer): Catalogue {
  const source: Catalogue = JSON.parse(new TextDecoder().decode(bytes));
  // High knees is a grounded march in Forma. The upstream running exercise
  // remains available separately, without claiming a camera implementation.
  const march = studies[3];
  source.entries.push({
    id: march.name,
    name: moves[3].name,
    seconds: march.seconds,
    muscles: ["Hip Flexors", "Quads"],
    equipment: ["Bodyweight"],
    error: march.contrast,
    region: "torso",
  });
  const tracked = new Map(moves.map((move, id) => [move.slug, id]));
  for (const item of source.entries) {
    const id = tracked.get(item.id);
    if (id !== undefined) item.camera = id;
  }
  source.entries.sort(
    (a, b) =>
      (a.camera ?? Infinity) - (b.camera ?? Infinity) ||
      a.name.localeCompare(b.name, "en"),
  );
  return source;
}
const normalized = (text: string) =>
  text.toLowerCase().replace(/[^\p{Letter}\p{Number}]/gu, "");
export function matches(
  entry: Entry,
  query: string,
  muscle: string,
  gear: string,
  camera: boolean,
) {
  if (
    (camera && entry.camera === undefined) ||
    (muscle && !entry.muscles.includes(muscle)) ||
    (gear && !entry.equipment.includes(gear))
  )
    return false;
  if (!query.trim()) return true;
  const fields = [
    entry.name,
    entry.id,
    entry.camera === undefined ? "" : moves[entry.camera].name,
    ...entry.muscles,
    ...entry.equipment,
  ]
    .map(normalized)
    .join(" ");
  const words = query.trim().split(/\s+/).map(normalized).filter(Boolean);
  return (
    words.length > 0 &&
    words.every(
      (word) =>
        fields.includes(word) ||
        (word.length > 4 &&
          word.endsWith("s") &&
          fields.includes(word.slice(0, -1))),
    )
  );
}

// Study-only translations are requested on demand. The source text doubles
// as a readable fallback when a translation cannot be retrieved.
export function audioGuide(entry: Entry, lang: Lang) {
  return entry.camera === undefined
    ? entry.name +
        ". Compare the reference with this common mistake. " +
        entry.error +
        "."
    : cues[lang][entry.camera];
}

export async function libraryFile(name: string, signal: AbortSignal) {
  if (!/^(catalog|overhead|[a-f0-9]{20})$/.test(name))
    throw Error("Invalid illustration");
  const res = await fetch("/library/" + name + ".bin", { signal });
  if (!res.ok || !res.body) throw Error("Illustration unavailable");
  return new Response(
    res.body.pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
}

export function directory(data: ArrayBuffer) {
  const start = new DataView(data).getUint32(0, true);
  const head = JSON.parse(
    new TextDecoder().decode(new Uint8Array(data, 4, start - 4)),
  );
  function span(key: string) {
    const [offset, n] = head[key];
    return [start + offset, n];
  }
  const bytes = (key: string) => {
    const [i, n] = span(key);
    return new Uint8Array(data, i, n);
  };
  const indices = (key: string) => {
    const [i, n] = span(key);
    return new Uint16Array(data, i, n);
  };
  const floats = (key: string) => {
    const [i, n] = span(key);
    return Float32Array.from(new Int16Array(data, i, n), (v) => v / 8192);
  };
  const extract = (key: string) => {
    const [i, n] = span(key);
    return directory(data.slice(i, i + n));
  };
  return { head, span, bytes, indices, floats, extract };
}
export type Directory = ReturnType<typeof directory>;

// Reconstitute a Forma study clip from quantized paths at load time. This
// lets the catalogue use exactly the same pose, skin and normals as Studio.
export function skinClip(file: Directory) {
  const good = file.floats("good"),
    fault = file.floats("fault");
  const zone = file.bytes("zone"),
    issue = file.bytes("issue");
  const goodLength = good.byteLength,
    total = goodLength + fault.byteLength;
  const header = new TextEncoder().encode(
    JSON.stringify({
      good: [0, good.length],
      fault: [goodLength, fault.length],
      zone: [total, zone.length],
      issue: [total + zone.length, issue.length],
    }),
  );
  const start = (header.length + 7) & ~3;
  const out = new ArrayBuffer(start + total + zone.length + issue.length);
  new DataView(out).setUint32(0, start, true);
  new Uint8Array(out, 4, start - 4).fill(32).set(header);
  new Float32Array(out, start, good.length).set(good);
  new Float32Array(out, start + goodLength, fault.length).set(fault);
  new Uint8Array(out, start + total).set(zone);
  new Uint8Array(out, start + total + zone.length).set(issue);
  return out;
}

export function modelNames(scene: Scene) {
  return [
    ...new Set(
      [
        scene.prop,
        scene.stationary,
        ...(scene.pieces ?? []).map((p) => p[0]),
        ...(scene.rigid ?? []),
      ].filter((s): s is string => !!s),
    ),
  ];
}
