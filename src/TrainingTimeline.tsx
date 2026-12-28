import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ProgressDay } from "./progress";

export type Metric = "reps" | "seconds" | "sets";
export const quantities = { reps: "Reps", seconds: "Time", sets: "Sets" };
export const number = (n: number) => n.toLocaleString("en-US");
export function duration(seconds: number) {
  if (seconds < 60) return seconds + "s";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60)
    return minutes + "m" + (seconds % 60 ? " " + (seconds % 60) + "s" : "");
  return Math.floor(minutes / 60) + "h " + (minutes % 60) + "m";
}
const date = (ordinal: number) => new Date(ordinal * 86400000);
const makeFormat = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    ...options,
  });
  return (day: number) => formatter.format(date(day));
};
const dayName = makeFormat({ weekday: "short" });
const month = makeFormat({ month: "short" });
const short = makeFormat({ month: "short", day: "numeric" });
export const dateLabel = makeFormat({
  month: "short",
  day: "numeric",
  year: "numeric",
});
export const fullDay = makeFormat({
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
});
const describe = (d: ProgressDay) =>
  fullDay(d.day) +
  ", " +
  (d.sessions
    ? [
        d.sessions + " session" + (d.sessions === 1 ? "" : "s"),
        d.reps + (d.reps === 1 ? " rep" : " reps"),
        duration(d.seconds),
        d.sets + (d.sets === 1 ? " set" : " sets"),
      ].join(", ")
    : "No workouts");
const weekday = (day: number) => (day + 3) % 7;
const clamp = (i: number, last: number) => Math.max(0, Math.min(last, i));

type Props = {
  days: ProgressDay[];
  metric: Metric;
  index: number;
  select: (n: number) => void;
};
function Dots({
  days,
  metric,
  w,
  max,
}: {
  days: ProgressDay[];
  metric: Metric;
  w: number;
  max: number;
}) {
  const uid = useId();
  const points = useMemo(
    () =>
      days.flatMap((d, i) =>
        d.sessions
          ? [
              {
                x: (i / (days.length - 1)) * w,
                y: 176 - (160 * d[metric]) / max,
                radius:
                  (w < 540 ? 0.77 : 1) *
                  (days.length === 365 ? 1 : 1.45) *
                  (2.25 + Math.sqrt(d[metric] / max) * 3.1),
              },
            ]
          : [],
      ),
    [days, metric, w, max],
  );
  return (
    <svg
      aria-hidden="true"
      width="100%"
      height="192"
      style={{ overflow: "visible" }}
    >
      <defs>
        <radialGradient id={uid}>
          <stop stopColor="#dfffff" />
          <stop offset=".09" stopColor="#68faff" stopOpacity=".94" />
          <stop offset=".26" stopColor="#25dfff" stopOpacity=".46" />
          <stop offset=".56" stopColor="#00b3f3" stopOpacity=".135" />
          <stop offset="1" stopColor="#00aaff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="glow-wash">
        {points.map(({ x, y, radius }, i) => (
          <circle
            key={i}
            cx={x}
            cy={y}
            fill={"url(#" + uid + ")"}
            r={radius * 5.9}
          />
        ))}
      </g>
      {points.map(({ x, y, radius }, i) => (
        <circle
          key={i}
          cx={x}
          cy={y}
          fill="#d9ffff"
          stroke="#53edff"
          strokeWidth=".8"
          r={radius * 0.69}
        />
      ))}
    </svg>
  );
}

