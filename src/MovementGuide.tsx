import { lazy, Suspense, useEffect, useId, useMemo, useState } from "react";
import { hasStudy3D } from "./study3d";
import { Pause, Play } from "lucide-react";
import { moves, rowId, pulldownId } from "./domain";
import {
  along,
  cycleSeconds,
  direction,
  jointArc,
  rowPivot,
  dist,
  studyPose,
  type Chain,
  type Study,
  type XY,
} from "./kinematics";
import "./movementGuide.css";

const lime = "#d3fa58";
const at = ([x, y]: XY, angle = 0, scale = 1) =>
  "translate(" + x + " " + y + ") rotate(" + angle + ") scale(" + scale + ")";

function Segment({
  a,
  b,
  width,
  paint,
  shape,
}: {
  a: XY;
  b: XY;
  width: number;
  paint: string;
  shape: "thigh" | "calf" | "arm" | "forearm";
}) {
  const calf = shape === "calf",
    thigh = shape === "thigh";
  return (
    <g
      transform={
        at(a, direction(a, b) - 90) +
        " scale(" +
        width +
        " " +
        Math.max(0.01, dist(a, b)) +
        ")"
      }
    >
      <path
        d={
          calf
            ? "M-.3 0Q-.43 .16-.44 .32T-.19 .98Q0 1.1 .19 .98L.36 .28Q.42 .05 .3 0Q0-.2-.3 0Z"
            : thigh
              ? "M-.48 0Q-.52 .53-.27 1Q0 1.18 .27 1Q.61 .2 .48 0Q0-.41-.48 0Z"
              : "M-.45 0Q-.62 .42-.28 1Q0 1.19 .28 1Q.55 .27 .43 0Q0-.32-.45 0Z"
        }
        fill={paint}
      />
      <path
        d="M.16 .07Q.42 .38 .13 .87Q.23 .34 .16 .07Z"
        fill="#fff"
        opacity=".42"
      />
      <path
        d="M-.28 .1Q-.36 .38-.15 .89L-.09 .47Z"
        fill="#1b281f"
        opacity=".19"
      />
      {thigh && (
        <>
          <path
            d="M-.5-.06Q0-.38 .49-.05Q.6 .18 .43 .52L-.48 .58Z"
            fill="#546059"
          />
          <path d="M-.5-.06Q-.1-.16-.18 .56L-.48 .58Z" fill="#323c37" />
          <path d="M-.35 .02L-.32 .49" stroke="#c3d0ba" strokeWidth=".04" />
        </>
      )}
    </g>
  );
}
function Figure({ pose, paint }: { pose: Study; paint: string }) {
  const {
    arms,
    legs,
    spine: [shoulder, hip],
    front,
    scale: s,
  } = pose;
  const joint = (p: XY, r: number) => (
    <circle cx={p[0]} cy={p[1]} r={r * s} fill={paint} />
  );
  function arm([a, b, c]: Chain) {
    return (
      <g>
        <Segment a={a} b={b} width={17 * s} paint={paint} shape="arm" />
        {joint(a, 9.4)}
        {joint(b, 6.2)}
        <Segment a={b} b={c} width={14 * s} paint={paint} shape="forearm" />
        <g transform={at(c, pose.plank ? 0 : direction(b, c), s)}>
          <path
            fill={paint}
            d={
              pose.plank
                ? "M-5-5L4-4Q6 0 15 2L16 5H-5Z"
                : "M-3-3Q4-6 12-3L14 1Q12 6 3 5L-3 3Z"
            }
          />
        </g>
      </g>
    );
  }
  function leg([a, b, c]: Chain, i: number) {
    const footAngle = !i || pose.plank ? pose.heel : 0;
    return (
      <g>
        <Segment a={b} b={c} width={23 * s} paint={paint} shape="calf" />
        <g transform={at(c, footAngle, s)}>
          <path
            d={
              front
                ? "M-6-2Q0-6 6-2L9 8Q8 12 0 12T-9 8Z"
                : "M-6-4L6-4Q12 3 23 5Q28 7 25 12H-7Z"
            }
            fill="#cbd2c9"
          />
          <path
            d={
              front
                ? "M-9 7Q0 9 9 7V10Q0 14-9 10Z"
                : "M-7 7Q0 10 26 7L25 12H-7Z"
            }
            fill="#79877c"
          />
        </g>
        {joint(b, 7)}
        <Segment a={a} b={b} width={30 * s} paint={paint} shape="thigh" />
      </g>
    );
  }
  return (
    <>
      <g opacity={front ? 1 : 0.45}>
        {leg(legs[0], 0)}
        {!front && arm(arms[0])}
      </g>
      {leg(legs[1], 1)}
      <g transform={at(shoulder, direction(shoulder, hip) - 90, s)}>
        <path d="M-7-20L-9 2H10L6-20Z" fill="#a2afa6" />
        <path
          d={
            front
              ? "M-24-5L-9-10Q0-5 9-10L24-5Q33 0 23 24L16 52L19 70H-19L-16 52L-23 24Q-33 0-24-5Z"
              : "M-9-6Q-22-1-17 26L-11 45L-16 70L14 70L12 36Q24 14 14-1L7-7Z"
          }
          fill={paint}
        />
        <path
          d={
            front
              ? "M-22 7L0 12L22 7L19 17L0 24L-19 17ZM-17 30L-4 48L-13 64ZM17 30L4 48L13 64Z"
              : "M-13 10Q-9 26 12 21L-2 39L-10 38Z"
          }
          fill="#526359"
          opacity=".28"
        />
        <path
          d={
            front
              ? "M-18 57Q0 61 18 57L25 80Q0 87-25 80Z"
              : "M-14 58L13 59L15 77Q-6 94-17 77Z"
          }
          fill="#49554d"
        />
        <path
          d={front ? "M-17 59Q0 63 17 59" : "M-14 59L12 60"}
          fill="none"
          stroke="#a4b89c"
          strokeWidth="2"
        />
        <g
          transform={
            front
              ? ""
              : "rotate(" + (direction(shoulder, hip) - 90) * -0.12 + " 0 -25)"
          }
        >
          <path
            d={
              front
                ? "M-12-28Q-13-43 0-43Q13-43 12-28L10-19L5-13H-5L-10-19Z"
                : "M-11-26Q-12-43 4-42Q14-41 14-28L17-23L14-22L12-14L4-13L-7-19Z"
            }
            fill={paint}
          />
          <path
            d={
              front
                ? "M-12-25Q-18-45 0-45Q18-45 12-25L8-35Q0-32-8-35Z"
                : "M-8-19Q-19-39-5-44Q11-49 15-36L5-33L2-25L-3-27L-4-20Z"
            }
            fill="#748279"
          />
          {!front && <ellipse cx="-1" cy="-25" rx="3" ry="4" fill="#c5d0c6" />}
        </g>
      </g>
      {front && arm(arms[0])}
      {arm(arms[1])}
    </>
  );
}

