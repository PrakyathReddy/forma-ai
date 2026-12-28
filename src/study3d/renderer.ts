import type { Model } from "./geometry";

const vertex = `
 attribute vec3 point, normal;
 attribute float region;
 uniform vec4 turn;
 uniform vec4 fit;
 uniform vec3 origin;
 uniform mat3 axes;
 uniform mediump int pass;
 varying vec3 N;
 varying float target;
 varying vec2 floorXZ;
 vec3 camera(vec3 p) {
   float z = dot(p.xz, turn.yx);
   return vec3(p.x * turn.x - p.z * turn.y, p.y * turn.z - z * turn.w, z * turn.z + p.y * turn.w);
 }
 void main(){
   vec3 p=point;
   if(pass==1) p=origin+axes*p;
   if(pass==2) p.y=.002;
   floorXZ=p.xz;
   N=camera(normalize(pass==1?axes*normal:normal));
   target=region;
   vec3 eye=camera(p-vec3(0.,fit.z,fit.w));
   gl_Position=vec4(eye.xy*fit.xy,-eye.z*.2,1.);
 }`;
const fragment = `
 precision highp float;
 varying vec3 N;
 varying float target;
 varying vec2 floorXZ;
 uniform bool mistake;
 uniform mediump int pass;
 uniform float metal;
 void main(){
   if(pass==3){
     float r=length(floorXZ);
     vec2 grid=abs(fract(floorXZ*5.+.5)-.5);
     float hair=1.-smoothstep(.006,.05,min(grid.x,grid.y));
     float ring=1.-smoothstep(.0,.019,abs(r-.90));
     float alpha=(.018 + .10*hair + .37*ring)*(1.-smoothstep(.75,1.50,r));
     gl_FragColor=vec4(.65,.77,.63,alpha);
     return;
   }
   if(pass==2){
     gl_FragColor=vec4(.055,.069,.058,1.);
     return;
   }
   vec3 n=normalize(N);
   float key=max(0.,dot(n,vec3(-.48,.71,.51)));
   float fill=max(0.,dot(n,vec3(.68,.45,-.58)));
   float rim=pow(1.-abs(clamp(n.z,-1.,1.)),3.);
   float shine=pow(max(0.,dot(n,vec3(-.33,.45,.83))),13.);
   vec3 base=vec3(.80,.84,.81);
   if(pass==1){
     base=vec3(.79,.86,.82)*metal;
   } else if(mistake){
     base=mix(base,vec3(1.35,.51,.21),target);
   } else {
     vec3 spot=mix(vec3(.27,.76,.61),vec3(.84,1.10,.26),smoothstep(.55,.95,target));
     base=mix(base,spot,smoothstep(.05,.45,target));
   }
   vec3 color=base*(.34+.68*key+.31*fill)+.12*shine+vec3(.28,.33,.30)*rim;
   gl_FragColor=vec4(color,1.);
 }`;

function cylinder() {
  const points: number[] = [],
    normals: number[] = [];
  for (let i = 0; i < 32; i++) {
    const a = (Math.PI * i) / 16,
      b = (Math.PI * (i + 1)) / 16;
    const u = Math.cos(a),
      v = Math.sin(a),
      x = Math.cos(b),
      y = Math.sin(b);
    points.push(u, v, 0, x, y, 0, u, v, 1, u, v, 1, x, y, 1, x, y, 0);
    normals.push(u, v, 0, x, y, 0, u, v, 0, u, v, 0, x, y, 0, x, y, 0);
    for (const z of [0, 1]) {
      points.push(0, 0, z, u, v, z, x, y, z);
      for (let k = 0; k < 3; k++) normals.push(0, 0, 2 * z - 1);
    }
  }
  return {
    points: new Float32Array(points),
    normals: new Float32Array(normals),
  };
}

type Point = [number, number, number];
type Tube = (a: Point, b: Point, radius: number, tone?: number) => void;
function equipment(id: number, model: Model, tube: Tube) {
  const joint = model.model;
  if (id === 7) {
    const { bar } = model;
    for (const [i, width] of [0.028, 0.05, 0.4, 0.03, 0.03, 0.024].entries()) {
      const k = i * 6;
      tube(
        [bar[k], bar[k + 1], bar[k + 2]],
        [bar[k + 3], bar[k + 4], bar[k + 5]],
        width / 2,
        i === 2 ? 0.47 : 1,
      );
    }
    tube([0, 0, -0.87], [0, 0.06, -0.87], 0.11, 0.55);
  }
  if (id === 8) {
    const y = joint[127],
      z = joint[131];
    // Simplified seat, pulldown bar and cable, all following the hand paths.
    tube([0, 0.008, -0.46], [0, 0.06, -0.46], 0.23, 0.36);
    tube([0, 0.06, -0.46], [0, 0.42, -0.46], 0.042);
    tube([0, 0.42, -0.46], [0, 0.49, -0.46], 0.2, 0.5);
    tube([0, 0.03, 0.37], [0, 2.11, 0.37], 0.036, 0.59);
    tube([0, 2.08, 0.37], [0, 2.08, -0.36], 0.034, 0.59);
    tube([0, 2.07, -0.36], [0, y + 0.13, z], 0.008);
    tube([-0.24, y + 0.04, z], [0.24, y + 0.04, z], 0.016);
    tube([0, y + 0.04, z], [0, y + 0.13, z], 0.014);
    for (const s of [-1, 1])
      tube([s * 0.24, y + 0.04, z], [s * 0.46, y - 0.046, z], 0.018);
  }
}

