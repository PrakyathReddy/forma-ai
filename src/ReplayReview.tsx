import { useEffect, useMemo, useState } from "react";
import { Layers2, Pause, Play, ScanLine, StepForward } from "lucide-react";
import { moves, curlId, pulldownId } from "./domain";
import type { Trial, RepMetrics } from "./formMetrics";
import {
  compareReps,
  duration,
  firstPhase,
  movingJoint,
  timeLabel,
} from "./repInsights";
import type { Replay, ReplayFrame } from "./repReplay";
import "./replayReview.css";

type XY = { x: number; y: number };
const links = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
];
// Use the last actual sample at the playhead. No generated positions, no
// filling gaps with a predicted skeleton and no stretching time to fit a rep.
function at(clip: Replay, t: number) {
  return clip.frames.findLast((p) => p.ms <= t) ?? clip.frames[0];
}
function focusTime(id: number, metrics: RepMetrics, other?: Replay) {
  const clip = metrics.replay!;
  if (!other) return firstPhase(id, metrics);
  // Start paused where the traces visibly differ, even on reduced motion.
  const most = clip.frames.reduce(
    (top, p) => {
      if (p.ms > other.frames.at(-1)!.ms) return top;
      const delta = Math.abs(p.degrees - at(other, p.ms).degrees);
      return delta > top.delta ? { ms: p.ms, delta } : top;
    },
    { ms: firstPhase(id, metrics), delta: 4 },
  );
  return most.ms;
}
function phase(id: number, r: RepMetrics, ms: number) {
  const down = id === 0 || id === 1;
  const start = firstPhase(id, r);
  if (ms >= duration(r)) return "Finish";
  if (ms < start) return down ? "Lower" : id === pulldownId ? "Pull" : "Lift";
  if (ms < start + r.holdMs) return "Hold";
  return down ? "Lift" : id === pulldownId ? "Return" : "Lower";
}

// Align the initial planted wrist, ankle, hip or shoulder by translation.
// Keep one scale throughout so relative motion is visible.
function scene(
  id: number,
  clip: Replay,
  prior: Replay | undefined,
  mirror: boolean,
) {
  const j = clip.joint;
  const root = id === 0 || id === 1 ? j + 4 : id === curlId ? j : j + 12;
  const origin = (c: Replay) =>
    c.frames[0].points[root] ?? c.frames[0].points[j]!;
  const translate = (c: Replay, p: XY) => ({
    x: (p.x - origin(c).x) * (mirror ? -1 : 1),
    y: p.y - origin(c).y,
  });
  const all: XY[] = [];
  for (const c of prior ? [clip, prior] : [clip]) {
    for (const f of c.frames)
      for (const [k, p] of Object.entries(f.points))
        if (p && inCrop(id, +k)) all.push(translate(c, p));
  }
  const xs = all.map((p) => p.x),
    ys = all.map((p) => p.y);
  const x = Math.min(...xs),
    y = Math.min(...ys),
    w = Math.max(...xs) - x,
    h = Math.max(...ys) - y;
  const scale = Math.min(
    (id === 1 || id === 5 ? 258 : 275) / Math.max(w, 1),
    192 / Math.max(h, 1),
  );
  return (c: Replay, p: XY) => {
    const q = translate(c, p);
    return {
      x: 197 + (q.x - x - w / 2) * scale,
      y: 122 + (q.y - y - h / 2) * scale,
    };
  };
}
const inCrop = (id: number, k: number) => id === 0 || id === 1 || k < 25;
function Pose({
  clip,
  project,
  id,
  frame,
  ghost = false,
}: {
  clip: Replay;
  project: ReturnType<typeof scene>;
  id: number;
  frame: ReplayFrame;
  ghost?: boolean;
}) {
  const joint = clip.joint,
    pivot = id === 5 ? joint : joint + 2;
  const active =
    id === 5 ? [joint + 12, joint, joint + 2] : [joint, joint + 2, joint + 4];
  const focus = movingJoint(id, joint);
  const line = useMemo(() => {
    let d = "",
      broken = true;
    for (const f of clip.frames) {
      const point = f.points[focus];
      if (!point) {
        broken = true;
        continue;
      }
      const p = project(clip, point);
      d += (broken ? "M" : "L") + p.x.toFixed(1) + " " + p.y.toFixed(1);
      broken = false;
    }
    return d;
  }, [clip, focus, project]);
  const points: Record<number, XY> = {};
  for (const [key, p] of Object.entries(frame.points))
    if (p && inCrop(id, +key)) points[+key] = project(clip, p);
  const center = points[pivot];
  const a = points[active[0]],
    b = points[active[2]];
  const ray = (p: XY) => Math.atan2(p.y - center.y, p.x - center.x);
  const turn = Math.sin(ray(b) - ray(a)) >= 0 ? 1 : 0;
  const radius = Math.min(
    29,
    0.43 * Math.hypot(a.x - center.x, a.y - center.y),
    0.43 * Math.hypot(b.x - center.x, b.y - center.y),
  );
  const polar = (p: XY) =>
    center.x +
    radius * Math.cos(ray(p)) +
    " " +
    (center.y + radius * Math.sin(ray(p)));
  return (
    <g
      className={ghost ? "earlier-pose" : "current-pose"}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path
        d={line}
        stroke="currentColor"
        fill="none"
        strokeDasharray={ghost ? "2 6" : "1 4"}
        strokeWidth="1.8"
        opacity=".65"
      />
      {!ghost && (
        <path
          d={`M${center.x} ${center.y}L${polar(a)} A${radius} ${radius} 0 0 ${turn} ${polar(b)}Z`}
          stroke="currentColor"
          strokeWidth="1.3"
          fill="currentColor"
          fillOpacity=".14"
        />
      )}
      {links.map(([a, b]) => {
        if (!points[a] || !points[b]) return null;
        const lit = active.includes(a) && active.includes(b);
        return (
          <line
            key={a + "-" + b}
            x1={points[a].x}
            x2={points[b].x}
            y1={points[a].y}
            y2={points[b].y}
            stroke={lit || ghost ? "currentColor" : "#c1cec6"}
            strokeWidth={ghost ? 3 : lit ? 5.5 : 3.4}
            strokeDasharray={ghost ? "5 4" : undefined}
            opacity={lit ? 1 : ghost ? 0.4 : 0.63}
          />
        );
      })}
      {Object.entries(points).map(([key, p]) => (
        <circle
          key={key}
          cx={p.x}
          cy={p.y}
          r={ghost ? 2 : active.includes(+key) ? 4.5 : 3}
          fill={active.includes(+key) || ghost ? "currentColor" : "#bccac0"}
          stroke="#101711"
          strokeWidth="1.2"
        />
      ))}
      {center && !ghost && (
        <>
          <circle
            cx={center.x}
            cy={center.y}
            r="14"
            opacity=".16"
            fill="currentColor"
          />
          <circle
            cx={center.x}
            cy={center.y}
            r="9"
            fill="none"
            stroke="currentColor"
          />
        </>
      )}
      {!ghost && points[focus] && (
        <circle cx={points[focus].x} cy={points[focus].y} r="3" fill="#fff" />
      )}
    </g>
  );
}

