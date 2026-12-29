import { useRef, useState, useEffect } from "react";
import "./repOrbit.css";

type Result = "clean" | "hand" | "count";
export function useRepOrbit() {
  const ring = useRef<HTMLDivElement>(null);
  const serial = useRef(0);
  const [pulse, setPulse] = useState<{ kind: Result; key: number }>();
  useEffect(() => {
    if (!pulse) return;
    const timer = setTimeout(() => setPulse(undefined), 650);
    return () => clearTimeout(timer);
  }, [pulse]);
  // Camera frames only update the SVG. Never schedule a workout render per frame.
  function progress(value: number) {
    const node = ring.current;
    if (!node) return;
    const offset = String(100 - Math.round(value));
    // A fast next rep takes priority over the previous check mark.
    if (pulse && value > 12 && value < 90) setPulse(undefined);
    if (node.dataset.gap === offset) return;
    node.dataset.gap = offset;
    node.style.setProperty("--gap", offset);
  }
  function finish(kind: Result) {
    setPulse({ kind, key: ++serial.current });
  }
  function view(active: boolean) {
    if (!active && !pulse) return null;
    return (
      <div
        className="rep-orbit"
        aria-hidden="true"
        ref={ring}
        data-result={pulse?.kind}
      >
        <svg
          viewBox="0 0 64 64"
          fill="none"
          strokeLinecap="round"
          strokeWidth="4"
        >
          <circle cx="32" cy="32" r="26" stroke="#ffffff30" />
          <circle
            className="orbit-sweep"
            cx="32"
            cy="32"
            r="26"
            pathLength="100"
            strokeDasharray="100"
            transform="rotate(-90 32 32)"
            stroke="currentColor"
          />
          {pulse && (
            <g key={pulse.key}>
              {pulse.kind === "count" ? (
                <circle cx="32" cy="32" r="4" fill="white" />
              ) : (
                <>
                  <circle
                    className="orbit-wave"
                    cx="32"
                    cy="32"
                    r="26"
                    stroke="currentColor"
                    strokeWidth="2"
                  />
                  <path
                    className="orbit-check"
                    d="M22 32l7 7 14-15"
                    pathLength="1"
                    strokeDasharray="1"
                    stroke="currentColor"
                    strokeLinejoin="round"
                  />
                </>
              )}
            </g>
          )}
        </svg>
      </div>
    );
  }
  return { progress, finish, view };
}