export function renderer(canvas: HTMLCanvasElement, id: number, body: Model) {
  const ctx = canvas.getContext("webgl", {
    antialias: true,
    premultipliedAlpha: false,
  });
  if (!ctx) throw new Error("WebGL unavailable");
  const gl = ctx;
  const program = gl.createProgram()!;
  const buffers: WebGLBuffer[] = [];
  const dispose = () => {
    for (const b of buffers) gl.deleteBuffer(b);
    gl.deleteProgram(program);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(program);
    dispose();
    throw new Error(message || "Unavailable shader");
  }
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);

  const attr = (name: string) => gl.getAttribLocation(program, name);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const position = attr("point"),
    normal = attr("normal"),
    region = attr("region");
  const pass = uniform("pass"),
    turn = uniform("turn"),
    fit = uniform("fit"),
    axes = uniform("axes"),
    origin = uniform("origin"),
    metal = uniform("metal"),
    mistake = uniform("mistake");
  function buffer(
    data: Float32Array | Uint16Array | Uint8Array,
    index = false,
  ) {
    const b = gl.createBuffer()!;
    const type = index ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER;
    buffers.push(b);
    gl.bindBuffer(type, b);
    gl.bufferData(type, data, gl.STATIC_DRAW);
    return b;
  }
  function bind(loc: number, b: WebGLBuffer, data?: Float32Array) {
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    if (data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(loc);
    const patch = loc === region;
    gl.vertexAttribPointer(
      loc,
      patch ? 1 : 3,
      patch ? gl.UNSIGNED_BYTE : gl.FLOAT,
      patch,
      0,
      0,
    );
  }
  const floor = buffer(
    new Float32Array([-2, 0, -2, -2, 0, 2, 2, 0, -2, 2, 0, 2]),
  );
  const points = buffer(body.positions),
    normals = buffer(body.normals);
  const [target, warning] = body.patches;
  const areas = [
    target,
    warning,
    target.map((v) => (v === 255 ? v : 0)),
    target.map((v) => (v === 135 ? v : 0)),
  ].map((data) => buffer(data));
  buffer(body.triangles, true);
  const unit = cylinder();
  const toolPoints = buffer(unit.points),
    toolNormals = buffer(unit.normals);
  const tube: Tube = ([a, b, c], [d, e, f], radius, tone = 1) => {
    const x = d - a,
      y = e - b,
      z = f - c;
    const h = Math.hypot(x, y, z),
      u = Math.hypot(x, z);
    if (h < 0.0001) return;
    const p = u ? z / u : 1,
      q = u ? -x / u : 0;
    gl.uniform3f(origin, a, b, c);
    gl.uniformMatrix3fv(axes, false, [
      radius * p,
      0,
      radius * q,
      (radius * y * q) / h,
      (radius * (z * p - x * q)) / h,
      (-radius * y * p) / h,
      x,
      y,
      z,
    ]);
    gl.uniform1f(metal, tone);
    gl.drawArrays(gl.TRIANGLES, 0, unit.points.length / 3);
  };
  const height = [1.82, 0.77, 2.16, 1.82, 1.82, 1.82, 1.82, 1.58, 2.17][id];
  const span = [1.4, 2.16, 2.1, 1.3, 1.45, 1.9, 1.12, 2.13, 1.6][id];
  const tilt = id === 1 ? 0.29 : 0.155;
  let previous = -1,
    wasMistake = false;
  function draw(t: number, angle: number, fault: boolean, focus: number) {
    const density = Math.min(devicePixelRatio || 1, 2);
    const width = Math.round(canvas.clientWidth * density),
      h = Math.round(canvas.clientHeight * density);
    if (!width || !h) return;
    if (canvas.width !== width || canvas.height !== h) {
      canvas.width = width;
      canvas.height = h;
    }
    gl.viewport(0, 0, width, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const update = previous !== t || wasMistake !== fault;
    if (update) body.pose(t, fault);
    previous = t;
    wasMistake = fault;
    const a = (angle * Math.PI) / 180;
    const scale = Math.min(1.66 / height, (2 * width) / h / span);
    gl.uniform4f(
      turn,
      Math.cos(a),
      Math.sin(a),
      Math.cos(tilt),
      Math.sin(tilt),
    );
    gl.uniform4f(
      fit,
      (scale * h) / width,
      scale,
      height / 2,
      id === 8 ? -0.23 : 0,
    );
    gl.uniform1i(mistake, +fault);
    gl.uniform1i(pass, 3);
    bind(position, floor);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    bind(position, points, update ? body.positions : undefined);
    bind(normal, normals, update ? body.normals : undefined);
    bind(region, areas[fault ? 1 : focus === 0 ? 0 : focus + 1]);
    for (const part of [2, 0]) {
      gl.uniform1i(pass, part);
      gl.drawElements(
        gl.TRIANGLES,
        body.triangles.length,
        gl.UNSIGNED_SHORT,
        0,
      );
    }
    if (id === 7 || id === 8) {
      gl.uniform1i(pass, 1);
      gl.disableVertexAttribArray(region);
      bind(position, toolPoints);
      bind(normal, toolNormals);
      equipment(id, body, tube);
    }
  }
  return { draw, dispose };
}
