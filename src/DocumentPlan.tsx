import { useEffect, useRef, useState } from "react";
import { FileText, ScanLine } from "lucide-react";
import { languages, moves, type Lang, type Plan } from "./domain";
import { apiPost } from "./voice";
import {
  draftExercise,
  checkDraft,
  sharedRounds,
  type DraftExercise,
  type ReadExercise,
} from "./documentRows";
import "./documentPlan.css";

function wait(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, 4000);
    signal.addEventListener("abort", stop, { once: true });
  });
}

async function readDocument(file: File, lang: Lang, signal: AbortSignal) {
  const post = await apiPost(file);
  post.headers["Content-Type"] += "; lang=" + lang;
  const response = await fetch("/api/document", { ...post, signal });
  if (response.status === 400 || response.status === 422)
    throw Error(
      "Try a clearer image of one workout. If your PDF won’t open, use a screenshot.",
    );
  if (response.status !== 202)
    throw Error(
      "Document import is unavailable. You can still edit your plan manually.",
    );
  const { ticket } = await response.json();
  if (typeof ticket !== "string") throw Error();
  // Only the expiring receipt goes back to Forma. Never resubmit the file on
  // a poll timeout or a navigation away from the review.
  let failures = 0;
  for (let attempt = 0; attempt < 25; attempt++) {
    await wait(signal);
    const poll = await fetch("/api/document/status", {
      ...(await apiPost({ ticket })),
      signal: AbortSignal.any([signal, AbortSignal.timeout(22000)]),
    }).catch(() => null);
    signal.throwIfAborted();
    if (!poll || [429, 502, 503, 504].includes(poll.status)) {
      if (++failures > 2) throw Error();
      continue;
    }
    failures = 0;
    if (poll.status === 202) continue;
    if (poll.status === 422)
      throw Error(
        "No complete exercise list found. Try a clearer image of one workout.",
      );
    if (!poll.ok) throw Error();
    const { rows } = await poll.json();
    if (
      !Array.isArray(rows) ||
      !rows.length ||
      rows.length > 30 ||
      rows.some(
        (r) =>
          !r ||
          !["exercise", "sets", "reps", "load", "rest"].every(
            (k) => typeof r[k] === "string",
          ) ||
          !Array.isArray(r.uncertain) ||
          !r.uncertain.every((key: unknown) => typeof key === "string"),
      )
    )
      throw Error();
    return rows as ReadExercise[];
  }
  throw Error("Reading took too long. Your workout is unchanged.");
}

