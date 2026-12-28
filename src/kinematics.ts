import { curlId, rowId, pulldownId } from "./domain.ts";

// A fixed-length side view and an orthographic front view. All coordinates
// are illustration units. None of these poses are applied to the camera.
export type XY = [number, number];
export type Chain = [XY, XY, XY];
export type Study = {
  front: boolean;
  floor: number;
  scale: number;
  title: string;
  legs: [Chain, Chain];
  arms: [Chain, Chain];
  spine: [XY, XY];
  highlight: Chain;
  label: string;
  anchor: XY;
  trace: XY;
  heel: number;
  plank?: boolean;
  liftSide?: number;
};
export const cycleSeconds = [3.6, 3.6, 2.1, 3.1, 4.2, 3.4, 3.6, 4, 4];
export const rowPivot: XY = [58, 286];
const rad = Math.PI / 180;
export const offset = ([x, y]: XY, dx: number, dy: number): XY => [
  x + dx,
  y + dy,
];
export const along = (a: XY, degrees: number, length: number) =>
  offset(a, Math.cos(rad * degrees) * length, Math.sin(rad * degrees) * length);
export const direction = ([x, y]: XY, [u, v]: XY) =>
  Math.atan2(v - y, u - x) / rad;
export const dist = ([x, y]: XY, [u, v]: XY) => Math.hypot(u - x, v - y);
export function jointArc([a, b, c]: Chain) {
  const start = direction(b, a);
  const delta = ((direction(b, c) - start + 540) % 360) - 180;
  return { start, delta, angle: Math.round(Math.abs(delta)) };
}
const smooth = (p: number) => (1 - Math.cos(Math.PI * p)) / 2;
const clamp = (t: number) => Math.max(0, Math.min(1, t));

// Intersection of the two link-length circles for a planted hand or foot.
function hinge(a: XY, b: XY, length: number, next: number, side: number) {
  const d = dist(a, b);
  const angle =
    Math.acos(
      Math.max(
        -1,
        Math.min(1, (length ** 2 + d * d - next ** 2) / (2 * d * length)),
      ),
    ) / rad;
  return along(a, direction(a, b) + angle * side, length);
}
const behind = (limb: Chain, dx: number, dy: number): Chain => [
  offset(limb[0], dx, dy),
  offset(limb[1], dx, dy),
  offset(limb[2], dx, dy),
];

