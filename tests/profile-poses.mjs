// Synthetic side and front projections in a 640 x 480 image. The fixtures
// use fixed-length segments, independent of the tracker's angle gates.
// They exercise the camera path without video, weights or workout data.
import { familyOf } from "../src/movementProfiles.ts";

const rad = Math.PI / 180;
export function poseFor(id, fraction, { side = 0 } = {}) {
  const p = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
  const f = fraction;
  const family = familyOf(id);
  const put = (i, x, y, s = side) => {
    p[i + s] = { x: side ? 640 - x : x, y, visibility: 0.96 };
  };
  // Angles in degrees from the positive screen x axis.
  const link = (origin, index, theta, length, s = side) => {
    const a = p[origin + s];
    put(
      index,
      (side ? 640 - a.x : a.x) + length * Math.cos(rad * theta),
      a.y + length * Math.sin(rad * theta),
      s,
    );
  };
  switch (family) {
    case "squat":
    case "hinge": {
      const squat = family === "squat";
      put(27, 320, 422);
      link(27, 25, -88 + (squat ? 18 : 2) * f, 98);
      link(25, 23, -94 - (squat ? 70 : 14) * f, 100);
      link(23, 11, -86 + (squat ? 25 : 62) * f, 116);
      link(11, 13, 90, 67);
      link(13, 15, 87, 61);
      break;
    }
    case "pushup": {
      const tilt = 5 + 46 * f;
      put(15, 477, 333);
      link(15, 13, -90 - tilt, 69);
      link(13, 11, -90 + tilt, 69);
      link(11, 23, 162 + 11 * f, 116);
      link(23, 25, 162 + 11 * f, 101);
      link(25, 27, 162 + 11 * f, 94);
      break;
    }
    case "curl":
    case "row": {
      const row = family === "row";
      put(23, 278, 227);
      link(23, 11, row ? -33 : -89, 116);
      link(11, 13, row ? 93 + 66 * f : 88, 68);
      link(13, 15, row ? 87 - 35 * f : 83 - 113 * f, 61);
      link(23, 25, row ? 51 : 88, 102);
      link(25, 27, row ? 105 : 90, 95);
      break;
    }
    case "pulldown":
      put(23, 307, 319);
      link(23, 11, -98, 118);
      link(11, 13, -86 + 111 * f, 67);
      link(13, 15, -91, 62);
      link(23, 25, 3, 99);
      link(25, 27, 90, 95);
      break;
    case "raise":
    case "press":
      for (const s of [0, 1]) {
        const sign = s === 0 ? 1 : -1;
        const a = family === "raise" ? 81 - 80 * f : 11 - 91 * f;
        const b = family === "raise" ? a - 5 : -90;
        put(11, 320 + sign * 50, 188, s);
        put(23, 320 + sign * 41, 313, s);
        put(25, 320 + sign * 40, 388, s);
        put(27, 320 + sign * 42, 448, s);
        link(11, 13, sign === 1 ? a : 180 - a, 68, s);
        link(13, 15, sign === 1 ? b : 180 - b, 62, s);
      }
      break;
    default:
      throw Error("Expected a strength profile");
  }
  return p;
}

// At 20 fps this includes a stable 600 ms start, and distinct travel,
// pause, and return. Caller can change sampling independently.
export function cycleFor(id, options = {}) {
  return Array.from({ length: 72 }, (_, i) => {
    const f = Math.min(
      1,
      Math.max(0, (i - 12) / 16),
      Math.max(0, (61 - i) / 22),
    );
    return poseFor(
      id,
      (0.5 - 0.5 * Math.cos(f * Math.PI)) * (options.depth ?? 1),
      options,
    );
  });
}