function Review({
  initial,
  apply,
  reset,
}: {
  initial: DraftExercise[];
  apply: (p: Plan) => void;
  reset: () => void;
}) {
  const [rows, edit] = useState(initial);
  const [rounds, setRounds] = useState(() => sharedRounds(initial));
  const [title, rename] = useState("Imported workout");
  const [checked, confirm] = useState(false);
  const { plan, error } = checkDraft(rows, rounds, title);
  const sourceRounds = sharedRounds(rows);
  const update = (i: number, change: Partial<DraftExercise>) => {
    confirm(false);
    edit(rows.map((r, index) => (index === i ? { ...r, ...change } : r)));
  };
  return (
    <>
      <p>
        Check each row against your sheet. Choose a camera exercise or uncheck
        the row to leave it out.
      </p>
      <label>
        Workout name
        <input
          maxLength={40}
          value={title}
          onChange={(e) => {
            rename(e.target.value);
            confirm(false);
          }}
        />
      </label>
      <label>
        Rounds for every exercise
        <select
          value={rounds}
          onChange={(e) => {
            setRounds(e.target.value);
            confirm(false);
          }}
        >
          <option value="">Choose rounds</option>
          {[1, 2, 3, 4].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      <small>
        Forma alternates exercises in order and rests 30 seconds between sets.
        Rest times on the sheet won’t change the timer.
      </small>
      {(!sourceRounds || rounds !== sourceRounds) && (
        <small className="doc-caution">
          Check your sets. Forma uses the same number of rounds for every
          included exercise.
        </small>
      )}
      {rows.map((r, i) => {
        const s = r.source;
        return (
          <div className="doc-entry" key={i}>
            <label className="doc-option">
              <input
                type="checkbox"
                checked={r.include}
                onChange={(e) => update(i, { include: e.target.checked })}
              />
              <strong>
                {i + 1}. {s.exercise || "Unclear exercise"}
              </strong>
            </label>
            <small>
              {s.sets || "?"} sets · {s.reps || "?"} reps
              {s.load && " · " + s.load}
              {s.rest && " · " + s.rest + " rest"}
            </small>
            {r.include && (
              <>
                {s.uncertain.length > 0 && (
                  <small className="doc-caution">
                    Check the original for {s.uncertain.join(", ")}.
                  </small>
                )}
                {r.guideOnly && (
                  <small className="doc-caution">
                    This exercise has a guide only. Choose a replacement or
                    exclude the row.
                  </small>
                )}
                <label>
                  Camera exercise
                  <select
                    aria-label={"Exercise " + (i + 1)}
                    value={r.id}
                    onChange={(e) =>
                      update(i, { id: e.target.value, kg: "", reps: "" })
                    }
                  >
                    <option value="">Select exercise</option>
                    {moves.map((move, index) => (
                      <option value={index} key={index}>
                        {move.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="doc-values">
                  <label>
                    Reps
                    <input
                      aria-label={"Reps " + (i + 1)}
                      type="text"
                      inputMode="numeric"
                      maxLength={3}
                      placeholder="1–30"
                      value={r.reps}
                      onChange={(e) => update(i, { reps: e.target.value })}
                    />
                  </label>
                  {Number(r.id) >= 5 && (
                    <label>
                      Target kg
                      <input
                        aria-label={"Target kg " + (i + 1)}
                        inputMode="decimal"
                        maxLength={8}
                        value={r.kg}
                        placeholder="Optional"
                        onChange={(e) => update(i, { kg: e.target.value })}
                      />
                    </label>
                  )}
                </div>
                {s.load && !r.kg && (
                  <small className="doc-caution">
                    No target weight will be saved for this row.
                  </small>
                )}
              </>
            )}
          </div>
        );
      })}
      {error ? (
        <small role="status" className="doc-caution">
          {error}
        </small>
      ) : (
        <label className="doc-option">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => confirm(e.target.checked)}
          />
          I checked the {plan?.items.length} included exercises, rounds and
          targets.
        </label>
      )}
      <button
        type="button"
        className="primary"
        disabled={!checked || !plan}
        onClick={() => checked && plan && apply(plan)}
      >
        Replace workout
      </button>
      <button type="button" className="link" onClick={reset}>
        Choose another file
      </button>
    </>
  );
}

export function DocumentPlan({
  lang,
  apply,
}: {
  lang: Lang;
  apply: (p: Plan) => void;
}) {
  const [language, choose] = useState(lang);
  const [file, setFile] = useState<File>();
  const [pending, setPending] = useState(false);
  const [error, fail] = useState("");
  const [draft, review] = useState<DraftExercise[]>();
  const request = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (draft) heading.current?.focus();
  }, [draft]);
  const cancel = () => {
    request.current?.abort();
    request.current = null;
    setPending(false);
  };
  const read = async () => {
    if (!file || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(125000),
    ]);
    fail("");
    setPending(true);
    try {
      const rows = await readDocument(file, language, signal);
      const { libraryFile, parseCatalogue } = await import("./libraryData");
      const library = await libraryFile(
        "catalog",
        AbortSignal.any([signal, AbortSignal.timeout(7000)]),
      )
        .then(parseCatalogue)
        .catch(() => null);
      signal.throwIfAborted();
      review(rows.map((s) => draftExercise(s, library?.entries ?? [])));
      setFile(undefined);
    } catch (e) {
      if (!controller.signal.aborted)
        fail(
          e instanceof Error &&
            /^(Try a|Document import|No complete|Reading took)/.test(e.message)
            ? e.message
            : "Couldn’t finish reading the sheet. Your workout is unchanged.",
        );
    } finally {
      if (request.current === controller) cancel();
    }
  };
  return (
    <section className="doc-plan">
      <h2 tabIndex={-1} ref={heading}>
        {draft ? "Review workout" : "Import workout"}
      </h2>
      {draft ? (
        <Review initial={draft} apply={apply} reset={() => review(undefined)} />
      ) : (
        <>
          <div className="doc-intro">
            <FileText aria-hidden="true" size={24} />
            <span>Use a photo or a one-page PDF of your trainer’s plan.</span>
          </div>
          <label>
            Workout sheet
            <input
              type="file"
              accept="image/jpeg,image/png,application/pdf"
              disabled={pending}
              onChange={(e) => {
                fail("");
                setFile(undefined);
                const input = e.target.files?.[0];
                if (!input) return;
                if (
                  !input.size ||
                  input.size > 3 * 1024 * 1024 ||
                  !["image/jpeg", "image/png", "application/pdf"].includes(
                    input.type,
                  )
                ) {
                  fail("Choose a JPEG, PNG or PDF up to 3 MB.");
                  return;
                }
                setFile(input);
              }}
            />
          </label>
          <label>
            Language on the page
            <select
              disabled={pending}
              value={language}
              onChange={(e) => choose(e.target.value as Lang)}
            >
              {Object.entries(languages).map(([id, name]) => (
                <option value={id} key={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <small>JPEG, PNG or PDF · Up to 3 MB</small>
          <p>
            Send only the workout page. Remove names and personal details first.
            Sarvam Document AI receives the whole file. Forma saves only the
            plan you approve.
          </p>
          {error && (
            <small role="alert" className="doc-caution">
              {error}
            </small>
          )}
          {pending ? (
            <>
              <small role="status">
                Reading the sheet. This may take up to two minutes.
              </small>
              <button type="button" className="secondary" onClick={cancel}>
                Stop waiting
              </button>
            </>
          ) : (
            <button
              type="button"
              className="primary"
              disabled={!file}
              onClick={read}
            >
              <ScanLine size={18} />
              Send to Sarvam
            </button>
          )}
        </>
      )}
    </section>
  );
}
