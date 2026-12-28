import { useEffect, useMemo, useState } from "react";
import { Layers2, Pause, Play, ScanLine, StepForward } from "lucide-react";
import { moves, htmlLang, type Lang } from "./domain";
import {
  cueFrames,
  reviewAt,
  pathDetails,
  type PathReview,
  type CueReview,
} from "./cueEvidence";
import { pathExplanation } from "./pathExplanation";
import { liftCue } from "./liftCues";
import { trainerComparison } from "./trainer";
import { trainerCopy } from "./trainerCopy";
import { localizedExplanation } from "./cueExplanations";
import {
  angleLabel,
  markerLabel,
  familyOf,
  lowerFirst,
  links as measuredLinks,
} from "./movementProfiles";
import {
  evidenceFor,
  phaseBounds,
  phaseTime,
  reliableClock,
  matchedSample,
} from "./replayAlignment";
import { anchorJoint } from "./repReplay";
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
// filling gaps with a predicted skeleton.
function at(clip: Replay, t: number) {
  return clip.frames.findLast((p) => p.ms <= t) ?? clip.frames[0];
}
function phase(id: number, r: RepMetrics, ms: number) {
  const down = lowerFirst(id);
  const start = firstPhase(id, r);
  if (ms >= duration(r)) return "Finish";
  if (ms === start) return "Turn";
  if (ms < start)
    return down ? "Lower" : familyOf(id) === "pulldown" ? "Pull" : "Lift";
  if (ms < start + r.holdMs) return "Hold";
  return down ? "Lift" : familyOf(id) === "pulldown" ? "Return" : "Lower";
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
  const root = anchorJoint(id, j);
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
    (["pushup", "raise"].includes(familyOf(id)) ? 258 : 275) / Math.max(w, 1),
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
const inCrop = (id: number, k: number) => lowerFirst(id) || k < 25;
function Pose({
  clip,
  project,
  id,
  frame,
  ghost = false,
  compact = false,
  comparisonMark = false,
  highlight,
}: {
  clip: Replay;
  project: ReturnType<typeof scene>;
  id: number;
  frame: ReplayFrame;
  ghost?: boolean;
  compact?: boolean;
  comparisonMark?: boolean;
  highlight?: [number, number][];
}) {
  const joint = clip.joint;
  const active = measuredLinks(id, joint);
  const pivot = active[1];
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
      {!compact && (
        <path
          d={line}
          stroke="currentColor"
          fill="none"
          strokeDasharray={ghost ? "2 6" : "1 4"}
          strokeWidth="1.8"
          opacity=".65"
        />
      )}
      {!ghost && !compact && (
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
      {highlight?.map(
        ([a, b]) =>
          points[a] &&
          points[b] && (
            <line
              className={
                compact
                  ? "cue-segment"
                  : comparisonMark
                    ? "cue-reference"
                    : "rep-evidence-line"
              }
              key={a + "to" + b}
              x1={points[a].x}
              y1={points[a].y}
              x2={points[b].x}
              y2={points[b].y}
              stroke={
                comparisonMark && !ghost
                  ? "var(--accent)"
                  : "var(--observation)"
              }
              strokeDasharray={ghost ? "5 6" : undefined}
              strokeWidth={compact ? "9" : "6"}
            />
          ),
      )}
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
      {center && !ghost && !compact && (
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
  id,
  current,
  previous,
  aligned,
  sample,
  limit,
  elapsed,
  evidence,
}: {
  id: number;
  current: RepMetrics;
  previous?: RepMetrics;
  aligned: boolean;
  sample?: ReplayFrame;
  limit: number;
  elapsed: number;
  evidence: ReturnType<typeof evidenceFor>;
}) {
  const x = (ms: number) => 4 + (392 * ms) / limit,
    y = (f: ReplayFrame) => 56 - (f.degrees * 52) / 180;
  const [, turn, exit] = phaseBounds(id, current);
  function series(r: RepMetrics, ghost = false) {
    const f = ghost
      ? sample
      : elapsed <= duration(r)
        ? at(r.replay!, elapsed)
        : undefined;
    const clock = (t: number) =>
      ghost && aligned ? phaseTime(id, r, current, t) : t;
    const position = f && clock(f.ms);
    let path = "",
      last: number | undefined;
    const [, a, b] = phaseBounds(id, r);
    for (const point of r.replay!.frames) {
      const ms = clock(point.ms);
      if (ms === undefined) {
        last = undefined;
        continue;
      }
      // Break the line instead of stretching a missing hold into a plateau.
      const skip =
        last === undefined ||
        (ghost &&
          aligned &&
          (a === b) !== (turn === exit) &&
          last <= a &&
          point.ms > a);
      path += (skip ? "M" : "L") + x(ms).toFixed(2) + "," + y(point).toFixed(2);
      last = point.ms;
    }
    return (
      <g className={ghost ? "earlier-pose" : "current-pose"}>
        <path
          d={path}
          stroke="currentColor"
          fill="none"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
          strokeDasharray={ghost ? "4 4" : undefined}
        />
        {f && position !== undefined && (
          <circle
            cx={x(position)}
            cy={y(f)}
            r="4"
            stroke="#101310"
            strokeWidth="1.4"
            fill="currentColor"
          />
        )}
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
      {evidence && (
        <rect
          className="rep-evidence-window"
          x={x(evidence.startMs)}
          y="0"
          width={x(evidence.endMs) - x(evidence.startMs)}
          height="60"
          fill="var(--observation)"
          fillOpacity=".2"
        />
      )}
      {Array.from(new Set([turn, exit])).map((t) => (
        <path
          key={t}
          d={"M" + x(t) + " 0V60"}
          stroke="#f5fff550"
          strokeDasharray="2 4"
        />
      ))}
      <path
        d={"M" + x(elapsed) + " 0V60"}
        stroke="#ffffff80"
        strokeWidth="1.4"
      />
      {previous && series(previous, true)}
      {series(current)}
    </svg>
  );
}

function Player({
  pathCue,
  initialMs,
  guide,
  trial,
  previous,
  illustration,
}: {
  trial: Trial;
  previous?: Trial;
  illustration: boolean;
  guide: boolean;
  pathCue: boolean;
  initialMs?: number;
}) {
  const { id, number } = trial;
  const current = trial.metrics!,
    clip = current.replay!;
  const change = guide
    ? compareReps(previous, trial)
    : (trainerComparison(previous, trial) ?? compareReps(previous, trial));
  const [show, toggle] = useState(!!change);
  const prior = change && show ? previous!.metrics!.replay : undefined;
  const other = prior ? previous!.metrics : undefined;
  const [byPhase, setByPhase] = useState(true);
  const canAlign = !!other && reliableClock(current) && reliableClock(other);
  const aligned = canAlign && byPhase;
  const limit =
    other && !aligned
      ? Math.max(duration(current), duration(other))
      : duration(current);
  const evidence = useMemo(
    () => (guide || pathCue ? undefined : evidenceFor(id, current)),
    [id, current, guide, pathCue],
  );
  const [ms, seek] = useState(
    () => initialMs ?? evidence?.frame.ms ?? firstPhase(id, current),
  );
  const [playing, play] = useState(false);
  const [speed, setSpeed] = useState(0.5);
  const t = Math.min(ms, limit);
  const frame = at(clip, t);
  const active =
    evidence &&
    t >= evidence.startMs &&
    t <= evidence.endMs &&
    frame.ms >= evidence.startMs;
  const paired = other && matchedSample(id, current, other, t, aligned);
  const priorEvidence = useMemo(
    () =>
      aligned && change?.mechanics?.state === "improved" && other
        ? evidenceFor(id, other)
        : undefined,
    [change?.mechanics?.state, aligned, id, other],
  );
  const matchedCue =
    priorEvidence &&
    paired &&
    paired.ms >= priorEvidence.startMs &&
    paired.ms <= priorEvidence.endMs &&
    priorEvidence.segments.every(([a, b]) => frame.points[a] && frame.points[b])
      ? priorEvidence.segments
      : undefined;
  const missingHold =
    aligned &&
    other &&
    !other.holdMs &&
    t > firstPhase(id, current) &&
    t < firstPhase(id, current) + current.holdMs;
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
  const joint = angleLabel(id);
  return (
    <>
      {canAlign && (
        <div role="group" aria-label="Compare reps by" className="rep-clock">
          <button
            aria-pressed={aligned}
            onClick={() => {
              stop(Math.min(t, duration(current)));
              setByPhase(true);
            }}
          >
            Match phases
          </button>
          <button
            aria-pressed={!aligned}
            onClick={() => {
              stop(t);
              setByPhase(false);
            }}
          >
            Elapsed time
          </button>
        </div>
      )}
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
            (t <= duration(current)
              ? frame.degrees + " degrees. "
              : "finished. ") +
            (paired
              ? "Dashed outline shows the previous rep at " +
                timeLabel(paired.ms) +
                "."
              : "") +
            (active
              ? " Highlight shows " + evidence.label + "."
              : matchedCue
                ? " Amber marks the earlier cue and lime shows the same joints on this rep."
                : "")
          }
        >
          {prior && paired && (
            <Pose
              id={id}
              clip={prior}
              frame={paired}
              project={project}
              ghost
              highlight={matchedCue}
              comparisonMark
            />
          )}
          {t <= duration(current) && (
            <Pose
              id={id}
              clip={clip}
              frame={frame}
              project={project}
              highlight={active ? evidence.segments : matchedCue}
              comparisonMark={!active && !!matchedCue}
            />
          )}
        </svg>
        <div className="rep-current">
          <span>
            Rep {number} · {phase(id, current, t)}
          </span>
          <b>{t <= duration(current) ? frame.degrees + "°" : "—"}</b>
          <small>
            {joint} · {timeLabel(frame.ms)}
          </small>
        </div>
        {prior && (
          <div className="rep-prior">
            <span>Rep {previous!.number}</span>
            {paired ? (
              <>
                <b>{paired.degrees}°</b>
                <small>
                  {phase(id, other!, paired.ms)} · {timeLabel(paired.ms)}
                </small>
              </>
            ) : (
              <small>
                {missingHold
                  ? "No hold recorded"
                  : t > duration(other!) && !aligned
                    ? "Finished"
                    : "No matching frame"}
              </small>
            )}
          </div>
        )}
        <div className="rep-cursor">
          {timeLabel(t)} / {timeLabel(limit)}
        </div>
      </div>
      <div className="rep-graph">
        <Graph
          id={id}
          current={current}
          previous={other}
          aligned={aligned}
          sample={paired}
          limit={limit}
          elapsed={t}
          evidence={evidence}
        />
        <input
          aria-label="Replay time"
          aria-valuetext={
            timeLabel(t) +
            (t <= duration(current)
              ? ", " + frame.degrees + " degrees"
              : ", selected rep finished")
          }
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
      {evidence && (
        <button
          className="rep-evidence"
          data-active={!!active}
          onClick={() => stop(evidence.frame.ms)}
          aria-label={
            "Show " + evidence.label + " at " + timeLabel(evidence.frame.ms)
          }
        >
          <span>
            <b>
              {evidence.label} · {evidence.degrees}°
            </b>
            <small>
              Sustained from {timeLabel(evidence.startMs)} to{" "}
              {timeLabel(evidence.endMs)}
            </small>
          </span>
          <strong>
            <ScanLine size={15} />
            Show
          </strong>
        </button>
      )}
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
          ? aligned
            ? "Dashed lines match progress through each phase. Times show the original frames."
            : "Dashed lines show the previous rep at the same elapsed time."
          : previous && !change
            ? "Single rep. The previous rep or camera view couldn’t be matched."
            : "Drag the graph to inspect the motion."}{" "}
        {markerLabel(id)} trail ·{" "}
        {illustration ? "Guide animation" : "On device, no video saved"}.
      </div>
    </>
  );
}

// A cue identifies a sustained interval on an actual camera rep. Use one
// shared projection for the two small views and no interpolated joints.
export function CuePanel({
  review,
  lang,
  voice = false,
  selected,
  inspect,
}: {
  review: CueReview;
  lang: Lang;
  voice?: boolean;
  selected?: Trial;
  inspect?: (trial: Trial, time: number) => void;
}) {
  const { cue, next, status, key } = review;
  const frames = useMemo(() => cueFrames(review), [review]);
  const { observed, paired } = frames ?? {};
  const original = cue.metrics!;
  const metric = original.biomechanics!;
  const project = useMemo(
    () =>
      voice && observed
        ? scene(
            cue.id,
            original.replay!,
            paired ? next?.metrics?.replay : undefined,
            true,
          )
        : undefined,
    [voice, cue, next, observed, paired, original],
  );
  const result =
    status === "improved"
      ? "Improved"
      : status === "unavailable"
        ? "Can't compare"
        : status === "inconclusive"
          ? "No clear improvement"
          : "Next rep pending";
  function moment(trial: Trial, frame?: ReplayFrame) {
    const first = trial === cue;
    const label = (first ? "Cue" : "Next") + " · Rep " + trial.number;
    const value = trial.metrics!.biomechanics!.degrees;
    const body = (
      <>
        <span>{label}</span>
        <strong>{value}°</strong>
        {voice && project && frame && observed && (
          <svg
            viewBox="0 0 394 238"
            aria-label={label + ", " + timeLabel(frame.ms)}
            role="img"
          >
            <Pose
              id={cue.id}
              clip={trial.metrics!.replay!}
              frame={frame}
              project={project}
              highlight={observed.segments}
              compact
            />
          </svg>
        )}
        <small>
          {frame
            ? phase(cue.id, trial.metrics!, frame.ms) +
              " · " +
              timeLabel(frame.ms)
            : first
              ? "No clear frame"
              : "No phase match"}
        </small>
      </>
    );
    return inspect && frame ? (
      <button
        className="cue-moment"
        data-first={first}
        aria-pressed={trial === selected}
        aria-label={"Inspect " + label + " at " + timeLabel(frame.ms)}
        onClick={() => inspect(trial, frame.ms)}
      >
        {body}
      </button>
    ) : (
      <div className="cue-moment" data-first={first}>
        {body}
      </div>
    );
  }
  const two = next && status !== "unavailable";
  return (
    <section
      className={"cue-panel" + (voice ? " voice-replay replay-review" : "")}
      aria-label="Coaching evidence"
      data-outcome={status}
    >
      <div className="cue-title">
        <b>{metric.label}</b>
        <span>{result}</span>
      </div>
      <div className="cue-pair">
        {moment(cue, observed?.frame)}
        {two && moment(next, paired)}
      </div>
      <div className="cue-source">
        {status === "unavailable"
          ? "The next rep or camera view couldn’t be matched."
          : !observed
            ? "The measurement is available, but no clear frame supports a highlight."
            : "Reps " +
              (cue.number - 1) +
              " and " +
              cue.number +
              " triggered the cue. Rep " +
              cue.number +
              " held the change from " +
              timeLabel(observed.startMs) +
              " to " +
              timeLabel(observed.endMs) +
              "."}
        {paired && " Frames match by phase."}
      </div>
      {!voice && (
        <details className="cue-why">
          <summary>Why this cue?</summary>
          <strong lang={htmlLang(lang)}>“{trainerCopy(lang).fix[key]}”</strong>
          <p lang={htmlLang(lang)}>{localizedExplanation(lang, key, "why")}</p>
          {status === "improved" && (
            <b lang={htmlLang(lang)}>{trainerCopy(lang).better[key]}</b>
          )}
        </details>
      )}
    </section>
  );
}

export function ReplayReview({
  attempts,
  illustration = false,
  cueDemo = false,
  lang = "en-IN",
}: {
  attempts: Trial[];
  illustration?: boolean;
  cueDemo?: boolean;
  lang?: Lang;
}) {
  const available = attempts.flatMap((t, i) => (t.metrics?.replay ? [i] : []));
  const [selected, setSelected] = useState<{
    index: number;
    ms?: number;
    nonce: number;
    pinned?: number;
  }>();
  const pick = (index: number, ms?: number, pinned?: number) =>
    setSelected((old) => ({ index, ms, pinned, nonce: (old?.nonce ?? 0) + 1 }));
  if (!available.length) return null;
  const index =
    selected !== undefined && available.includes(selected.index)
      ? selected.index
      : available.at(-1)!;
  const trial = attempts[index];
  const guide = illustration && !cueDemo;
  const review = guide
    ? undefined
    : reviewAt(attempts, index, selected?.pinned);
  const path = review && "path" in review ? review : undefined;
  const frames = review && "key" in review ? cueFrames(review) : undefined;
  const start =
    review && (trial === review.cue ? frames?.observed.frame : frames?.paired);
  return (
    <section
      className="replay-review"
      aria-label={illustration ? "Illustrated comparison" : "Rep replay"}
    >
      <div className="rep-head">
        <b>
          <ScanLine size={16} />
          {cueDemo
            ? "Cue preview"
            : illustration
              ? "Illustration"
              : "Rep replay"}
        </b>
        {!illustration && available.length > 1 ? (
          <select
            aria-label="Rep to replay"
            value={index}
            onChange={(e) => pick(Number(e.target.value))}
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
              ? cueDemo
                ? "Simulated · No camera"
                : "No camera"
              : "Set " + trial.set + " · Rep " + trial.number}
          </span>
        )}
      </div>
      {path && (
        <section
          className="cue-panel"
          aria-label="Coaching evidence"
          data-outcome={path.status}
        >
          <div className="cue-title">
            <b>
              Rep {path.cue.number} · {pathDetails(path).label}
            </b>
            {path.change && (
              <span>
                {path.change.label} · {path.change.before} → {path.change.after}
              </span>
            )}
          </div>
          <details className="cue-why">
            <summary>Why this cue?</summary>
            <p lang={htmlLang(lang)}>{pathExplanation(lang, path.path)}</p>
            <strong lang={htmlLang(lang)}>{liftCue(lang, path.path)}</strong>
          </details>
          {path.status === "unavailable" && (
            <div className="cue-source">
              The next rep or camera view couldn’t be matched.
            </div>
          )}
          <button
            className="link"
            onClick={() =>
              pick(
                attempts.indexOf(path.cue),
                pathDetails(path).from,
                attempts.indexOf(path.cue),
              )
            }
          >
            Show cue on rep {path.cue.number}
          </button>
        </section>
      )}
      {review && "key" in review && (
        <CuePanel
          lang={lang}
          review={review}
          selected={trial}
          inspect={(row, ms) =>
            pick(attempts.indexOf(row), ms, attempts.indexOf(review.cue))
          }
        />
      )}
      <Player
        key={index + ":" + trial.id + ":" + selected?.nonce}
        pathCue={path?.cue === trial}
        initialMs={
          selected?.index === index && selected.ms !== undefined
            ? selected.ms
            : start?.ms
        }
        guide={guide}
        previous={attempts[index - 1]}
        trial={trial}
        illustration={illustration}
      />
    </section>
  );
}

// Voice check-ins show only the current set's latest eligible camera rep.
// Play once, then hold on its measured interval or turn. The spoken reply
// and listening window retain their own deadline and cancellation rules.
export function SpokenReplay({
  trial,
  path,
}: {
  trial: Trial;
  path?: PathReview;
}) {
  const { id, number } = trial;
  const metrics = trial.metrics!,
    clip = metrics.replay!;
  const evidence = useMemo(
    () => (path ? undefined : evidenceFor(id, metrics)),
    [id, metrics, path],
  );
  const span = path && pathDetails(path);
  const focus = span
    ? Math.round((span.from + span.to) / 2)
    : (evidence?.frame.ms ?? firstPhase(id, metrics));
  const [time, seek] = useState(focus);
  const project = useMemo(() => scene(id, clip, undefined, true), [id, clip]);
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduced.matches || document.hidden) return;
    let handle = 0;
    const start = performance.now();
    function advance(now: number) {
      if (
        document.hidden ||
        reduced.matches ||
        now - start >= duration(metrics)
      ) {
        seek(focus);
        return;
      }
      seek(Math.round(now - start));
      handle = window.requestAnimationFrame(advance);
    }
    handle = window.requestAnimationFrame(advance);
    return () => cancelAnimationFrame(handle);
  }, [focus, metrics]);
  const frame = at(clip, time);
  const active =
    evidence && frame.ms >= evidence.startMs && frame.ms <= evidence.endMs;
  return (
    <section
      className="replay-review voice-replay"
      aria-label={path ? "Cue replay" : "Last rep replay"}
    >
      <div className="rep-stage">
        <svg
          viewBox="0 0 394 238"
          className="rep-vector"
          role="img"
          aria-label={
            moves[id].name + " · Rep " + number + " · On-device replay"
          }
        >
          <Pose
            id={id}
            clip={clip}
            frame={frame}
            project={project}
            highlight={active ? evidence.segments : undefined}
          />
        </svg>
        <div className="rep-current">
          <span>Rep {number}</span>
          <b>{frame.degrees}°</b>
          <small>{angleLabel(id)}</small>
        </div>
        <div className="rep-cursor">{timeLabel(frame.ms)}</div>
      </div>
      {span && (
        <div className="voice-observation">
          {span.label}
          {path?.change && (
            <div>
              {path.change.label} · Rep {number} → {path.next?.number} ·{" "}
              {path.change.before} → {path.change.after}
            </div>
          )}
        </div>
      )}
      {evidence && (
        <div className="voice-observation">
          {evidence.label} · {evidence.degrees}° sustained
        </div>
      )}
    </section>
  );
}
