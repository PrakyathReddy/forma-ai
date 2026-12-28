import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  ArrowDown,
  Box,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleStop,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ScanLine,
  Search,
  Volume2,
  X,
} from "lucide-react";
import { htmlLang, languages, maxPlanItems, moves, type Lang } from "./domain";
import { measuresForm } from "./formMetrics";
import { Study3D } from "./Study3D.tsx";
import { apiPost, speakAndWait } from "./voice";
import {
  audioGuide,
  libraryFile,
  matches,
  parseCatalogue,
  type Catalogue,
  type Entry,
} from "./libraryData";
import { openScene } from "./libraryScene";
import { ProfileInfo } from "./cameraPicker";
import "./library.css";

type Props = {
  lang: Lang;
  onAdd: (id: number) => void;
  onStudy: (id: number) => void;
  planned: number[];
};

const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

function Demonstration({
  entry,
  book,
  compact = false,
}: {
  entry: Entry;
  book: Catalogue;
  compact?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [retry, reload] = useState(0);
  const [angle, turn] = useState(0),
    [position, seek] = useState(0.38);
  const [playing, play] = useState(
    () => !matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [visible, show] = useState(true),
    [slow, half] = useState(false);
  const [wrong, compare] = useState(false),
    [target, select] = useState(0);
  const drag = useRef<{ id: number; x: number; at: number } | null>(null);
  const scene = useRef<Awaited<ReturnType<typeof openScene>> | null>(null);
  const ready = state === "ready";
  useEffect(() => {
    const el = canvas.current!;
    const c = new AbortController();
    const fail = () => {
      if (!c.signal.aborted) {
        setState("failed");
        play(false);
      }
    };
    el.addEventListener("webglcontextlost", fail);
    const observer = new IntersectionObserver(([v]) => show(v.isIntersecting));
    observer.observe(el);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const stop = () => {
      if (reduced.matches) play(false);
    };
    reduced.addEventListener("change", stop);
    openScene(el, book, entry.id, c.signal)
      .then((model) => {
        if (c.signal.aborted) {
          model.dispose();
          return;
        }
        scene.current = model;
        setState("ready");
      })
      .catch(fail);
    return () => {
      c.abort();
      observer.disconnect();
      el.removeEventListener("webglcontextlost", fail);
      reduced.removeEventListener("change", stop);
      scene.current?.dispose();
      scene.current = null;
    };
  }, [retry, book, entry]);
  useEffect(() => {
    if (!ready) return;
    const draw = () => scene.current?.draw(position, angle, wrong, target);
    draw();
    if (visible && playing) return;
    const obs = new ResizeObserver(draw);
    obs.observe(canvas.current!);
    return () => obs.disconnect();
  }, [angle, position, ready, target, wrong, visible, playing]);
  useEffect(() => {
    if (!ready || !playing || !visible) return;
    let last = 0,
      frame = 0;
    const advance = (t: number) => {
      frame = requestAnimationFrame(advance);
      if (!last) last = t;
      if (t - last < 31) return;
      const elapsed = Math.min(t - last, 80);
      last = t;
      if (!document.hidden)
        seek((p) => (p + elapsed / (entry.seconds * (slow ? 2000 : 1000))) % 1);
    };
    frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  }, [ready, playing, visible, slow, entry]);

  return (
    <div className="study-model">
      <div className="study-stage">
        <canvas
          role="slider"
          key={retry}
          ref={canvas}
          tabIndex={ready ? 0 : -1}
          aria-label="Rotate 3D model"
          aria-valuemin={-180}
          aria-valuemax={180}
          aria-valuenow={Math.round(angle)}
          onKeyDown={(e) => {
            const steps: Record<string, number> = {
              ArrowLeft: -15,
              ArrowDown: -15,
              ArrowRight: 15,
              ArrowUp: 15,
            };
            if (steps[e.key]) turn(wrap(angle + steps[e.key]));
            else if (e.key === "Home") turn(-180);
            else if (e.key === "End") turn(180);
            else return;
            e.preventDefault();
          }}
          onPointerDown={(e) => {
            if (!e.isPrimary || !ready) return;
            drag.current = { id: e.pointerId, x: e.clientX, at: angle };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (d && d.id === e.pointerId)
              turn(
                wrap(
                  d.at -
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
            <span className="study-tag">Drag to rotate</span>
            <button
              className="study-turn left"
              aria-label="Turn model left"
              onClick={() => turn(wrap(angle - 30))}
            >
              <ChevronLeft size={19} />
            </button>
            <button
              className="study-turn right"
              aria-label="Turn model right"
              onClick={() => turn(wrap(angle + 30))}
            >
              <ChevronRight size={19} />
            </button>
            <button
              className="study-reset"
              aria-label="Reset 3D view"
              onClick={() => {
                turn(0);
                select(0);
              }}
            >
              <RotateCcw size={16} />
            </button>
          </>
        ) : (
          <div role="status" className="study-message">
            {state === "loading" ? (
              "Loading illustration…"
            ) : (
              <>
                3D unavailable in this browser.
                <button
                  onClick={() => {
                    setState("loading");
                    reload(retry + 1);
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
        <div className="study-play">
          <button
            className="study-play-btn"
            aria-label={playing ? "Pause 3D guide" : "Play 3D guide"}
            onClick={() => play(!playing)}
          >
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <input
            type="range"
            min={0}
            max={1000}
            aria-label="3D movement cycle"
            value={Math.round(position * 1000)}
            aria-valuetext={Math.round(position * 100) + " percent"}
            onPointerDown={() => play(false)}
            onChange={(e) => {
              play(false);
              seek(e.currentTarget.valueAsNumber / 1000);
            }}
            style={{
              backgroundImage:
                "linear-gradient(to right,#d3fa58 " +
                position * 100 +
                "%,#4d574e " +
                position * 100 +
                "%)",
            }}
          />
          <button
            className="study-speed"
            aria-label="Half speed"
            aria-pressed={slow}
            onClick={() => half(!slow)}
          >
            {slow ? "0.5×" : "1×"}
          </button>
        </div>
      )}
      {!compact && (
        <div className="study-lessons">
          <div role="group" aria-label="Compare form" className="study-compare">
            {["Reference", "Common mistake"].map((text, i) => (
              <button
                key={text}
                aria-pressed={!!i === wrong}
                onClick={() => {
                  compare(!!i);
                  select(0);
                }}
              >
                {text}
              </button>
            ))}
          </div>
          <div className="study-tip">
            <div className="study-muscles">
              {wrong ? (
                <span className="study-marker">{entry.region}</span>
              ) : (
                entry.muscles.map((m, i) => (
                  <button
                    key={m}
                    aria-pressed={target === i + 1}
                    onClick={() => select(target === i + 1 ? 0 : i + 1)}
                  >
                    {m}
                  </button>
                ))
              )}
            </div>
            <div aria-live="polite">
              {wrong
                ? entry.error + "."
                : entry.camera !== undefined
                  ? moves[entry.camera].tip
                  : "Watch the " +
                    entry.region +
                    " through one cycle. Compare the same point in the common mistake."}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Narration({ entry, lang }: { entry: Entry; lang: Lang }) {
  const [speaking, say] = useState(false),
    [translated, setText] = useState("");
  const [failure, fail] = useState<"audio" | "translation" | null>(null);
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  const source = audioGuide(entry, lang);
  const translate = entry.camera === undefined && lang !== "en-IN";
  async function listen() {
    if (current.current) {
      current.current.abort();
      return;
    }
    const c = (current.current = new AbortController());
    fail(null);
    say(true);
    let line = translated || source;
    let waiting = translate && !translated;
    let timer: number | undefined;
    try {
      if (waiting) {
        const timeout = new AbortController();
        timer = window.setTimeout(() => timeout.abort(), 27000);
        const request = await apiPost({
          kind: "illustration",
          name: entry.name,
          mistake: entry.error,
          lang,
        });
        c.signal.throwIfAborted();
        const response = await fetch("/api/preview", {
          ...request,
          signal: AbortSignal.any([c.signal, timeout.signal]),
        });
        if (!response.ok) throw Error("Translation unavailable");
        const { text } = await response.json();
        c.signal.throwIfAborted();
        if (typeof text !== "string" || !text.trim() || text.length > 650)
          throw Error("Invalid translation");
        waiting = false;
        line = text.trim();
        setText(line);
      }
      await speakAndWait(line, lang, c.signal);
    } catch {
      if (!c.signal.aborted) fail(waiting ? "translation" : "audio");
    } finally {
      window.clearTimeout(timer);
      if (current.current === c) {
        current.current = null;
        say(false);
      }
    }
  }
  return (
    <>
      <button
        className="atlas-audio"
        onClick={() => void listen()}
        aria-pressed={speaking}
      >
        {speaking ? <CircleStop size={17} /> : <Volume2 size={17} />}
        {speaking ? "Stop" : "Listen"} ·{" "}
        <span lang={htmlLang(lang)}>{languages[lang]}</span>
      </button>
      {(translated || failure || (translate && speaking)) && (
        <p role="status">
          {failure === "translation"
            ? "Translation unavailable. "
            : failure === "audio"
              ? "Audio unavailable. "
              : ""}
          {translated ? (
            <span lang={htmlLang(lang)}>{translated}</span>
          ) : failure ? (
            <span lang={translate ? "en" : htmlLang(lang)}>{source}</span>
          ) : (
            "Translating…"
          )}
        </p>
      )}
    </>
  );
}
function Details({
  entry,
  book,
  lang,
  onAdd,
  onStudy,
  planned,
}: Props & { book: Catalogue; entry: Entry }) {
  const id = entry.camera;
  const added = id !== undefined && planned.includes(id);
  const full = planned.length >= maxPlanItems;
  return (
    <>
      <div className="atlas-detail-head">
        <div>
          <span className="atlas-kind">
            {id === undefined ? <Box size={15} /> : <ScanLine size={15} />}
            {id === undefined
              ? "Study only"
              : measuresForm(id)
                ? "Camera · Reps and form"
                : "Camera · Reps"}
          </span>
          <h2>{entry.name}</h2>
          <small>{entry.equipment.join(" · ")}</small>
        </div>
        <Narration entry={entry} lang={lang} key={lang} />
      </div>
      {id === 3 ? (
        <Study3D id={3} />
      ) : (
        <Demonstration entry={entry} book={book} />
      )}
      {id === undefined ? (
        <p className="atlas-note">
          Illustration only. This exercise has no live tracking or workout
          logging.
        </p>
      ) : (
        <>
          <ProfileInfo id={id} />
          <div className="atlas-actions">
            <button className="secondary" onClick={() => onStudy(id)}>
              <ScanLine size={17} />
              Camera guide
            </button>
            <button
              className="primary"
              disabled={added || full}
              onClick={() => onAdd(id)}
            >
              {added ? <Check size={17} /> : !full && <Plus size={17} />}
              {added ? "In your plan" : full ? "Plan full" : "Add to plan"}
            </button>
          </div>
          {full && !added && (
            <p className="atlas-note">
              Your plan has {maxPlanItems} exercises. Remove one in Edit plan to
              add another.
            </p>
          )}
        </>
      )}
    </>
  );
}

function Filters({
  label,
  options,
  value,
  change,
}: {
  label: string;
  options: string[];
  value: string;
  change: (s: string) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => change(e.currentTarget.value)}
    >
      <option value="">All {label.toLowerCase()}</option>
      {options.map((o) => (
        <option key={o}>{o}</option>
      ))}
    </select>
  );
}
function reveal(element: RefObject<HTMLElement | null>) {
  element.current?.scrollIntoView({ block: "start" });
  element.current?.focus({ preventScroll: true });
}

function Browser({ book, ...props }: Props & { book: Catalogue }) {
  const [request, search] = useState(""),
    [muscle, focus] = useState(""),
    [gear, equip] = useState(""),
    [camera, limit] = useState(false);
  const [selected, select] = useState(""),
    [n, show] = useState(24);
  const viewer = useRef<HTMLElement>(null),
    list = useRef<HTMLElement>(null);
  const options = useMemo(() => {
    const all = (k: "muscles" | "equipment") =>
      [...new Set(book.entries.flatMap((e) => e[k]))].sort();
    return { muscles: all("muscles"), gear: all("equipment") };
  }, [book]);
  const results = useMemo(() => {
    const matchesRequest = book.entries.filter((e) =>
      matches(e, request, muscle, gear, camera),
    );
    // Prefer an exact name over an exercise that only contains the words.
    const query = request.trim().toLowerCase();
    if (!query) return matchesRequest;
    const exact = matchesRequest.findIndex(
      (e) => e.name.toLowerCase() === query || e.id === query,
    );
    if (exact > 0) matchesRequest.unshift(...matchesRequest.splice(exact, 1));
    return matchesRequest;
  }, [book, request, muscle, gear, camera]);
  const active = results.find((e) => e.id === selected) ?? results[0];
  const reset = () => {
    select("");
    show(24);
    list.current?.scrollTo(0, 0);
  };
  function clear() {
    reset();
    search("");
    focus("");
    equip("");
    limit(false);
  }
  return (
    <main className="atlas" aria-label="3D exercise library">
      <div className="atlas-filters">
        <div className="atlas-search">
          <Search size={19} />
          <input
            aria-label="Search exercises"
            placeholder="Search movements or muscles"
            type="search"
            value={request}
            onChange={(e) => {
              reset();
              search(e.currentTarget.value);
            }}
          />
        </div>
        <Filters
          label="Muscles"
          options={options.muscles}
          value={muscle}
          change={(m) => {
            reset();
            focus(m);
          }}
        />
        <Filters
          label="Equipment"
          options={options.gear}
          value={gear}
          change={(g) => {
            reset();
            equip(g);
          }}
        />
        <button
          className="atlas-track"
          aria-pressed={camera}
          onClick={() => {
            reset();
            limit(!camera);
          }}
        >
          <ScanLine size={17} />
          Camera ready
        </button>
      </div>
      <div className="atlas-count">
        <span role="status">
          {results.length} of {book.entries.length} exercises
        </span>
        {active && (
          <button className="atlas-jump" onClick={() => reveal(list)}>
            Browse
            <ArrowDown size={15} />
          </button>
        )}
        {(muscle || gear || request || camera) && (
          <button onClick={clear}>
            Clear
            <X size={15} />
          </button>
        )}
      </div>
      {active ? (
        <div className="atlas-spread">
          <section
            ref={list}
            tabIndex={-1}
            aria-label="Matching exercises"
            className="atlas-results"
          >
            {results.slice(0, n).map((entry) => (
              <button
                key={entry.id}
                aria-current={entry === active ? "true" : undefined}
                onClick={() => {
                  select(entry.id);
                  if (matchMedia("(max-width: 760px)").matches) reveal(viewer);
                }}
              >
                {entry.camera === undefined ? (
                  <Box size={18} />
                ) : (
                  <ScanLine size={19} />
                )}
                <span>
                  <strong>{entry.name}</strong>
                  <small>
                    {entry.muscles[0]} · {entry.equipment[0]}
                  </small>
                </span>
                <ChevronRight size={17} />
              </button>
            ))}
            {n < results.length && (
              <button className="atlas-more" onClick={() => show(n + 24)}>
                Show more exercises
              </button>
            )}
          </section>
          <section
            className="atlas-detail"
            ref={viewer}
            tabIndex={-1}
            aria-label="Selected exercise"
          >
            <Details key={active.id} entry={active} book={book} {...props} />
          </section>
        </div>
      ) : (
        <div className="atlas-empty">
          No exercises match. <button onClick={clear}>Reset filters</button>
        </div>
      )}
      <p className="atlas-note">
        Highlights illustrate target areas. Actual muscle activity may vary.{" "}
        <a href="/library/LICENSE.txt" target="_blank" rel="noreferrer">
          Illustration credits
        </a>
      </p>
    </main>
  );
}

function useLibrary() {
  const [book, set] = useState<Catalogue>(),
    [error, fail] = useState(false),
    [retry, refresh] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    libraryFile("catalog", c.signal)
      .then(parseCatalogue)
      .then((b) => {
        if (!c.signal.aborted) set(b);
      })
      .catch(() => {
        if (!c.signal.aborted) fail(true);
      });
    return () => c.abort();
  }, [retry]);
  const pending = (
    <div className="atlas-empty" role="status">
      {error ? (
        <>
          Couldn’t load the library.{" "}
          <button
            onClick={() => {
              fail(false);
              refresh(retry + 1);
            }}
          >
            Try again
          </button>
        </>
      ) : (
        "Loading exercises…"
      )}
    </div>
  );
  return { book, pending };
}

export function ExerciseLibrary(props: Props) {
  const { book, pending } = useLibrary();
  return book ? <Browser book={book} {...props} /> : pending;
}

export function VariantGuide({
  id,
  compact,
}: {
  id: number;
  compact?: boolean;
}) {
  const { book, pending } = useLibrary();
  const entry = book?.entries.find((e) => e.camera === id);
  if (!book)
    return (
      <>
        {pending}
        {!compact && <p>{moves[id].tip}</p>}
      </>
    );
  if (!entry)
    return <p role="status">Illustration unavailable. {moves[id].tip}</p>;
  return (
    <Demonstration key={entry.id} entry={entry} book={book} compact={compact} />
  );
}