function Graph({
  clip,
  prior,
  limit,
  elapsed,
}: {
  clip: Replay;
  prior?: Replay;
  limit: number;
  elapsed: number;
}) {
  const x = (ms: number) => 4 + (392 * ms) / limit,
    y = (f: ReplayFrame) => 56 - (f.degrees * 52) / 180;
  function series(c: Replay, ghost = false) {
    const f = at(c, elapsed);
    return (
      <g className={ghost ? "earlier-pose" : "current-pose"}>
        <polyline
          points={c.frames
            .map((p) => x(p.ms).toFixed(2) + "," + y(p).toFixed(2))
            .join(" ")}
          stroke="currentColor"
          fill="none"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
          strokeDasharray={ghost ? "4 4" : undefined}
        />
        <circle
          cx={x(f.ms)}
          cy={y(f)}
          r="4"
          stroke="#101310"
          strokeWidth="1.4"
          fill="currentColor"
        />
      </g>
    );
  }
  return (
    <svg
      className="replay-plot"
      viewBox="0 0 400 60"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        d="M4 4H396M4 30H396M4 56H396"
        stroke="#f5fff52b"
        strokeDasharray="3 4"
      />
      <path
        d={"M" + x(elapsed) + " 0V60"}
        stroke="#ffffff80"
        strokeWidth="1.4"
      />
      {prior && series(prior, true)}
      {series(clip)}
    </svg>
  );
}

