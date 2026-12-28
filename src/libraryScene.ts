import {
  directory,
  libraryFile,
  modelNames,
  skinClip,
  type Catalogue,
  type Directory,
  type Scene,
} from "./libraryData.ts";
import { figure, type Model } from "./study3d/geometry.ts";

const vertex = `
  attribute vec3 point, normal;
  attribute float region;
  uniform vec3 center, anchor;
  uniform mat3 transform, camera;
  uniform vec2 fit;
  uniform float fault, focus, pass;
  varying vec2 floorXZ;
  varying vec3 N, paint;
  void main(){
    vec3 pos = anchor + transform * point;
    if (pass == 2.) {
      pos.xz += vec2(.18, -.16) * pos.y;
      pos.y = .001;
    }
    floorXZ = pos.xz;
    vec3 eye = camera * (pos - center);
    gl_Position = vec4(eye.xy * fit, -eye.z * 0.13, 1.);
    N = camera * normalize(transform * normal);
    vec3 skin = vec3(.80,.84,.81);
    vec3 muscle = region < 1.5 ? vec3(.86,1.08,.32) : vec3(.22,.79,.66);
    if(focus > .5) muscle = abs(focus-region)<.4 ? vec3(.86,1.08,.32) : skin;
    paint = region < .5 ? skin : fault > .5 ? vec3(1.29,.49,.21) : muscle;
  }`;
const fragment = `
  precision highp float;
  varying vec3 N, paint;
  uniform vec3 material;
  uniform float body, pass;
  varying vec2 floorXZ;
  void main(){
    if (pass == 1. || pass == 3.) {
      float d = length(floorXZ);
      vec2 cell = abs(fract(floorXZ * 4. + .5) - .5);
      float grid = 1. - smoothstep(.003,.036,min(cell.x,cell.y));
      float ring = 1. - smoothstep(.001,.015,abs(d-.88));
      float fade = 1. - smoothstep(.84,1.62,d);
      gl_FragColor = pass == 1.
        ? vec4(.68,.82,.69, (.03 + grid*.14 + ring*.44)*fade)
        : vec4(.20,.68,.86, (.22 + grid*.2)*fade);
      return;
    }
    if (pass == 2.) { gl_FragColor = vec4(.018,.023,.021,.74); return; }
    vec3 n = normalize(N);
    float light = .37 + .64 * max(0.,dot(n,vec3(-.48,.71,.51)))
                  + .24 * max(0.,dot(n,vec3(.68,.45,-.58)));
    float rim=pow(1.-abs(clamp(n.z,-1.,1.)),3.);
    gl_FragColor=vec4(mix(material,paint,body)*light+vec3(.19,.24,.22)*rim,1.);
  }`;

// Unit parts are stretched between pairs of endpoints supplied by the
// animation. Rounded bands, platforms and balls follow their own paths.
function primitive(shape: number) {
  const vertices: number[] = [],
    normals: number[] = [],
    faces: number[] = [];
  const steps = shape === 1 ? 4 : 20,
    rings = shape === 2 ? 12 : 1;
  function point(i: number, j: number, cap = 0) {
    const angle = (2 * Math.PI * i) / steps + (shape === 1 ? Math.PI / 4 : 0);
    const phi = (j / rings - 0.5) * Math.PI;
    const x = Math.cos(angle),
      z = Math.sin(angle);
    const r = shape === 2 ? Math.cos(phi) : shape === 1 ? Math.SQRT2 : 1;
    const y = shape === 2 ? Math.sin(phi) : 2 * j - 1;
    vertices.push(0.5 * r * x, 0.5 * y, 0.5 * r * z);
    normals.push(
      ...(cap ? [0, cap, 0] : shape === 2 ? [r * x, y, r * z] : [x, 0, z]),
    );
    return vertices.length / 3 - 1;
  }
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < rings; j++) {
      const a = point(i, j),
        b = point(i + 1, j),
        c = point(i + 1, j + 1),
        d = point(i, j + 1);
      if (shape === 1) {
        const u = ((i + 1) * Math.PI) / 2;
        for (let k = a; k <= d; k++)
          normals.splice(3 * k, 3, Math.cos(u), 0, Math.sin(u));
      }
      faces.push(a, b, c, c, d, a);
    }
    if (shape !== 2)
      for (let j = 0; j < 2; j++) {
        const sign = 2 * j - 1;
        vertices.push(0, 0.5 * sign, 0);
        normals.push(0, sign, 0);
        faces.push(
          vertices.length / 3 - 1,
          point(i, j, sign),
          point(i + 1, j, sign),
        );
      }
  }
  return {
    points: new Float32Array(vertices),
    normals: new Float32Array(normals),
    indices: new Uint16Array(faces),
  };
}

