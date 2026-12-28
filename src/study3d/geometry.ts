// Packed files are generated offline by import.mjs. Each contains one
// little-endian directory length, a padded JSON index and typed arrays.
function packed(bytes: ArrayBuffer) {
  const start = new DataView(bytes).getUint32(0, true);
  const layout = JSON.parse(
    new TextDecoder().decode(new Uint8Array(bytes, 4, start - 4)),
  );
  return {
    floats(key: string) {
      return new Float32Array(bytes, start + layout[key][0], layout[key][1]);
    },
    bytes(key: string) {
      return new Uint8Array(bytes, start + layout[key][0], layout[key][1]);
    },
    indices(key: string) {
      return new Uint16Array(bytes, start + layout[key][0], layout[key][1]);
    },
  };
}

function sample(path: Float32Array, t: number, output: Float32Array) {
  const stride = output.length;
  const index = t * (path.length / stride - 1),
    offset = Math.floor(index) * stride;
  const next = Math.min(path.length - stride, offset + stride),
    weight = index % 1;
  for (let i = 0; i < stride; i++)
    output[i] = path[offset + i] * (1 - weight) + path[next + i] * weight;
}

// Smooth the welded surface in posed space, so seams stay invisible as
// the knee angle and the lighting across the joint change.
function smooth(
  triangles: Uint16Array,
  positions: Float32Array,
  normals: Float32Array,
) {
  normals.fill(0);
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i] * 3,
      b = triangles[i + 1] * 3,
      c = triangles[i + 2] * 3;
    const x = positions[b] - positions[a],
      y = positions[b + 1] - positions[a + 1],
      z = positions[b + 2] - positions[a + 2];
    const u = positions[c] - positions[a],
      v = positions[c + 1] - positions[a + 1],
      w = positions[c + 2] - positions[a + 2];
    const dx = y * w - z * v,
      dy = z * u - x * w,
      dz = x * v - y * u;
    for (let j = 0; j < 3; j++) {
      const k = triangles[i + j] * 3;
      normals[k] += dx;
      normals[k + 1] += dy;
      normals[k + 2] += dz;
    }
  }
}

export function figure(
  id: number,
  bodyData: ArrayBuffer,
  studyData: ArrayBuffer,
) {
  const body = packed(bodyData),
    animation = packed(studyData);
  const triangles = body.indices("triangles"),
    spans = body.bytes("spans"),
    bones = body.bytes("bones");
  const bind = body.floats("bind").slice();
  if (id === 1 || id >= 5) {
    const hand = body.floats(id === 1 ? "flat" : "grip");
    for (let i = 0; i < hand.length; i += 5)
      bind.set(hand.subarray(i + 1, i + 5), hand[i]);
  }
  const positions = new Float32Array(spans.length * 3),
    normals = new Float32Array(positions.length);
  const model = new Float32Array(19 * 12),
    bar = new Float32Array(36);
  const poses = [animation.floats("good"), animation.floats("fault")];
  const bars =
    id === 7 ? [animation.floats("bar"), animation.floats("faultBar")] : null;
  const patches = [animation.bytes("zone"), animation.bytes("issue")];
  return {
    positions,
    normals,
    triangles,
    model,
    bar,
    patches,
    pose(time: number, mistake: boolean) {
      sample(poses[+mistake], time, model);
      if (bars) sample(bars[+mistake], time, bar);
      // Each vertex can be affected by several joints. The rig already
      // weights the coordinates and the homogeneous component.
      let index = 0;
      for (let point = 0; point < spans.length; point++) {
        let x = 0,
          y = 0,
          z = 0;
        const end = index + spans[point];
        for (; index < end; index++) {
          const base = index * 4,
            joint = bones[index] * 12;
          const u = bind[base],
            v = bind[base + 1],
            w = bind[base + 2],
            influence = bind[base + 3];
          x +=
            model[joint] * u +
            model[joint + 1] * v +
            model[joint + 2] * w +
            model[joint + 3] * influence;
          y +=
            model[joint + 4] * u +
            model[joint + 5] * v +
            model[joint + 6] * w +
            model[joint + 7] * influence;
          z +=
            model[joint + 8] * u +
            model[joint + 9] * v +
            model[joint + 10] * w +
            model[joint + 11] * influence;
        }
        positions[point * 3] = x;
        positions[point * 3 + 1] = y;
        positions[point * 3 + 2] = z;
      }
      smooth(triangles, positions, normals);
    },
  };
}

export type Model = ReturnType<typeof figure>;