function Marker({ pose }: { pose: Study }) {
  const {
    highlight: [, b],
    anchor: [x, y],
  } = pose;
  const { start, delta, angle } = jointArc(pose.highlight);
  const r = 24 * pose.scale;
  const first = along(b, start, r),
    last = along(b, start + delta, r);
  const arc =
    "M" +
    b +
    "L" +
    first +
    "A" +
    r +
    " " +
    r +
    " 0 0 " +
    (delta > 0 ? 1 : 0) +
    " " +
    last +
    "Z";
  const march = pose.liftSide !== undefined;
  const label = march ? pose.title : angle + "°";
  return (
    <g>
      {!march && (
        <path
          d={arc}
          fill={lime}
          fillOpacity=".22"
          stroke={lime}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      )}
      <path
        d={"M" + b + "L" + (x - 53) + " " + (y + 2) + "h12"}
        stroke={lime}
        strokeWidth="1.2"
        fill="none"
        opacity=".84"
      />
      <g transform={at(b)}>
        <circle r="14" fill={lime} opacity=".22" />
        <circle r="8" fill="#142110" stroke={lime} strokeWidth="2" />
        <circle r="3.8" fill={lime} />
      </g>
      <g transform={"translate(" + x + " " + y + ")"}>
        <g className="mg-readout">
          <rect
            x="-41"
            y="-25"
            width={march ? 99 : 83}
            height="54"
            rx="9"
            fill="#1a2219"
            stroke="#50673d"
          />
          <text
            x={march ? 8 : 0}
            textAnchor="middle"
            fill="#d6decf"
            fontSize="12.5"
            fontWeight="650"
            y="-6"
          >
            {pose.label}
          </text>
          <text
            x={march ? 8 : 0}
            textAnchor="middle"
            fill={lime}
            fontSize={march ? 15 : 22}
            fontWeight="800"
            y="18"
          >
            {label}
          </text>
        </g>
      </g>
    </g>
  );
}