function axisCeiling(max: number, metric: Metric) {
  if (metric === "seconds") return Math.max(120, Math.ceil(max / 120) * 120);
  const unit = max > 100 ? 50 : max > 20 ? 10 : 2;
  return Math.max(unit, Math.ceil(max / unit) * unit);
}
function LightPlot({ days, index, select, metric }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const [w, width] = useState(0);
  const [hover, setHover] = useState(false);
  const last = days.length - 1;
  const active = days[index];
  const ids = useMemo(
    () => days.flatMap((d, i) => (d.sessions ? [i] : [])),
    [days],
  );
  const max = axisCeiling(Math.max(...days.map((d) => d[metric])), metric);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      width(entry.contentRect.width),
    );
    observer.observe(track.current!);
    return () => observer.disconnect();
  }, []);
  const at = (event: PointerEvent<HTMLDivElement>) => {
    if (!w || !ids.length) return;
    const x =
      ((event.clientX - event.currentTarget.getBoundingClientRect().left) / w) *
      last;
    const i = ids.reduce((a, b) => (Math.abs(a - x) < Math.abs(b - x) ? a : b));
    select(i);
  };
  const key = (event: KeyboardEvent) => {
    const dir = event.key;
    let i;
    if (dir === "ArrowLeft" || dir === "ArrowDown")
      i = ids.findLast((n) => n < index) ?? ids[0];
    else if (dir === "ArrowRight" || dir === "ArrowUp")
      i = ids.find((n) => n > index) ?? ids.at(-1);
    else if (dir === "Home") i = ids[0];
    else if (dir === "End") i = ids.at(-1);
    if (i !== undefined) {
      event.preventDefault();
      select(i);
    }
  };
  const before = ids.findLast((n) => n < index),
    after = ids.find((n) => n > index);
  const ticks = w < 470 ? 3 : w < 720 ? 5 : 9;
  const x = (index / last) * 100,
    y = 176 - (160 * active[metric]) / max;
  const unit = metric === "seconds" ? "min" : quantities[metric].toLowerCase();
  return (
    <>
      <div className="light-field">
        <div
          ref={track}
          role="slider"
          aria-label="Training day"
          tabIndex={0}
          aria-valuemin={1}
          aria-valuemax={days.length}
          aria-valuenow={index + 1}
          aria-valuetext={describe(active)}
          onKeyDown={key}
          className="light-track"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            at(e);
          }}
          onPointerMove={(e) => {
            if (e.pointerType === "mouse" || e.buttons) {
              setHover(true);
              at(e);
            }
          }}
          onPointerLeave={() => setHover(false)}
        >
          {[0, 0.5, 1].map((frac) => (
            <div
              key={frac}
              style={{ top: 176 - 160 * frac }}
              className="light-grid"
            >
              <span>
                {number((max * frac) / (metric === "seconds" ? 60 : 1))}
                {frac === 1 && <small>{unit}</small>}
              </span>
            </div>
          ))}
          {Array.from({ length: ticks }, (_, i) => {
            const frac = i / (ticks - 1);
            return (
              <span
                className="light-date"
                key={i}
                style={{
                  left: frac * 100 + "%",
                  transform: "translateX(" + -100 * frac + "%)",
                }}
              >
                {short(days[Math.round(frac * last)].day)}
              </span>
            );
          })}
          <Dots
            key={metric + days[0].day}
            days={days}
            metric={metric}
            w={w}
            max={max}
          />
          {ids.length > 0 && (
            <div className="day-cursor" style={{ left: x + "%" }}>
              {!!active.sessions && (
                <span className="light-pin" style={{ top: y }} />
              )}
              {hover && !!active.sessions && w > 360 && (
                <div
                  className={"readout" + (x > 54 ? " at-end" : "")}
                  style={{ top: clamp(y - 36, 104) }}
                >
                  {short(active.day)}
                  <b>
                    {metric === "seconds"
                      ? duration(active.seconds)
                      : number(active[metric]) + " " + unit}
                  </b>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="pick-line" aria-label="Selected day">
        <button
          aria-label="Previous training day"
          disabled={before === undefined}
          onClick={() => before !== undefined && select(before)}
        >
          <ChevronLeft size={17} />
        </button>
        <div aria-live="polite" aria-atomic="true">
          <strong>{fullDay(active.day)}</strong>
          <span>
            {active.sessions
              ? (active.sessions === 1
                  ? active.logs[0].title
                  : active.sessions + " sessions") +
                " · " +
                number(active.reps) +
                (active.reps === 1 ? " rep · " : " reps · ") +
                duration(active.seconds) +
                " · " +
                active.sets +
                (active.sets === 1 ? " set" : " sets")
              : "No recorded workouts"}
          </span>
        </div>
        <button
          aria-label="Next training day"
          disabled={after === undefined}
          onClick={() => after !== undefined && select(after)}
        >
          <ChevronRight size={17} />
        </button>
      </div>
    </>
  );
}

const fills = ["#212b30", "#1e575b", "#107682", "#1bbac4", "#81f8f4"];
function Calendar({ days, metric, index, select }: Props) {
  const compact = days.length === 28;
  const offset = compact ? 0 : weekday(days[0].day);
  const cols = Math.ceil((days.length + offset) / 7);
  const max = Math.max(1, ...days.map((d) => d[metric]));
  const strip = useRef<HTMLDivElement>(null);
  const colsAt = (i: number) => Math.floor((i + offset) / 7);
  useEffect(() => {
    const el = strip.current!;
    const item = el.querySelector<HTMLElement>(".calendar-cell.picked");
    if (!item) return;
    const x = item.offsetLeft - el.scrollLeft;
    if (x < 0 || x + item.offsetWidth > el.clientWidth)
      el.scrollLeft = item.offsetLeft - el.clientWidth / 2;
  }, [index, days]);
  function handleKey(event: KeyboardEvent<HTMLButtonElement>) {
    const across = compact ? 1 : 7,
      vertical = compact ? 7 : 1;
    const target = (
      {
        ArrowUp: index - vertical,
        ArrowDown: index + vertical,
        ArrowLeft: index - across,
        ArrowRight: index + across,
        Home: 0,
        End: days.length - 1,
      } as Record<string, number>
    )[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const i = clamp(target, days.length - 1);
    select(i);
    strip.current
      ?.querySelectorAll<HTMLButtonElement>(".calendar-cell")
      [i].focus({ preventScroll: true });
  }
  return (
    <div className="calendar-block">
      <div className="calendar-heading">
        <h3>Training calendar</h3>
        <div className="volume-key">
          Less{" "}
          {fills.map((c) => (
            <i key={c} style={{ background: c }} />
          ))}{" "}
          More
        </div>
      </div>
      <div
        className={
          "calendar-rail" +
          (compact ? " four-week" : cols < 20 ? " quarter" : "")
        }
        style={{ "--columns": cols } as CSSProperties}
      >
        {!compact && (
          <div className="weekdays">
            {["Mon", "", "Wed", "", "Fri", "", "Sun"].map((s, i) => (
              <span key={i}>{s}</span>
            ))}
          </div>
        )}
        <div className="calendar-scroll" ref={strip}>
          <div
            className="calendar-matrix"
            role="group"
            aria-label="Calendar. Use arrow keys to explore days."
          >
            {days.map((d, i) => {
              const col = colsAt(i);
              const newMonth = date(d.day).getUTCDate() === 1;
              const label =
                cols < 20
                  ? i === 0 || (weekday(d.day) === 0 && col % 3 === 0)
                  : newMonth || (i === 0 && date(d.day).getUTCDate() <= 14);
              const dayLabel = date(d.day).getUTCDate();
              const n = d[metric]
                ? 1 + Math.min(3, Math.floor((4 * d[metric]) / max))
                : 0;
              return (
                <div
                  key={d.day}
                  style={{
                    gridColumn: (compact ? i % 7 : col) + 1,
                    gridRow: (compact ? col : weekday(d.day)) + 2,
                  }}
                  className="calendar-bin"
                >
                  {compact && i < 7 && (
                    <span style={{ top: -20 }}>{dayName(d.day)}</span>
                  )}
                  {!compact && label && col < cols - 1 && (
                    <span
                      style={{
                        top:
                          "calc(-1 * (" +
                          weekday(d.day) +
                          " * (var(--cell) + var(--gap)) + 21px))",
                      }}
                    >
                      {cols < 20 ? short(d.day) : month(d.day)}
                    </span>
                  )}
                  <button
                    title={describe(d)}
                    aria-label={describe(d)}
                    className={"calendar-cell" + (index === i ? " picked" : "")}
                    tabIndex={index === i ? 0 : -1}
                    aria-pressed={index === i}
                    style={{
                      backgroundColor: fills[n],
                      color: n >= 3 ? "#081719" : "#eefbff",
                    }}
                    onKeyDown={handleKey}
                    onClick={() => select(i)}
                  >
                    {cols < 20 ? dayLabel : null}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
export function TrainingTimeline(props: Props) {
  return (
    <>
      <LightPlot {...props} />
      <Calendar {...props} />
    </>
  );
}
