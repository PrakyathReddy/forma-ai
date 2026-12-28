import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Rotate3d, RotateCcw } from "lucide-react";
import { moves } from "./domain";
import { loadLabel } from "./progression";
import type { Log } from "./memory";
import { dateLabel, number } from "./TrainingTimeline";
import {
  areas,
  exerciseAreas,
  muscleHistory,
  muscleValues,
  normalizeRotation,
  type MuscleMode,
} from "./muscleStudioData";
import { loadBody, muscleRenderer } from "./muscleStudioModel";
import "./muscleStudio.css";

const modes: MuscleMode[] = ["Volume", "Recovery", "Balance", "Quality"];
const days = (n: number) => number(n) + (n === 1 ? " day" : " days");
const qualityName = ({
  id,
  side,
  kg,
}: {
  id: number;
  side?: string;
  kg?: number;
}) =>
  [
    moves[id].name,
    side ?? "Side unknown",
    kg === undefined ? "Load unknown" : loadLabel(kg),
  ].join(" · ");

function Body({
  values,
  active,
  pick,
  facing,
  legend,
}: {
  values: (number | null)[];
  active: number[];
  pick: (i: number) => void;
  facing: { angle: number };
  legend: [string, string];
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const model = useRef<ReturnType<typeof muscleRenderer> | null>(null);
  const drag = useRef<{
    pointer: number;
    x: number;
    y: number;
    start: number;
    moved: boolean;
  } | null>(null);
  const frame = useRef(0);
  const [angle, rotate] = useState(facing.angle);
  const currentAngle = useRef(angle);
  const [status, change] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const c = canvas.current!;
    const controller = new AbortController();
    const { signal } = controller;
    const failed = () => {
      if (!signal.aborted) change("error");
    };
    c.addEventListener("webglcontextlost", failed);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || signal.aborted) return;
        observer.disconnect();
        loadBody(signal)
          .then((data) => {
            if (signal.aborted) return;
            model.current = muscleRenderer(c, data);
            change("ready");
          })
          .catch(failed);
      },
      { rootMargin: "240px" },
    );
    observer.observe(c);
    return () => {
      controller.abort();
      observer.disconnect();
      c.removeEventListener("webglcontextlost", failed);
      model.current?.dispose();
      model.current = null;
      drag.current = null;
    };
  }, [attempt]);
  useLayoutEffect(() => {
    if (status === "ready") model.current?.shade(values, active);
  }, [status, values, active]);
  useLayoutEffect(() => {
    if (status !== "ready") return;
    currentAngle.current = angle;
    model.current?.draw(angle);
  }, [status, angle, values, active]);
  useLayoutEffect(() => {
    if (status !== "ready") return;
    const resize = new ResizeObserver(() =>
      model.current?.draw(currentAngle.current),
    );
    resize.observe(canvas.current!);
    return () => resize.disconnect();
  }, [status]);
  function turn(to: number) {
    cancelAnimationFrame(frame.current);
    const distance = normalizeRotation(to - angle);
    if (
      Math.abs(distance) < 1 ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      rotate(to);
      return;
    }
    const start = performance.now();
    function spin(time: number) {
      const t = Math.max(0, Math.min(1, (time - start) / 325));
      rotate(
        t === 1 ? to : normalizeRotation(angle + distance * (1 - (1 - t) ** 3)),
      );
      if (t < 1) frame.current = requestAnimationFrame(spin);
    }
    frame.current = requestAnimationFrame(spin);
  }
  useEffect(() => {
    turn(facing.angle);
    return () => cancelAnimationFrame(frame.current);
  }, [facing]);
  const ready = status === "ready";
  return (
    <div className="ms-figure">
      <div className="ms-stage">
        <canvas
          ref={canvas}
          key={attempt}
          role="slider"
          aria-label="Rotate muscle map"
          aria-valuemin={-180}
          aria-valuemax={180}
          aria-valuenow={Math.round(angle)}
          aria-valuetext={
            Math.abs(Math.round(angle)) +
            " degrees " +
            (angle < 0 ? "left" : "right")
          }
          aria-disabled={!ready}
          tabIndex={ready ? 0 : -1}
          onKeyDown={(event) => {
            const dir: Record<string, number> = {
              ArrowLeft: -15,
              ArrowDown: -15,
              ArrowUp: 15,
              ArrowRight: 15,
            };
            if (event.key === "Home") turn(-180);
            else if (event.key === "End") turn(180);
            else if (dir[event.key])
              turn(normalizeRotation(angle + dir[event.key]));
            else return;
            event.preventDefault();
          }}
          onPointerDown={(event) => {
            if (!ready || !event.isPrimary || event.button !== 0) return;
            cancelAnimationFrame(frame.current);
            drag.current = {
              pointer: event.pointerId,
              x: event.clientX,
              y: event.clientY,
              start: angle,
              moved: false,
            };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const d = drag.current;
            if (!d || d.pointer !== event.pointerId) return;
            const dx = event.clientX - d.x;
            if (!d.moved && Math.hypot(dx, event.clientY - d.y) < 5) return;
            d.moved = true;
            rotate(
              normalizeRotation(
                d.start - (dx * 330) / event.currentTarget.clientWidth,
              ),
            );
          }}
          onPointerUp={(event) => {
            const d = drag.current;
            if (d?.pointer === event.pointerId && !d.moved) {
              const i =
                model.current?.select(event.clientX, event.clientY) ?? -1;
              if (i >= 0 && areas[i]) pick(i);
            }
            drag.current = null;
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
        />
        {ready ? (
          <>
            <button
              className="ms-left"
              aria-label="Turn muscle map left"
              onClick={() => turn(normalizeRotation(angle - 45))}
            >
              <ChevronLeft size={19} />
            </button>
            <button
              className="ms-right"
              aria-label="Turn muscle map right"
              onClick={() => turn(normalizeRotation(angle + 45))}
            >
              <ChevronRight size={19} />
            </button>
            <button
              className="ms-reset"
              aria-label="Reset muscle map rotation"
              onClick={() => turn(0)}
            >
              <RotateCcw size={15} />
            </button>
            <small>
              <Rotate3d size={16} /> Drag to rotate
            </small>
          </>
        ) : (
          <div className="ms-status" role="status">
            {status === "loading" ? (
              "Loading 3D map…"
            ) : (
              <>
                3D is unavailable. You can still explore the list.
                <button
                  onClick={() => {
                    change("loading");
                    retry((n) => n + 1);
                  }}
                >
                  Retry 3D
                </button>
              </>
            )}
          </div>
        )}
      </div>
      <div className="ms-legend">
        {legend[0]}
        <i />
        {legend[1]}
      </div>
    </div>
  );
}

export function MuscleStudio({ logs, today }: { logs: Log[]; today: number }) {
  const [mode, view] = useState<MuscleMode>("Volume");
  const [spacing, interval] = useState(2);
  const history = useMemo(() => muscleHistory(logs, today), [logs, today]);
  const { groups, quality, unknown } = history;
  const [selected, choose] = useState(() =>
    groups.reduce((top, g, i) => (g.reps > groups[top].reps ? i : top), 0),
  );
  const [chosenScore, selectQuality] = useState("");
  const qualityIndex = Math.max(
    0,
    quality.findIndex((row) => qualityName(row) === chosenScore),
  );
  const g = groups[selected];
  const q = quality[qualityIndex];
  const isQuality = mode === "Quality";
  const active = isQuality ? (q ? exerciseAreas[q.id] : []) : [selected];
  const [facing, face] = useState({ angle: g.turn });
  const values = muscleValues(history, mode, spacing, qualityIndex);
  const visibleScore = isQuality ? q?.id : undefined;
  useEffect(() => {
    if (visibleScore !== undefined)
      face({ angle: areas[exerciseAreas[visibleScore][0]].turn });
  }, [visibleScore]);
  function focus(i: number) {
    choose(i);
    face({ angle: areas[i].turn });
  }
  function score(i: number) {
    selectQuality(qualityName(quality[i]));
    if (q?.id === quality[i].id)
      face({ angle: areas[exerciseAreas[q.id][0]].turn });
  }
  function inspect(i: number) {
    if (!isQuality) focus(i);
    else if (q && exerciseAreas[q.id].includes(i))
      face({ angle: areas[i].turn });
    else {
      const j = quality.findIndex((x) => exerciseAreas[x.id].includes(i));
      if (j >= 0) score(j);
    }
  }
  const legend: Record<MuscleMode, [string, string]> = {
    Volume: ["Fewer reps", "Most reps"],
    Recovery: ["Same day", days(spacing) + "+"],
    Balance: ["Fewer days", "Every day"],
    Quality: ["0", "100 points"],
  };
  const detail: Record<MuscleMode, string> = {
    Volume:
      "One rep can target several areas. Shading compares rep counts. Muscle activity isn’t measured.",
    Recovery:
      "Days since the last logged exercise at the end of this period. Your chosen interval is a timing guide. Actual recovery varies.",
    Balance:
      "Each area counts once per training day with an exercise breakdown, even across multiple sessions.",
    Quality:
      "Shading marks exercise targets. Control averages use the same movement, camera side and logged load. At least 3 scored reps and 80% coverage per set are required. Unknown loads may differ.",
  };
  const heading = () => {
    if (mode === "Balance" && history.days)
      return g.days.size + " / " + days(history.days);
    if (!g.reps) return "—";
    if (mode === "Recovery") return days(g.gap!);
    return number(g.reps) + (g.reps === 1 ? " rep" : " reps");
  };
  const value = (i: number) => {
    const item = groups[i];
    if (!item.reps) return mode === "Balance" && history.days ? "0d" : "—";
    return mode === "Volume"
      ? number(item.reps)
      : mode === "Balance"
        ? item.days.size + "d"
        : item.gap + "d";
  };
  return (
    <section
      className="progress-panel muscle-explorer"
      aria-label="3D muscle map"
    >
      <div className="ms-head">
        <h2>Muscle map</h2>
        <div className="ms-tabs" role="group" aria-label="Muscle map views">
          {modes.map((m) => (
            <button
              key={m}
              aria-pressed={m === mode}
              onClick={() => {
                view(m);
                if (m !== "Quality") focus(selected);
              }}
            >
              {m}
            </button>
          ))}
        </div>
      </div>
      <div className="ms-body">
        <Body
          values={values}
          active={active}
          facing={facing}
          pick={inspect}
          legend={legend[mode]}
        />
        <div className="ms-info">
          <div className="ms-readout" aria-live="polite">
            {isQuality ? (
              q ? (
                <>
                  <h3>
                    {qualityName(q)}{" "}
                    <b>
                      {q.score}
                      <small> / 100</small>
                    </b>
                  </h3>
                  <p>
                    {number(q.n)} scored reps · {number(q.sets)} qualifying{" "}
                    {q.sets === 1 ? "set" : "sets"} ·{" "}
                    {active.map((i) => areas[i].name).join(" + ")}
                  </p>
                </>
              ) : (
                <>
                  <h3>No qualifying sets</h3>
                  <p>
                    Turn on Movement history in Settings and record a supported
                    exercise with the camera. Manual reps have no control score.
                  </p>
                </>
              )
            ) : (
              <>
                <h3>
                  {g.name} <b>{heading()}</b>
                </h3>
                <p>
                  {!g.reps
                    ? "No reps recorded for this area in the selected period."
                    : mode === "Recovery"
                      ? "Last logged on " +
                        dateLabel(g.lastDay!) +
                        ". " +
                        Math.min(spacing, g.gap!) +
                        " of " +
                        days(spacing) +
                        " elapsed."
                      : [...g.exercises]
                          .map(([id, n]) => moves[id].name + " × " + number(n))
                          .join(" · ")}
                </p>
                {mode === "Volume" && g.loadedReps > 0 && (
                  <p>
                    {number(Math.round(g.volumeKg * 100) / 100)} kg total across{" "}
                    {number(g.loadedReps)} loaded{" "}
                    {g.loadedReps === 1 ? "rep" : "reps"}
                  </p>
                )}
              </>
            )}
          </div>
          {mode === "Recovery" && (
            <label className="ms-interval">
              Recovery interval
              <select
                value={spacing}
                onChange={(e) => interval(Number(e.target.value))}
              >
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <option key={n} value={n}>
                    {days(n)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {isQuality ? (
            quality.length > 0 && (
              <div
                className="ms-list ms-quality"
                role="group"
                aria-label="Scored exercises"
              >
                {quality.map((item, i) => (
                  <button
                    key={qualityName(item)}
                    aria-pressed={q === item}
                    onClick={() => score(i)}
                  >
                    <span>{qualityName(item)}</span>
                    <b>{item.score} / 100</b>
                    <i style={{ width: item.score + "%" }} />
                  </button>
                ))}
              </div>
            )
          ) : (
            <div className="ms-list" role="group" aria-label="Muscle areas">
              {groups.map((item, i) => (
                <button
                  key={item.name}
                  aria-pressed={selected === i}
                  onClick={() => focus(i)}
                >
                  <span>{item.name}</span>
                  <b>{value(i)}</b>
                  <i style={{ width: 100 * (values[i] ?? 0) + "%" }} />
                </button>
              ))}
            </div>
          )}
          <p className="ms-note">
            {detail[mode]}{" "}
            {unknown > 0 && (
              <>
                {number(unknown)} {unknown === 1 ? "rep has" : "reps have"} no
                exercise detail.
              </>
            )}
          </p>
        </div>
      </div>
    </section>
  );
}