function Player({
  trial,
  previous,
  illustration,
}: {
  trial: Trial;
  previous?: Trial;
  illustration: boolean;
}) {
  const { id, number } = trial;
  const current = trial.metrics!,
    clip = current.replay!;
  const change = compareReps(previous, trial);
  const [show, toggle] = useState(!!change);
  const prior = change && show ? previous!.metrics!.replay : undefined;
  const limit = Math.max(
    duration(current),
    prior ? duration(previous!.metrics!) : 0,
  );
  const [ms, seek] = useState(() => focusTime(id, current, prior));
  const [playing, play] = useState(false);
  const [speed, setSpeed] = useState(0.5);
  const t = Math.min(ms, limit);
  const frame = at(clip, t);
  const project = useMemo(
    () => scene(id, clip, prior, !illustration),
    [id, clip, prior, illustration],
  );
  const stop = (time: number) => {
    play(false);
    seek(time);
  };
  useEffect(() => {
    if (!playing) return;
    let handle = 0,
      last = performance.now(),
      start = last;
    const from = ms;
    const animate = (now: number) => {
      const progress = from + (now - start) * speed;
      if (progress >= limit) {
        stop(limit);
        return;
      }
      if (now - last > 32) {
        seek(Math.round(progress));
        last = now;
      }
      handle = requestAnimationFrame(animate);
    };
    const pause = () => {
      if (document.hidden) play(false);
    };
    document.addEventListener("visibilitychange", pause);
    handle = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(handle);
      document.removeEventListener("visibilitychange", pause);
    };
  }, [playing, speed, limit]);
  const joint = id === 0 ? "Knee" : id === 5 ? "Shoulder" : "Elbow";
  return (
    <>
      <div className="rep-stage">
        <svg
          viewBox="0 0 394 238"
          className="rep-vector"
          role="img"
          aria-label={
            joint +
            " movement, rep " +
            number +
            ", " +
            frame.degrees +
            " degrees. " +
            (prior ? "Dashed outline shows the previous rep." : "")
          }
        >
          {prior && (
            <Pose
              id={id}
              clip={prior}
              frame={at(prior, t)}
              project={project}
              ghost
            />
          )}
          <Pose id={id} clip={clip} frame={frame} project={project} />
        </svg>
        <div className="rep-current">
          <span>
            Rep {number} · {phase(id, current, t)}
          </span>
          <b>{frame.degrees}°</b>
          <small>{joint}</small>
        </div>
        {prior && (
          <div className="rep-prior">
            <span>Rep {previous!.number}</span>
            <b>{at(prior, t).degrees}°</b>
            <small>{phase(id, previous!.metrics!, t)}</small>
          </div>
        )}
        <div className="rep-cursor">
          {timeLabel(t)} / {timeLabel(limit)}
        </div>
      </div>
      <div className="rep-graph">
        <Graph clip={clip} prior={prior} limit={limit} elapsed={t} />
        <input
          aria-label="Replay time"
          aria-valuetext={timeLabel(t) + ", " + frame.degrees + " degrees"}
          type="range"
          min={0}
          max={limit}
          step={1}
          value={t}
          onChange={(e) => stop(Number(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
              e.preventDefault();
              const next =
                e.key === "ArrowRight"
                  ? (clip.frames.find((f) => f.ms > t)?.ms ?? limit)
                  : (clip.frames.findLast((f) => f.ms < t)?.ms ?? 0);
              stop(next);
            }
          }}
        />
      </div>
      <div className="rep-tools">
        <button
          className="rep-play"
          aria-label={playing ? "Pause rep replay" : "Play rep replay"}
          onClick={() => {
            if (!playing && t >= limit) seek(0);
            play(!playing);
          }}
        >
          {playing ? (
            <Pause size={16} fill="currentColor" />
          ) : (
            <Play size={16} fill="currentColor" />
          )}
        </button>
        <button
          aria-label="Playback speed"
          onClick={() => setSpeed(speed === 0.5 ? 1 : 0.5)}
        >
          {speed}×
        </button>
        <button
          aria-label="Jump to turn"
          onClick={() => stop(firstPhase(id, current))}
        >
          <StepForward size={14} />
          Turn
        </button>
        {change && (
          <button
            aria-label="Compare previous rep"
            aria-pressed={show}
            onClick={() => {
              stop(Math.min(t, duration(current)));
              toggle(!show);
            }}
          >
            <Layers2 size={15} />
            Rep {previous!.number}
          </button>
        )}
      </div>
      {change && show ? (
        <div className="rep-compare">
          <b>{change.label}</b>
          <span>
            <em>{change.before}</em> → <strong>{change.after}</strong>
          </span>
        </div>
      ) : (
        <div className="rep-compare">
          <b>{moves[id].name}</b>
          <span>{timeLabel(duration(current))}</span>
        </div>
      )}
      <div className="rep-caption">
        {prior
          ? "Drag the graph. Dashed lines show the previous rep at the same elapsed time."
          : previous && !change
            ? "Single rep. The previous rep or camera view couldn’t be matched."
            : "Drag the graph to inspect the motion."}{" "}
        {id === 0 ? "Hip" : id === 1 ? "Shoulder" : "Wrist"} trail ·{" "}
        {illustration ? "Guide animation" : "On device, no video saved"}.
      </div>
    </>
  );
}

export function ReplayReview({
  attempts,
  illustration = false,
}: {
  attempts: Trial[];
  illustration?: boolean;
}) {
  const available = attempts.flatMap((t, i) => (t.metrics?.replay ? [i] : []));
  const [selected, setSelected] = useState<number>();
  if (!available.length) return null;
  const index =
    selected !== undefined && available.includes(selected)
      ? selected
      : available.at(-1)!;
  const trial = attempts[index];
  return (
    <section
      className="replay-review"
      aria-label={illustration ? "Illustrated comparison" : "Rep replay"}
    >
      <div className="rep-head">
        <b>
          <ScanLine size={16} />
          {illustration ? "Illustration" : "Rep replay"}
        </b>
        {!illustration && available.length > 1 ? (
          <select
            aria-label="Rep to replay"
            value={index}
            onChange={(e) => setSelected(Number(e.target.value))}
          >
            {available.map((i) => (
              <option key={i} value={i}>
                Set {attempts[i].set} · Rep {attempts[i].number}
              </option>
            ))}
          </select>
        ) : (
          <span>
            {illustration
              ? "No camera"
              : "Set " + trial.set + " · Rep " + trial.number}
          </span>
        )}
      </div>
      <Player
        key={index + ":" + trial.id}
        previous={attempts[index - 1]}
        trial={trial}
        illustration={illustration}
      />
    </section>
  );
}