const unit = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const zero = [0, 0, 0];
function rotation(x: number, y: number, z: number, w: number) {
  const s = 2 / (x * x + y * y + z * z + w * w || 1);
  return [
    1 - s * (y * y + z * z),
    s * (x * y + w * z),
    s * (x * z - w * y),
    s * (x * y - w * z),
    1 - s * (x * x + z * z),
    s * (y * z + w * x),
    s * (x * z + w * y),
    s * (y * z - w * x),
    1 - s * (x * x + y * y),
  ];
}

function motion(file: Directory, suffix: string, stride: number) {
  if (!stride) return () => new Float32Array(0);
  const paths = [file.floats("good" + suffix), file.floats("fault" + suffix)];
  const result = new Float32Array(stride);
  return (t: number, wrong: boolean) => {
    const path = paths[+wrong];
    const sample = t * (path.length / stride - 1);
    const k = Math.floor(sample) * stride;
    const next = Math.min(k + stride, path.length - stride);
    for (let i = 0; i < stride; i++)
      result[i] = path[k + i] + (path[next + i] - path[k + i]) * (sample % 1);
    return result;
  };
}

function setup(
  canvas: HTMLCanvasElement,
  scene: Scene,
  clip: Directory,
  body: Model,
  meshes: Map<string, Directory>,
) {
  const ctx = canvas.getContext("webgl", {
    antialias: true,
    premultipliedAlpha: false,
  });
  if (!ctx) throw Error("3D unavailable");
  const gl = ctx;
  const shader = gl.createProgram()!;
  const resources: WebGLBuffer[] = [];
  function dispose() {
    for (const b of resources) gl.deleteBuffer(b);
    gl.deleteProgram(shader);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(shader, s);
    gl.deleteShader(s);
  }
  gl.linkProgram(shader);
  if (!gl.getProgramParameter(shader, gl.LINK_STATUS)) {
    dispose();
    throw Error("WebGL program failed");
  }
  gl.useProgram(shader);
  gl.enable(gl.DEPTH_TEST);
  const u = (name: string) => gl.getUniformLocation(shader, name);
  const p = gl.getAttribLocation(shader, "point"),
    n = gl.getAttribLocation(shader, "normal"),
    zone = gl.getAttribLocation(shader, "region");
  const center = u("center"),
    pass = u("pass"),
    camera = u("camera"),
    fit = u("fit"),
    transform = u("transform"),
    anchor = u("anchor"),
    skin = u("body"),
    color = u("material"),
    fault = u("fault"),
    focus = u("focus");
  function buffer(
    data: Float32Array | Uint8Array | Uint16Array,
    index = false,
  ) {
    const b = gl.createBuffer()!,
      type = index ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER;
    resources.push(b);
    gl.bindBuffer(type, b);
    gl.bufferData(type, data, gl.STATIC_DRAW);
    return b;
  }
  function attribute(key: number, b: WebGLBuffer, update?: Float32Array) {
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    if (update) gl.bufferData(gl.ARRAY_BUFFER, update, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(key);
    gl.vertexAttribPointer(
      key,
      key === zone ? 1 : 3,
      key === zone ? gl.UNSIGNED_BYTE : gl.FLOAT,
      false,
      0,
      0,
    );
  }
  function mesh(
    points: Float32Array,
    normals: Float32Array,
    indices: Uint16Array,
    counts = [indices.length],
    colors = [0x929b94],
  ) {
    const x = buffer(points),
      y = buffer(normals),
      z = buffer(indices, true);
    return (
      position: number[],
      axes: number[],
      tint?: number,
      animate = false,
    ) => {
      attribute(p, x, animate ? points : undefined);
      attribute(n, y, animate ? normals : undefined);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, z);
      gl.uniformMatrix3fv(transform, false, axes);
      gl.uniform3fv(anchor, position);
      let at = 0;
      for (let i = 0; i < counts.length; i++) {
        const c = tint ?? colors[i];
        gl.uniform3f(
          color,
          Math.max(0.22, ((c >> 16) & 255) / 255),
          Math.max(0.24, ((c >> 8) & 255) / 255),
          Math.max(0.24, (c & 255) / 255),
        );
        gl.drawElements(gl.TRIANGLES, counts[i], gl.UNSIGNED_SHORT, at);
        at += counts[i] * 2;
      }
    };
  }
  const avatar = mesh(body.positions, body.normals, body.triangles);
  const surface = mesh(
    new Float32Array([-2, 0, -2, 2, 0, -2, 2, 0, 2, -2, 0, 2]),
    new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
    new Uint16Array([0, 1, 2, 0, 2, 3]),
  );
  const patches = body.patches.map((v) => buffer(v));
  const objects = new Map<string, ReturnType<typeof mesh>>();
  for (const [key, d] of meshes) {
    const bytes = d.bytes("normals");
    const normals = Float32Array.from(
      new Int8Array(bytes.buffer, bytes.byteOffset, bytes.length),
      (v) => v / 127,
    );
    objects.set(
      key,
      mesh(
        d.floats("positions"),
        normals,
        d.indices("indices"),
        d.head.counts,
        d.head.colors,
      ),
    );
  }
  const units = [0, 1, 2].map((shape) => {
    const { points, normals, indices } = primitive(shape);
    return mesh(points, normals, indices);
  });
  const {
    prop,
    grips,
    stationary,
    pieces = [],
    parts = [],
    rigid = [],
  } = scene;
  const bar = motion(clip, "Bar", prop && !grips ? 3 : 0);
  const ends = motion(
    clip,
    "Parts",
    parts.filter((v) => v.length === 4).length * 6,
  );
  const turns = motion(clip, "Rigid", rigid.length * 7);
  const { from, center: origin, height, width } = scene.camera;
  const base = Math.atan2(from[0], from[2]),
    pitch = Math.atan2(from[1], Math.hypot(from[0], from[2]));
  gl.uniform3fv(center, origin);
  let previous = -1,
    wasWrong = false;
  function draw(t: number, degrees: number, wrong: boolean, muscle: number) {
    const density = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * density),
      h = Math.round(canvas.clientHeight * density);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const a = base + (degrees * Math.PI) / 180;
    const c = Math.cos(a),
      s = Math.sin(a),
      v = Math.cos(pitch),
      r = Math.sin(pitch);
    gl.uniformMatrix3fv(camera, false, [
      c,
      -s * r,
      s * v,
      0,
      v,
      r,
      -s,
      -c * r,
      c * v,
    ]);
    const scale = 1.92 / Math.max(height, (width * h) / w);
    gl.uniform2f(fit, (scale * h) / w, scale);
    const update = t !== previous || wrong !== wasWrong;
    if (update) body.pose(t, wrong);
    previous = t;
    wasWrong = wrong;
    gl.uniform1f(skin, 1);
    gl.uniform1f(fault, +wrong);
    gl.uniform1f(focus, muscle);
    // Ground the model in world space. Keep the floor out of the depth
    // buffer so extreme low views still reveal the whole range of motion.
    if (scene.water === undefined && pitch > 0) {
      gl.depthMask(false);
      gl.uniform1f(pass, 1);
      surface(zero, unit);
      gl.uniform1f(pass, 2);
      avatar(zero, unit, undefined, update);
      gl.depthMask(true);
    }
    gl.uniform1f(pass, 0);
    attribute(zone, patches[+wrong]);
    avatar(
      zero,
      unit,
      undefined,
      update && (scene.water !== undefined || pitch <= 0),
    );
    gl.disableVertexAttribArray(zone);
    gl.uniform1f(skin, 0);
    if (stationary) objects.get(stationary)!(zero, unit);
    for (const [name, x, y, z, i, j, k, l] of pieces)
      objects.get(name)!([x, y, z], rotation(i, j, k, l));
    const at = turns(t, wrong);
    rigid.forEach((name, i) => {
      const [x, y, z, q1, q2, q3, q4] = at.subarray(7 * i, 7 * i + 7);
      objects.get(name)!([x, y, z], rotation(q1, q2, q3, q4));
    });
    if (prop) {
      const gear = objects.get(prop)!;
      if (!grips) gear([...bar(t, wrong)], unit);
      else
        for (const j of grips) {
          const [a, b, c, x, d, e, f, y, g, h, i, z] = body.model.subarray(
            j * 12,
            j * 12 + 12,
          );
          gear([x, y, z], [a, d, g, b, e, h, c, f, i]);
        }
    }
    const paths = ends(t, wrong);
    let offset = 0;
    for (const [shape, width, depth, tint, ...fixed] of parts) {
      const [x, y, z, a, b, c] = fixed.length
        ? fixed
        : paths.subarray(offset, offset + 6);
      if (!fixed.length) offset += 6;
      const dx = a - x,
        dy = b - y,
        dz = c - z,
        length = Math.hypot(dx, dy, dz);
      if (length < 0.0001) continue;
      const m =
        length + dy < 0.000001
          ? [1, 0, 0, 0, -1, 0, 0, 0, -1]
          : rotation(dz, 0, -dx, length + dy);
      for (let i = 0; i < 3; i++) {
        m[i] *= width;
        m[i + 3] *= length;
        m[i + 6] *= depth;
      }
      units[shape]([(x + a) / 2, (y + b) / 2, (z + c) / 2], m, tint);
    }
    if (scene.water !== undefined) {
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(
        gl.SRC_ALPHA,
        gl.ONE_MINUS_SRC_ALPHA,
        gl.ONE,
        gl.ONE_MINUS_SRC_ALPHA,
      );
      gl.uniform1f(pass, 3);
      surface([0, scene.water, 0], unit);
      gl.disable(gl.BLEND);
    }
  }
  return { draw, dispose };
}

export async function openScene(
  canvas: HTMLCanvasElement,
  book: Catalogue,
  id: string,
  signal: AbortSignal,
) {
  const pack = directory(await libraryFile(book.motions[id], signal));
  const clip = pack.extract(id);
  const scene: Scene = clip.head.scene;
  const bins = new Map<string, Promise<Directory>>();
  const files = new Map<string, Directory>();
  const models = modelNames(scene).map(async (name) => {
    const key = book.gear[name];
    if (!bins.has(key)) bins.set(key, libraryFile(key, signal).then(directory));
    files.set(name, (await bins.get(key)!).extract(name));
  });
  const [body] = await Promise.all([
    scene.hand === -1
      ? libraryFile("overhead", signal)
      : fetch("/study3d/body.bin", { signal }).then((r) => {
          if (!r.ok) throw Error("Missing body");
          return r.arrayBuffer();
        }),
    ...models,
  ]);
  signal.throwIfAborted();
  return setup(
    canvas,
    scene,
    clip,
    figure(scene.hand, body, skinClip(clip)),
    files,
  );
}