export function studyPose(id: number, t: number): Study {
  const p = smooth(2 * t);
  if (id === rowId || id === pulldownId) {
    const seated = id === pulldownId;
    const ankle: XY = [seated ? 279 : 210, 279];
    const knee = along(ankle, seated ? -90 : -74, 62);
    const hip = along(knee, seated ? -180 : -130, 64);
    const shoulder = along(hip, seated ? -102 : -32, 74);
    const leg: Chain = [hip, knee, ankle];
    // A bar follows a fixed-radius arc. A cable handle travels vertically.
    const reach = offset(shoulder, 7, 79.3);
    const wrist = seated
      ? offset(shoulder, 27, -74.8 + 84 * p)
      : along(
          rowPivot,
          direction(rowPivot, reach) - 16.5 * p,
          dist(rowPivot, reach),
        );
    const arm: Chain = [shoulder, hinge(shoulder, wrist, 42, 38, 1), wrist];
    return {
      title: t < 0.5 ? (seated ? "Pull down" : "Row") : "Return",
      front: false,
      scale: 1,
      floor: 291,
      legs: [behind(leg, -10, -3), leg],
      arms: [behind(arm, -5, -2), arm],
      spine: [shoulder, hip],
      highlight: arm,
      label: "Elbow",
      trace: wrist,
      anchor: seated ? [350, 165] : [357, 127],
      heel: 0,
    };
  }
  if (id === curlId) {
    const ankle: XY = [204, 279];
    const knee = along(ankle, -87, 62);
    const hip = along(knee, -95, 64);
    const shoulder = along(hip, -86, 74);
    const leg: Chain = [hip, knee, ankle];
    const elbow = along(shoulder, 86, 42);
    const wrist = along(elbow, 76 - 120 * p, 38);
    const arm: Chain = [shoulder, elbow, wrist];
    const far = behind([shoulder, elbow, along(elbow, 83, 38)], -10, -3);
    return {
      title: t < 0.5 ? "Curl" : "Lower",
      front: false,
      scale: 1,
      floor: 291,
      legs: [behind(leg, -13, -3), leg],
      arms: [far, arm],
      spine: [shoulder, hip],
      highlight: arm,
      label: "Elbow",
      trace: wrist,
      anchor: [355, 119],
      heel: 0,
    };
  }
  if (id === 1) {
    const scale = 1.3;
    const ankle: XY = [62, 214],
      hand: XY = [307, 243.5];
    const angle = -16.5 + 12.9 * p;
    const hip = along(ankle, angle, 126 * scale);
    const shoulder = along(hip, angle, 74 * scale);
    const leg: Chain = [hip, along(ankle, angle, 62 * scale), ankle];
    const arm: Chain = [
      shoulder,
      hinge(shoulder, hand, 42 * scale, 38 * scale, 1),
      hand,
    ];
    return {
      title: t < 0.5 ? "Lower" : "Press up",
      front: false,
      scale,
      floor: 250,
      legs: [behind(leg, 10, -4), leg],
      arms: [behind(arm, 13, -5), arm],
      spine: [shoulder, hip],
      highlight: arm,
      label: "Elbow",
      trace: shoulder,
      anchor: [368, 81],
      heel: 65,
      plank: true,
    };
  }
  if (id === 0 || id === 4) {
    const lunge = id === 4;
    const half = 1 - Math.abs(2 * t - 1);
    const depth = lunge ? smooth(clamp((half - 0.18) / 0.82)) : p;
    const step = smooth(clamp(half / 0.69));
    const ankle: XY = [lunge ? 255 : 204, 279];
    const knee = along(ankle, -87 + (lunge ? 4 : 27) * depth, 62);
    const hip = along(knee, -95 - (lunge ? 81 : 89) * depth, 64);
    const shoulder = along(hip, -86 + (lunge ? 10 : 34) * depth, 74);
    const leg: Chain = [hip, knee, ankle];
    let far = behind(leg, -13, -3);
    if (lunge) {
      const rearHip = offset(hip, -4, -1);
      const y = ankle[1] - 3 - 15.7 * step - 17 * Math.sin(step * Math.PI);
      // The swinging toe cannot travel beyond the leg's reach.
      const reach = Math.sqrt(Math.max(0, 125.8 ** 2 - (rearHip[1] - y) ** 2));
      const foot: XY = [
        Math.max(ankle[0] - 16 - 128 * step, rearHip[0] - reach),
        y,
      ];
      far = [rearHip, hinge(rearHip, foot, 64, 62, -1), foot];
    }
    const elbow = along(shoulder, 69 - (lunge ? 7 : 49) * depth, 42);
    const arm: Chain = [
      shoulder,
      elbow,
      along(elbow, -73 + (lunge ? 7 : 46) * depth, 38),
    ];
    return {
      title: lunge
        ? t < 0.22
          ? "Step back"
          : t < 0.5
            ? "Lower"
            : t < 0.78
              ? "Rise"
              : "Step in"
        : t < 0.5
          ? "Lower"
          : "Stand",
      front: false,
      scale: 1,
      floor: 291,
      legs: [far, leg],
      arms: [behind(arm, -7, -3), arm],
      spine: [shoulder, hip],
      highlight: leg,
      label: "Knee",
      anchor: [357, 171],
      trace: lunge ? far[2] : hip,
      heel: lunge ? step * 62 : 0,
    };
  }

  const jack = id === 2,
    march = id === 3;
  const scale = jack ? 0.88 : 1;
  const liftSide = t < 0.5 ? 0 : 1;
  const lift = march ? smooth(4 * t) : 0;
  const hop = jack ? 11 * Math.sin(t * 2 * Math.PI) ** 2 : 0;
  const spread = jack ? 54 * p : march ? 1 : 10;
  const center = 204;
  const vertical = Math.sqrt(1 - (spread / 126) ** 2);
  const hip: XY = [center, 291 - (12 + 126 * vertical) * scale - hop];
  const shoulder = offset(hip, 0, -74 * scale);
  function leg(i: number): Chain {
    const sign = i === 0 ? -1 : 1;
    const start = offset(hip, 14 * sign * scale, 0);
    const rise = march && i === liftSide ? lift : 0;
    const knee = offset(
      start,
      (sign * spread * scale * 64) / 126,
      64 * Math.cos(rise * 1.49) * scale * vertical,
    );
    return [
      start,
      knee,
      offset(
        knee,
        (sign * spread * scale * 62) / 126,
        scale * 62 * Math.cos(rise * 0.28) * vertical,
      ),
    ];
  }
  function arm(i: number): Chain {
    const sign = i === 0 ? -1 : 1;
    const start = offset(shoulder, sign * 25 * scale, 0);
    if (march) {
      const swing = (i === liftSide ? -1 : 1) * lift;
      const elbow = offset(start, sign * 9, 35 - 6 * swing);
      return [
        start,
        elbow,
        offset(elbow, -sign * (12 + 5 * swing), -8 - 24 * swing),
      ];
    }
    const spread = jack ? 10 + 152 * p : 11 + 79 * p;
    const elbow = along(start, 90 - sign * spread, 42 * scale);
    return [
      start,
      elbow,
      along(elbow, 90 - sign * (spread + (jack ? 10 * p : -5 * p)), 38 * scale),
    ];
  }
  const left = leg(0),
    right = leg(1),
    near = arm(1);
  const axis: Chain = [right[0], near[0], near[1]];
  return {
    title: march
      ? liftSide === 0
        ? "Right knee"
        : "Left knee"
      : jack
        ? t < 0.5
          ? "Open"
          : "Close"
        : t < 0.5
          ? "Raise"
          : "Lower",
    front: true,
    scale,
    floor: 291,
    legs: [left, right],
    arms: [arm(0), near],
    spine: [shoulder, hip],
    highlight: march ? (liftSide === 0 ? left : right) : axis,
    label: march ? "Knee lift" : "Shoulder",
    anchor: march ? [355, 178] : [365, 169],
    trace: march ? left[1] : near[2],
    heel: 0,
    liftSide: march ? liftSide : undefined,
  };
}
