import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import { moves } from "./domain";
import { studies } from "./study3d";
import { figure } from "./study3d/geometry";
import { renderer } from "./study3d/renderer";
import "./study3d/style.css";

async function asset(name: string, signal: AbortSignal) {
  const response = await fetch("/study3d/" + name + ".bin", { signal });
  if (!response.ok) throw new Error("3D model unavailable");
  return response.arrayBuffer();
}
const normalized = (angle: number) =>
  ((((angle + 180) % 360) + 360) % 360) - 180;

export function Study3D({ id }: { id: number }) {
  return <StudyPlayer key={id} id={id} />;
}
function StudyPlayer({ id }: { id: number }) {
  const study = studies[id];
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<ReturnType<typeof renderer> | null>(null);
  const drag = useRef<{ pointer: number; x: number; angle: number } | null>(
    null,
  );
  const [angle, turn] = useState(study.angle);
  const [mistake, compare] = useState(false);
  const [focus, select] = useState(0);
  function emphasize(i: number) {
    const target = study.muscles[i];
    const angles: Record<string, number> = {
      Glutes: -142,
      Quads: -24,
      Chest: -32,
      Triceps: -104,
      Calves: -150,
      "Hip flexors": -17,
      "Side delts": -65,
      "Front delts": -15,
      Biceps: -40,
      Forearms: -60,
      Lats: -135,
      "Upper back": -165,
    };
    const enabled = focus !== i + 1;
    select(enabled ? i + 1 : 0);
    turn(enabled ? (angles[target] ?? study.angle) : study.angle);
  }
  const [time, seek] = useState(id === 3 || id === 4 ? 0.25 : 0.44);
  const [slow, setSlow] = useState(false);
  const [playing, play] = useState(
    () => !matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [visible, show] = useState(true);
  const [state, change] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, retry] = useState(0);

  useEffect(() => {
    const c = canvas.current!;
    const controller = new AbortController();
    const { signal } = controller;
    const failed = () => {
      if (!signal.aborted) {
        play(false);
        change("error");
      }
    };
    c.addEventListener("webglcontextlost", failed);
    Promise.all([asset("body", signal), asset(study.name, signal)])
      .then(([body, clip]) => {
        if (signal.aborted) return;
        view.current = renderer(c, id, figure(id, body, clip));
        change("ready");
      })
      .catch(failed);
    const visibility = new IntersectionObserver(([entry]) =>
      show(entry.isIntersecting),
    );
    visibility.observe(c);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const stop = () => {
      if (reduced.matches) play(false);
    };
    reduced.addEventListener("change", stop);
    return () => {
      controller.abort();
      visibility.disconnect();
      reduced.removeEventListener("change", stop);
      c.removeEventListener("webglcontextlost", failed);
      view.current?.dispose();
      view.current = null;
    };
  }, [id, study, attempt]);
  useLayoutEffect(() => {
    if (state !== "ready") return;
    const draw = () => view.current?.draw(time, angle, mistake, focus);
    draw();
    if (playing && visible) return;
    const size = new ResizeObserver(draw);
    size.observe(canvas.current!);
    return () => size.disconnect();
  }, [state, playing, visible, time, mistake, angle, focus]);
  useEffect(() => {
    if (state !== "ready" || !playing || !visible) return;
    let previous = 0,
      frame = 0;
    const advance = (now: number) => {
      frame = requestAnimationFrame(advance);
      if (!previous) previous = now;
      const dt = now - previous;
      if (dt < 32) return;
      previous = now;
      if (!document.hidden)
        seek(
          (t) =>
            (t + Math.min(dt, 80) / (study.seconds * (slow ? 2000 : 1000))) % 1,
        );
    };
    frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  }, [state, playing, visible, slow, study]);
  const ready = state === "ready";
  return (
    <section
      className="study-model"
      aria-label={moves[id].name + " 3D illustration"}
    >
      <div className="study-stage">
        <canvas
          key={attempt}
          ref={canvas}
          role="slider"
          aria-label="Rotate 3D model"
          aria-valuenow={Math.round(angle)}
          aria-valuemin={-180}
          aria-valuemax={180}
          aria-valuetext={
            Math.abs(Math.round(angle)) +
            " degrees " +
            (angle < 0 ? "left" : "right")
          }
          tabIndex={ready ? 0 : -1}
          onKeyDown={(e) => {
            const directions: Record<string, number> = {
              ArrowLeft: -15,
              ArrowDown: -15,
              ArrowUp: 15,
              ArrowRight: 15,
            };
            if (e.key === "Home") turn(-180);
            else if (e.key === "End") turn(180);
            else if (directions[e.key])
              turn(normalized(angle + directions[e.key]));
            else return;
            e.preventDefault();
          }}
          onPointerDown={(e) => {
            if (!ready || !e.isPrimary) return;
            drag.current = { pointer: e.pointerId, x: e.clientX, angle };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (d && d.pointer === e.pointerId)
              turn(
                normalized(
                  d.angle -
                    ((e.clientX - d.x) * 300) / e.currentTarget.clientWidth,
                ),
              );
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
        />
        {ready ? (
          <>
            <span className="study-tag">Illustration · Drag to rotate</span>
            <button
              className="study-reset"
              aria-label="Reset 3D view"
              onClick={() => {
                select(0);
                turn(study.angle);
              }}
            >
              <RotateCcw size={16} />
            </button>
            <button
              className="study-turn left"
              aria-label="Turn model left"
              onClick={() => turn(normalized(angle - 30))}
            >
              <ChevronLeft size={20} />
            </button>
            <button
              className="study-turn right"
              aria-label="Turn model right"
              onClick={() => turn(normalized(angle + 30))}
            >
              <ChevronRight size={20} />
            </button>
          </>
        ) : (
          <div role="status" className="study-message">
            {state === "loading" ? (
              "Loading illustration…"
            ) : (
              <>
                3D unavailable. You can still use the joint guide.
                <button
                  onClick={() => {
                    change("loading");
                    retry(attempt + 1);
                  }}
                >
                  Try again
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {ready && (
        <>
          <div className="study-play">
            <button
              className="study-play-btn"
              aria-label={playing ? "Pause 3D guide" : "Play 3D guide"}
              onClick={() => play(!playing)}
            >
              {playing ? (
                <Pause size={15} fill="currentColor" />
              ) : (
                <Play size={15} fill="currentColor" />
              )}
            </button>
            <input
              type="range"
              aria-label="3D movement cycle"
              min="0"
              max="1000"
              value={Math.round(time * 1000)}
              aria-valuetext={Math.round(time * 100) + " percent"}
              onPointerDown={() => play(false)}
              onChange={(e) => {
                play(false);
                seek(e.currentTarget.valueAsNumber / 1000);
              }}
              style={{
                backgroundImage:
                  "linear-gradient(to right,#d3fa58 " +
                  time * 100 +
                  "%,#4d574e " +
                  time * 100 +
                  "%)",
              }}
            />
            <button
              className="study-speed"
              aria-label="Half speed"
              title="Toggle half speed"
              aria-pressed={slow}
              onClick={() => setSlow(!slow)}
            >
              {slow ? "0.5×" : "1×"}
            </button>
          </div>
          <div className="study-lessons">
            <div
              className="study-compare"
              role="group"
              aria-label="Compare form"
            >
              {[false, true].map((wrong) => (
                <button
                  key={String(wrong)}
                  aria-pressed={mistake === wrong}
                  onClick={() => {
                    compare(wrong);
                    select(0);
                  }}
                >
                  {wrong ? "Common mistake" : "Reference"}
                </button>
              ))}
            </div>
            <div className="study-tip">
              <div className="study-muscles">
                {mistake ? (
                  <span className="study-marker">{study.site}</span>
                ) : (
                  study.muscles.map((m, i) => (
                    <button
                      key={m}
                      title={"Isolate " + m}
                      aria-pressed={focus === i + 1}
                      onClick={() => emphasize(i)}
                    >
                      {m}
                    </button>
                  ))
                )}
              </div>
              <div aria-live="polite">
                {mistake ? study.contrast : study.reference}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