export function Illustration({
  id,
  pose,
  thumbnail = false,
}: {
  id: number;
  pose: Study;
  thumbnail?: boolean;
}) {
  const uid = useId();
  const [x, y] = pose.trace;

  const path = useMemo(
    () =>
      Array.from({ length: 41 }, (_, n) =>
        studyPose(id, n / 80).trace.join(","),
      ).join(" "),
    [id],
  );

  return (
    <svg
      className="mg-diagram"
      aria-hidden="true"
      viewBox={
        !thumbnail
          ? "0 0 460 320"
          : id === rowId
            ? "117 65 210 210"
            : id === pulldownId
              ? "105 36 220 220"
              : "130 15 175 175"
      }
      style={thumbnail ? { display: "block" } : undefined}
    >
      <defs>
        <linearGradient id={uid + "limb"}>
          <stop stopColor="#708076" />
          <stop offset=".34" stopColor="#bbc7bd" />
          <stop offset=".77" stopColor="#eef2e8" />
          <stop offset="1" stopColor="#9ba89f" />
        </linearGradient>
        <linearGradient id={uid + "floor"}>
          <stop stopColor="#a7b9aa" stopOpacity="0" />
          <stop offset=".5" stopColor="#a7b9aa" stopOpacity=".68" />
          <stop offset="1" stopColor="#a7b9aa" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g transform={"translate(0 " + pose.floor + ")"}>
        <ellipse
          cx="218"
          cy="2"
          rx={id === 1 ? 174 : 106}
          ry="6.5"
          fill="#050808"
          opacity=".59"
        />
        <rect
          x="29"
          y="0"
          width="402"
          height="1.5"
          fill={"url(#" + uid + "floor)"}
        />
        <path
          d="M75 6H385"
          stroke={"url(#" + uid + "floor)"}
          strokeWidth="7"
          strokeDasharray="1 15"
          opacity=".74"
        />
      </g>
      <g
        fill="none"
        stroke={lime}
        opacity=".63"
        strokeDasharray="3 5"
        strokeWidth="1.7"
      >
        <polyline points={path} />
        {pose.front && (
          <polyline points={path} transform="translate(408 0) scale(-1 1)" />
        )}
      </g>
      {id === pulldownId && (
        <g stroke="#84908a" strokeWidth="5" strokeLinecap="round" fill="none">
          <path d="M295 285V28H227" />
          <path d="M225 283V231M192 231H248" strokeWidth="10" />
          <path d={`M${x} 30V${y}`} strokeWidth="2" />
          <circle cx={x} cy="30" r="7" fill="#142110" />
          <circle cx={x} cy={y} r="7" fill="#142110" />
        </g>
      )}
      {id === rowId && (
        <g
          stroke="#84908a"
          strokeWidth="6"
          strokeLinecap="round"
          fill="#243029"
        >
          <line x1={rowPivot[0]} y1={rowPivot[1]} x2={x} y2={y} />
          <circle cx={x} cy={y} r="23" strokeWidth="3" />
          <circle cx={x} cy={y} r="7" strokeWidth="2" />
        </g>
      )}
      <Figure pose={pose} paint={"url(#" + uid + "limb)"} />
      {thumbnail ? (
        <polyline
          points={pose.highlight.join(" ")}
          stroke={lime}
          strokeWidth={2.5}
          fill="none"
        />
      ) : (
        <Marker pose={pose} />
      )}
    </svg>
  );
}

