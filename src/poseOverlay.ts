import { moves, tracksElbow } from "./domain.ts";
import { movingJoint } from "./repInsights.ts";
import type { Point } from "./tracker.ts";
import type { CameraReading } from "./calibration.ts";

const lime = "#d3fa58";
const ink = "rgba(8,14,12,.75)";
const white = "rgba(255,255,255,.86)";
const circle = Math.PI * 2;
const bones = [
  [11, 12],
  [11, 23],
  [12, 24],
  [23, 24],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
];
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// A fresh renderer for each camera/set. The display filter never feeds the
// counter. The caller owns the frame clock and clears the canvas each frame.
export function poseOverlay() {
  const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  let previous: Point[] = [];
  let history: { point: Point; time: number }[] = [];
  let last = -Infinity,
    key = "",
    direction = 0,
    labelSide = 0;

  return function draw(
    ctx: CanvasRenderingContext2D,
    points: Point[],
    id: number,
    reading: CameraReading,
    t: number,
    mirrored: boolean,
  ) {
    const { width, height } = ctx.canvas;
    const { joint, angleDeg, status } = reading;
    const dt = t - last;
    const next = [id, joint, width, height, mirrored].join("/");
    if (key !== next || !(dt > 0 && dt <= 220) || status === "empty") {
      previous = [];
      history = [];
      direction = labelSide = 0;
    }
    last = t;
    key = next;
    if (
      !width ||
      !height ||
      !Number.isFinite(t) ||
      status === "empty" ||
      !points.length ||
      !Number.isInteger(id) ||
      id < 0 ||
      id >= moves.length
    ) {
      previous = [];
      history = [];
      return;
    }
    const short = Math.min(width, height);
    // The preview uses object-fit: contain. Scale with the larger axis so
    // the label stays readable when a landscape feed fits a narrow phone.
    const u = Math.min(short / 220, Math.max(1, Math.max(width, height) / 480));
    const now: Point[] = [];
    const live = status === "ready";
    for (let i = 11; i <= 28; i++) {
      if (i > 16 && i < 23) continue;
      const p = points[i],
        old = previous[i];
      const confidence = p?.visibility ?? 0;
      if (
        !p ||
        !(
          p.x >= 0 &&
          p.x <= width &&
          p.y >= 0 &&
          p.y <= height &&
          confidence > 0.55 &&
          confidence <= 1
        )
      )
        continue;
      const jump = old ? distance(p, old) / short : Infinity;
      // Dampen small jitter, but let quick movements follow the video.
      const mix = jump > 0.05 ? 1 : 1 - Math.exp(-dt / 55);
      now[i] =
        old && mix < 1
          ? { x: old.x + (p.x - old.x) * mix, y: old.y + (p.y - old.y) * mix }
          : { x: p.x, y: p.y };
      if (joint != null && i === movingJoint(id, joint) && jump > 0.14) {
        history = [];
        direction = labelSide = 0;
      }
    }
    previous = now;
    const raised = id === 5;
    const measured =
      live &&
      joint != null &&
      ((id === 0 && (joint === 23 || joint === 24)) ||
        ((raised || tracksElbow(id)) && (joint === 11 || joint === 12))) &&
      angleDeg != null &&
      Number.isFinite(angleDeg) &&
      angleDeg >= 0 &&
      angleDeg <= 180 &&
      [joint, joint + 2, joint + (raised ? 12 : 4)].every(
        (i) => now[i] && (points[i].visibility ?? 0) >= 0.7,
      );
    function active(a: number, b: number) {
      if (!live || b !== a + 2) return false;
      if (id === 0 || tracksElbow(id))
        return measured && (a === joint || a === joint + 2);
      if (id === 3) return a === 23 || a === 24;
      return id === 2 || (id === 4 ? a >= 23 : a < 23);
    }
    const nodes = new Map<number, boolean>();
    const stroke = (color: string, thickness: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = thickness * u;
      ctx.stroke();
    };
    ctx.save();
    ctx.lineCap = ctx.lineJoin = "round";
    for (const working of [false, true]) {
      ctx.beginPath();
      for (const [a, b] of bones) {
        if (!now[a] || !now[b] || active(a, b) !== working) continue;
        ctx.moveTo(now[a].x, now[a].y);
        ctx.lineTo(now[b].x, now[b].y);
        nodes.set(a, working);
        nodes.set(b, working);
      }
      stroke(ink, working ? 4.6 : 3.3);
      stroke(working ? lime : white, working ? 2.4 : 1.45);
    }
    for (const [i, working] of nodes) {
      ctx.beginPath();
      ctx.arc(now[i].x, now[i].y, u * (working ? 3.3 : 2.35), 0, circle);
      ctx.fillStyle = working ? lime : white;
      ctx.fill();
      stroke(ink, 1.25);
    }

    // Only label the exact side and reading the tracker supplied.
    if (measured) {
      const a = now[raised ? joint + 12 : joint],
        center = now[raised ? joint : joint + 2],
        b = now[raised ? joint + 2 : joint + 4];
      const radius = Math.min(
        29 * u,
        0.4 * distance(a, center),
        0.4 * distance(center, b),
      );
      if (radius >= 5 * u) {
        const { x, y } = center;
        const mark = movingJoint(id, joint);
        // Trace the joint used for vertical travel. Never bridge a hidden
        // wrist, a gesture or a completed rep, even on a fast camera.
        if (
          reduced?.matches ||
          reading.rep ||
          !now[mark] ||
          (points[mark]?.visibility ?? 0) < 0.7
        )
          history = [];
        else {
          history = history.filter((h) => t - h.time < 1450).slice(-32);
          if (!history.length || t - history.at(-1)!.time >= 40)
            history.push({ point: now[mark], time: t });
          for (let i = 1; i < history.length; i++) {
            const { point, time } = history[i - 1];
            const strength = 1 - (t - time) / 1450;
            ctx.beginPath();
            ctx.moveTo(point.x, point.y);
            ctx.lineTo(history[i].point.x, history[i].point.y);
            stroke(`rgba(211,250,88,${0.74 * strength})`, 1.8 * strength);
            if (i % 4 === 1 && distance(point, now[mark]) > 5 * u) {
              ctx.beginPath();
              ctx.arc(point.x, point.y, 1.6 * u * strength, 0, circle);
              ctx.fillStyle = `rgba(247,255,218,${strength})`;
              ctx.fill();
            }
          }
        }
        const from = Math.atan2(a.y - y, a.x - x);
        // Keep the arc on one side when a nearly straight joint jitters.
        if (!direction || angleDeg < 165)
          direction =
            Math.sign((a.x - x) * (b.y - y) - (a.y - y) * (b.x - x)) ||
            direction ||
            1;
        const sweep = (direction * angleDeg * Math.PI) / 180;
        ctx.beginPath();
        ctx.arc(x, y, radius, from, from + sweep, direction < 0);
        stroke(ink, 3.2);
        stroke(lime, 1.6);
        ctx.lineTo(x, y);
        ctx.fillStyle = "rgba(211,250,88,.16)";
        ctx.fill();

        const w = 54 * u,
          h = 26 * u;
        const cy = Math.min(height - h, Math.max(h, y));
        const offset = radius + w / 2 + 11 * u;
        const fits = (sign: number) => {
          const cx = x + offset * sign;
          if (cx < w / 2 + 4 * u || cx > width - w / 2 - 4 * u) return false;
          return !points
            .slice(0, 11)
            .some(
              (p) =>
                p &&
                (p.visibility ?? 0) > 0.55 &&
                Math.abs(p.x - cx) < w / 2 + 24 * u &&
                Math.abs(p.y - cy) < h / 2 + 24 * u,
            );
        };
        if (!labelSide) labelSide = x > width / 2 ? 1 : -1;
        if (!fits(labelSide)) labelSide *= -1;
        if (fits(labelSide)) {
          ctx.beginPath();
          ctx.moveTo(x + 7 * u * labelSide, y);
          ctx.lineTo(x + labelSide * (offset - w / 2), cy);
          stroke(ink, 1.9);
          stroke(lime, 0.9);
          ctx.translate(x + offset * labelSide, cy);
          if (mirrored) ctx.scale(-1, 1);
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(-w / 2, -h / 2, w, h, 7 * u);
          else ctx.rect(-w / 2, -h / 2, w, h);
          ctx.fillStyle = "rgba(9,16,13,.93)";
          ctx.fill();
          stroke("rgba(211,250,88,.7)", 1);
          ctx.fillStyle = lime;
          ctx.font = `bold ${15 * u}px ui-monospace, monospace`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(Math.round(angleDeg) + "°", 0, u);
        }
      } else history = [];
    } else {
      history = [];
      direction = labelSide = 0;
    }
    ctx.restore();
  };
}
