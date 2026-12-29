import {
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
  type CSSProperties,
} from "react";
import {
  changeView,
  fullFrame,
  type ZoomAction,
  type View,
} from "./cameraZoom";
import "./cameraZoom.css";
export type ZoomHandle = RefObject<((action: ZoomAction) => void) | null>;
export function useCameraZoom(id: number, hand: boolean, handle?: ZoomHandle) {
  const recent = useRef<{ at: number; subject?: View } | null>(null);
  const [view, update] = useState(fullFrame);
  const [expanded, expand] = useState(false);
  const [notice, notify] = useState("");
  const timer = useRef<number>(0);
  function apply(action: ZoomAction) {
    const frame = recent.current;
    const subject =
      frame && performance.now() - frame.at < 500 ? frame.subject : undefined;
    update((v) => changeView(v, action, subject));
    expand(false);
    window.clearTimeout(timer.current);
    notify(
      action === "fit" && !subject
        ? hand
          ? "Full view · Show your whole hand"
          : "Full view · Step back or center yourself"
        : action === "out" && view.scale === 1
          ? "Already at full view"
          : "",
    );
    timer.current = window.setTimeout(() => notify(""), 2500);
  }
  useLayoutEffect(() => {
    recent.current = null;
    update(fullFrame);
    expand(false);
    notify("");
    return () => window.clearTimeout(timer.current);
  }, [id]);
  useLayoutEffect(() => {
    if (handle) handle.current = apply;
    return () => {
      if (handle) handle.current = null;
    };
  });
  const style = {
    "--magnify": view.scale,
    "--pan-x": (view.x - 0.5) * view.scale,
    "--pan-y": (0.5 - view.y) * view.scale,
  } as CSSProperties;
  return {
    recent,
    style,
    controls: (
      <div
        className="camera-zoom"
        onKeyDown={(e) => {
          if (e.key === "Escape" && expanded) {
            e.stopPropagation();
            expand(false);
          }
        }}
        onBlur={(e) => {
          if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
            expand(false);
        }}
      >
        {notice && <output>{notice}</output>}
        {expanded && (
          <>
            <button
              type="button"
              aria-label="Reset zoom"
              onClick={() => apply("reset")}
            >
              1×
            </button>
            <button
              type="button"
              aria-label="Fit me in frame"
              onClick={() => apply("fit")}
            >
              Fit
            </button>
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => apply("out")}
            >
              −
            </button>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => apply("in")}
            >
              +
            </button>
          </>
        )}
        <button
          type="button"
          aria-expanded={expanded}
          aria-label="Camera zoom"
          title="Say zoom in, zoom out, fit me in frame or reset zoom"
          onClick={() => expand(!expanded)}
        >
          {expanded ? "×" : Number(view.scale.toFixed(2)) + "×"}
        </button>
      </div>
    ),
  };
}