// The artwork has its own clock. Pausing or seeking it never alters a set.
const VariantGuide = lazy(() =>
  import("./ExerciseLibrary")
    .then((m) => ({ default: m.VariantGuide }))
    .catch(() => ({
      default: ({ id, compact }: GuideProps) => (
        <p role="status">
          3D guide unavailable. Reload to try again. {!compact && moves[id].tip}
        </p>
      ),
    })),
);
type GuideProps = { id: number; compact?: boolean };
export function MovementGuide({ id, compact }: GuideProps) {
  if (hasStudy3D(id)) return <Diagram key={id} id={id} compact={compact} />;
  return (
    <div
      className={"variant-guide" + (compact ? " variant-compact" : "")}
      role="group"
      aria-label={moves[id].name + " movement illustration"}
    >
      <Suspense fallback={<p role="status">Loading 3D guide…</p>}>
        <VariantGuide id={id} compact={compact} />
      </Suspense>
    </div>
  );
}
function Diagram({ id, compact = false }: { id: number; compact?: boolean }) {
  const [time, seek] = useState(0.34);
  const [playing, play] = useState(
    () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const pref = window.matchMedia("(prefers-reduced-motion: reduce)");
    const stop = () => {
      if (pref.matches) play(false);
    };
    pref.addEventListener("change", stop);
    return () => pref.removeEventListener("change", stop);
  }, []);
  useEffect(() => {
    if (!playing) return;
    let previous = 0,
      frame = 0;
    const render = (now: number) => {
      frame = requestAnimationFrame(render);
      if (!previous) previous = now;
      const dt = now - previous;
      if (dt < 32) return;
      previous = now;
      if (!document.hidden)
        seek((t) => (t + Math.min(80, dt) / 1000 / cycleSeconds[id]) % 1);
    };
    frame = requestAnimationFrame(render);
    return () => cancelAnimationFrame(frame);
  }, [playing, id]);
  const pose = studyPose(id, time);
  const pct = Math.round(1000 * time);
  const name = moves[id].name;
  return (
    <div
      className={"movement-guide" + (compact ? " mg-compact" : "")}
      role="group"
      aria-label={name + " movement illustration"}
    >
      <div className="mg-stage">
        <Illustration id={id} pose={pose} />
        <div className="mg-caption">{moves[id].view} view</div>
        <div className="mg-caption mg-example">Illustration</div>
      </div>
      <div className="mg-controls">
        <button
          type="button"
          aria-label={(playing ? "Pause" : "Play") + " movement guide"}
          onClick={() => play(!playing)}
        >
          {playing ? (
            <Pause size={17} fill="currentColor" />
          ) : (
            <Play size={17} fill="currentColor" />
          )}
        </button>
        <div className="mg-phase">{pose.title}</div>
        <input
          type="range"
          aria-label="Movement cycle"
          aria-valuetext={
            pose.title +
            ", " +
            Math.round(time * 100) +
            " percent" +
            (pose.liftSide === undefined
              ? ", " +
                pose.label +
                " " +
                jointArc(pose.highlight).angle +
                " degrees in the illustration"
              : "")
          }
          min="0"
          max="1000"
          step="1"
          value={pct}
          onPointerDown={() => play(false)}
          onChange={(event) => {
            play(false);
            seek(Number(event.currentTarget.value) / 1000);
          }}
          style={{
            backgroundImage:
              "linear-gradient(to right," +
              lime +
              " " +
              pct / 10 +
              "%, #4b534b " +
              pct / 10 +
              "%)",
          }}
        />
      </div>
    </div>
  );
}
