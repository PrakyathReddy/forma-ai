import { figure } from "./study3d/geometry.ts";
import { studies } from "./study3d.ts";
import { patchAreas } from "./muscleStudioData.ts";

// The clips share one rig. Squats and reverse lunges have identical patches,
// and both pulling exercises cover the same back. Reuse the existing files.
export const mapClips = [0, 1, 2, 3, 5, 6, 7];

export function muscleGeometry(body: ArrayBuffer, clips: ArrayBuffer[]) {
  const model = figure(2, body, clips[mapClips.indexOf(2)]);
  // Early in the jack the limbs are apart and the torso is vertical.
  model.pose(0.105, false);
  const region = new Uint8Array(model.positions.length / 3);
  for (const [j, clip] of clips.entries()) {
    const id = mapClips[j];
    const zone =
      id === 2 ? model.patches[0] : figure(id, body, clip).patches[0];
    if (zone.length !== region.length) throw new Error("Invalid body map");
    const [main, other] = patchAreas[id];
    for (let i = 0; i < zone.length; i++) {
      if (zone[i] === 255) region[i] = main + 1;
      else if (zone[i] === 135 && !region[i]) region[i] = other + 1;
    }
  }
  return {
    points: model.positions,
    normals: model.normals,
    triangles: model.triangles,
    region,
  };
}

// Only static anatomy is shared across screen changes. Each view owns its
// own color buffers, selection, personal history and WebGL context.
let cached: ReturnType<typeof muscleGeometry> | undefined;
export async function loadBody(signal: AbortSignal) {
  if (cached) return cached;
  const [body, ...clips] = await Promise.all(
    ["body", ...mapClips.map((id) => studies[id].name)].map(async (name) => {
      const res = await fetch("/study3d/" + name + ".bin", { signal });
      if (!res.ok) throw new Error("3D model unavailable");
      return res.arrayBuffer();
    }),
  );
  signal.throwIfAborted();
  cached = muscleGeometry(body, clips);
  return cached;
}

const vertex = `
attribute vec3 point, normal, tint;
attribute float region;
uniform vec2 view, scale;
varying vec3 N, color;
varying vec2 id;
vec3 rotate(vec3 p) {
  return vec3(dot(p.xz,vec2(view.x,-view.y)),p.y,dot(p.xz,view.yx));
}
void main(){
  vec3 p=rotate(point-vec3(0.,.945,0.));
  gl_Position=vec4(p.xy*scale,-p.z,1.);
  N=rotate(normalize(normal));
  color=tint;
  id=vec2(region,region*region);
}`;
const fragment = `
precision highp float;
varying vec3 N, color;
varying vec2 id;
uniform bool pick;
void main(){
  // A second moment lets a tap reject interpolated IDs along a seam.
  if (pick) {
    float edge=id.y-id.x*id.x;
    gl_FragColor=vec4(edge<.2?id.x/255.:0.,0.,0.,1.);
    return;
  }
  vec3 n=normalize(N);
  float key=max(0.,dot(n,vec3(-.52,.62,.59)));
  float fill=max(0.,dot(n,vec3(.70,.43,-.55)));
  float rim=pow(1.-clamp(abs(n.z),0.,1.),3.);
  float gloss=pow(max(0.,dot(n,vec3(-.48,.33,.81))),18.);
  vec3 lit=color*(.44+.66*key+.33*fill)+.16*gloss+vec3(.40,.49,.53)*rim;
  gl_FragColor=vec4(lit,1.);
}`;

export function muscleRenderer(
  canvas: HTMLCanvasElement,
  model: ReturnType<typeof muscleGeometry>,
) {
  const ctx = canvas.getContext("webgl", {
    antialias: true,
    premultipliedAlpha: false,
  });
  if (!ctx) throw new Error("No WebGL");
  const gl = ctx;
  const program = gl.createProgram()!;
  const buffers: WebGLBuffer[] = [];
  function dispose() {
    for (const b of buffers) gl.deleteBuffer(b);
    gl.deleteProgram(program);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    dispose();
    throw new Error("Cannot display the 3D map");
  }
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  function buffer(
    values: Float32Array | Uint8Array | Uint16Array,
    name?: string,
  ) {
    const type = name ? gl.ARRAY_BUFFER : gl.ELEMENT_ARRAY_BUFFER;
    const b = gl.createBuffer()!;
    buffers.push(b);
    gl.bindBuffer(type, b);
    gl.bufferData(type, values, gl.STATIC_DRAW);
    if (name) {
      const attr = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(attr);
      const single = values instanceof Uint8Array;
      gl.vertexAttribPointer(
        attr,
        single ? 1 : 3,
        single ? gl.UNSIGNED_BYTE : gl.FLOAT,
        false,
        0,
        0,
      );
    }
    return b;
  }
  buffer(model.points, "point");
  buffer(model.normals, "normal");
  buffer(model.region, "region");
  buffer(model.triangles);
  const colors = new Float32Array(model.points.length);
  const color = buffer(colors, "tint");
  const pick = gl.getUniformLocation(program, "pick"),
    view = gl.getUniformLocation(program, "view"),
    scale = gl.getUniformLocation(program, "scale");

  function shade(values: (number | null)[], focus: number[]) {
    const palette = values.map((score, i) => {
      const active = focus.includes(i);
      if (score === null)
        return active ? [0.79, 0.84, 0.91] : [0.34, 0.4, 0.45];
      const f = active ? 1.24 : 1;
      return [
        (0.21 + 0.61 * score) * f,
        (0.72 + 0.26 * score) * f,
        (0.86 - 0.55 * score) * f,
      ];
    });
    for (let i = 0; i < model.region.length; i++) {
      const rgb = palette[model.region[i] - 1];
      colors[i * 3] = rgb?.[0] ?? 0.34;
      colors[i * 3 + 1] = rgb?.[1] ?? 0.4;
      colors[i * 3 + 2] = rgb?.[2] ?? 0.45;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, color);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, colors);
  }
  function paint(select: boolean) {
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1i(pick, +select);
    gl.drawElements(gl.TRIANGLES, model.triangles.length, gl.UNSIGNED_SHORT, 0);
  }
  function draw(angle: number) {
    const density = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * density),
      h = Math.round(canvas.clientHeight * density);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    const factor = Math.min(1, (1.49 * w) / h);
    gl.uniform2f(scale, (factor * h) / w, factor);
    const a = (angle * Math.PI) / 180;
    gl.uniform2f(view, Math.cos(a), Math.sin(a));
    paint(false);
  }
  function select(clientX: number, clientY: number) {
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((clientX - rect.left) * canvas.width) / rect.width);
    const y = Math.floor(
      ((rect.bottom - clientY) * canvas.height) / rect.height,
    );
    if (x < 0 || x >= canvas.width || y < 0 || y >= canvas.height) return -1;
    const pixel = new Uint8Array(4);
    paint(true);
    gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    paint(false);
    return pixel[0] - 1;
  }
  return { draw, shade, select, dispose };
}
