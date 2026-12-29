import { useId } from "react";
import { Activity, Crosshair } from "lucide-react";
import {
  angleLabel as jointName,
  phaseNames,
  lowerFirst,
  markerLabel,
} from "./movementProfiles";
import { moves, type Lang, htmlLang } from "./domain";
import {
  lastFocus,
  type Plot,
  type Trial,
  type RepMetrics,
} from "./formMetrics";
import type { CueStatus } from "./cueEvidence";
import { evidencePrompts } from "./evidenceVoice";
import { guidance, trainerComparison } from "./trainer";
import { type Comparison, timeLabel as seconds } from "./repInsights";
import { arcOf } from "./repMatch";
import { measurementNotes } from "./measurementNotes";
import { ReplayReview } from "./ReplayReview";
import "./liveForm.css";

function Trace({ plot, id }: { plot?: Plot; id: number }) {
  const paint = useId();
  const pts = plot?.trace ?? [];
  const end = pts.at(-1)?.t ?? 0;
  const d = pts
    .map(
      ({ t, value }, index) =>
        (index ? "L" : "M") +
        (360 - (end - t) * 0.06).toFixed(1) +
        " " +
        (59 - value * 0.3).toFixed(1),
    )
    .join(" ");
  return (
    <svg
      className="form-trace"
      viewBox="0 0 365 64"
      preserveAspectRatio="none"
      role="img"
      aria-label={
        plot
          ? jointName(id) +
            " angle, last six seconds. Now " +
            plot.degrees +
            " degrees."
          : "Waiting for a clear view"
      }
    >
      <defs>
        <linearGradient id={paint} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="currentColor" stopOpacity=".32" />
          <stop offset="100%" stopColor="currentColor" stopOpacity=".01" />
        </linearGradient>
      </defs>
      <path
        d="M0 5H360 M0 32H360 M0 59H360 M60 5V59 M120 5V59 M180 5V59 M240 5V59 M300 5V59 M360 5V59"
        stroke="#ffffff1c"
        strokeDasharray="3 3"
      />
      {d && plot && (
        <>
          <path
            d={d + " V62 H" + (360 - (end - pts[0].t) * 0.06).toFixed(1) + " Z"}
            fill={"url(#" + paint + ")"}
          />
          <path
            d={d}
            stroke="currentColor"
            strokeWidth="2.35"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          <circle
            cx="360"
            cy={59 - plot.degrees * 0.3}
            r="3.2"
            fill="currentColor"
          />
        </>
      )}
    </svg>
  );
}

function Breakdown({ id, r }: { id: number; r?: RepMetrics }) {
  const names = phaseNames(id);
  const items: [string, string][] = [
    [names.lift, r ? seconds(r.liftMs) : "—"],
    ["Hold", r?.holdMs ? seconds(r.holdMs) : "—"],
    [names.lower, r ? seconds(r.lowerMs) : "—"],
  ];
  if (lowerFirst(id)) items.reverse();
  return (
    <div className="split-strip">
      {items.map(([label, value]) => (
        <div key={label}>
          <small>{label}</small>
          <b>{value}</b>
        </div>
      ))}
      <div>
        <small>{markerLabel(id)} travel</small>
        <b>{r?.cm ? "~" + r.cm + " cm" : "—"}</b>
      </div>
    </div>
  );
}

function RepAnalysis({ trial }: { trial: Trial }) {
  const { metrics: r, match: m, reference, establishing } = trial;
  if (!r) return null;
  return (
    <section
      className="rep-match"
      aria-label={"Rep " + trial.number + " movement details"}
    >
      <div className="match-line">
        <b>{m ? "Rep match" : "Personal reference"}</b>
        {m ? (
          <strong>
            {m.score}
            <small>/100</small>
          </strong>
        ) : (
          <span>
            {reference
              ? "Ready"
              : trial.variable
                ? "Finding a steady pattern"
                : establishing
                  ? establishing + " of 3 clear reps"
                  : "Comparison unavailable"}
          </span>
        )}
      </div>
      {m && (
        <div className="match-parts">
          {(
            [
              ["Control", r.score],
              ["Range match", m.range],
              ["Tempo match", m.tempo],
            ] as const
          ).map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <b>{value}</b>
              <meter min="0" max="100" value={value} aria-label={label} />
            </div>
          ))}
        </div>
      )}
      <div className="match-evidence">
        <span>
          {r.fullRange != null ? "Observed arc" : "Scored arc"}{" "}
          <b>{arcOf(r)}°</b>
        </span>
        {r.biomechanics && (
          <span>
            {r.biomechanics.label} <b>{r.biomechanics.degrees}°</b>
          </span>
        )}
        {r.observation &&
          (!r.biomechanics || r.biomechanics.key === "squat") && (
            <span>
              {r.observation.label} <b>{r.observation.degrees}°</b>
            </span>
          )}
      </div>
      {reference && (
        <div className="match-source">
          Reps {reference.first}–{reference.first + 2} · {reference.range}° ·{" "}
          {phaseNames(trial.id).lift.toLowerCase()} {seconds(reference.liftMs)}{" "}
          · {phaseNames(trial.id).lower.toLowerCase()}{" "}
          {seconds(reference.lowerMs)}
        </div>
      )}
    </section>
  );
}

export function LiveForm({
  id,
  plot,
  trial,
  scaleStatus,
  comparison,
  cueStatus,
  voiceQuestions,
  lang,
}: {
  id: number;
  plot?: Plot;
  trial?: Trial;
  scaleStatus: "off" | "ok" | "uncertain" | "moved";
  comparison?: Comparison;
  cueStatus?: CueStatus;
  voiceQuestions?: boolean;
  lang: Lang;
}) {
  const r = trial?.metrics;
  const advice = trial && guidance(trial, comparison, lang);
  return (
    <section className="live-form" aria-label="Live form analysis">
      <div className="meter-top">
        <div className="meter-phase">
          <Activity size={17} />
          <b>{plot ? phaseNames(id)[plot.phase] : "View unclear"}</b>
        </div>
        <div className="meter-label">
          {jointName(id)} <b>{plot ? plot.degrees + "°" : "—"}</b>
        </div>
        <div className="meter-label">
          Path score{" "}
          <b className="form-score">
            {r ? r.score : "—"}
            <small>/100</small>
          </b>
        </div>
      </div>
      <div className="trace-box">
        <div aria-hidden="true">
          <small>180°</small>
          <small>90°</small>
          <small>0°</small>
        </div>
        <Trace plot={plot} id={id} />
      </div>
      <div className="meter-caption">
        <b>
          {trial
            ? "Rep " + trial.number + (r ? "" : " · Unscored")
            : "Waiting for a full rep"}
        </b>
        <small title="Estimated joint speed in the camera view">
          2D speed{" "}
          {plot?.speed == null
            ? "—"
            : plot.speed === 0
              ? "low"
              : plot.speed + "°/s"}{" "}
          · 6 s
        </small>
      </div>
      <Breakdown id={id} r={r} />
      {trial && <RepAnalysis trial={trial} />}
      <div className="meter-hint" role="status">
        {!plot ? (
          "Tracking unclear. Reframe and return to the start."
        ) : trial && !r ? (
          "Rep counted. Tracking was too uncertain to score it."
        ) : comparison?.mechanics && trial ? (
          <>
            <span className="rep-change">
              {comparison.label} · Reps {trial.number - 1}–{trial.number}
              <b>
                {comparison.before} → {comparison.after}
              </b>
            </span>
            <span lang={htmlLang(lang)}>{advice?.line}</span>
          </>
        ) : comparison?.resolved && trial ? (
          <span className="rep-change">
            {comparison.label} · Rep {trial.number - 1} → {trial.number}
            <b>
              {comparison.before} → {comparison.after}
            </b>
          </span>
        ) : r ? (
          <span lang={htmlLang(lang)}>{advice?.line}</span>
        ) : scaleStatus === "ok" ? (
          "Height calibrated · Keep your distance from the camera steady."
        ) : scaleStatus !== "off" ? (
          "Hold the starting position briefly."
        ) : (
          "Travel in cm needs height calibration before the set."
        )}
      </div>
      {plot &&
        trial &&
        cueStatus &&
        (cueStatus === "unavailable" ? (
          <div className="scale-status">
            Couldn't compare this rep with the cue. Keep the same camera view
            and range.
          </div>
        ) : (
          voiceQuestions && (
            <div className="cue-prompt">
              Hold up a V, then ask{" "}
              <b lang={htmlLang(lang)}>
                “
                {cueStatus === "pending"
                  ? evidencePrompts(lang).why
                  : evidencePrompts(lang).progress}
                ”
              </b>
            </div>
          )
        ))}
      {plot && (scaleStatus === "moved" || scaleStatus === "uncertain") && (
        <div className="scale-status" role="status">
          {scaleStatus === "moved"
            ? "Distance changed or view shifted. Recalibrate before the next set for cm."
            : "Travel paused while checking your position."}
        </div>
      )}
    </section>
  );
}

export function ScoreHelp() {
  return (
    <details className="score-guide">
      <summary>How the path score works</summary>
      <p>
        100 × twice the smaller angle change out or back, divided by the full
        angular path plus drift. Curl drift measures upper-arm swing relative to
        your torso. Rows and pulldowns use torso tilt. Other moves use the joint
        path alone.
      </p>
      <p>
        Rep match compares your own movement. After three clear, consistent reps
        in the same set, we take their median range and times. Control, range
        match and tempo match carry equal weight. A shorter or longer range
        scores proportionally lower. Tempo averages the same comparison for each
        direction, excluding holds. Intentional changes can lower your match
        too.
      </p>
      <p>
        Only visible 2D movement counts. A view change or an unscored rep resets
        the reference. The observed arc can include movement near the starting
        position outside the timed portion. Additional measurements describe
        joint motion in the image. An arm gap compares left and right angles.
        They do not grade alignment or safety.
      </p>
      <p>
        2D speed estimates how fast the pictured joint angle changes over the
        last 0.24 seconds. Low means less than 3° of fitted motion in the
        window. Keep the moving limb parallel to the camera screen. It cannot
        measure cable speed. A large change in apparent arm length can leave a
        curl, row or pulldown unscored.
      </p>
      <p>
        Timing starts as you leave the ready position and ends when you return.
        The full range can be larger. We filter changes under 3°. Pace is
        coached separately. A high score means a consistent path. It cannot
        establish safety or load.
      </p>
      <p>
        Hold measures a visible pause at the turn. Muscle tension is invisible
        to the camera. Travel estimates vertical joint movement. A dash means
        the measurement was unavailable.
      </p>
      <p>
        Extra tilt, body-line shift, upper-arm shift, knee bend change and elbow
        angle gap are estimates in the camera view. They don't change the path
        score. Forma checks for the same pattern on two comparable reps before
        giving a specific cue.
      </p>
      <p>
        Replays use visible joints only. An interruption, a different tracking
        side or a large shift in the picture can turn off comparison. A single
        camera can still miss movement toward or away from the lens.
      </p>
    </details>
  );
}

export function FormReport({
  attempts,
  lang,
}: {
  attempts: Trial[];
  lang: Lang;
}) {
  const focus = lastFocus(attempts);
  if (!focus) return null;
  const good = attempts.filter((t) => t.metrics);
  const trial = focus.trial,
    r = trial.metrics;
  const clear = good.length;
  const id = trial.id;
  const comparison = trainerComparison(attempts.at(-2), trial);
  const advice = guidance(trial, comparison, lang);
  const resolved = advice.kind === "change";
  const proof = !r
    ? "The camera couldn’t verify the full path of this rep."
    : focus.key === "lower"
      ? seconds(r.lowerMs) + " lowering vs " + seconds(r.liftMs) + " lifting."
      : focus.key === "slowReturn"
        ? seconds(r.lowerMs) + " return vs " + seconds(r.liftMs) + " pull."
        : focus.key === "elbow" || focus.key === "torso"
          ? r.drift +
            "° of " +
            (focus.key === "elbow" ? "upper-arm swing." : "torso movement.")
          : focus.key === "return"
            ? "Started at " + r.start + "° and returned to " + r.finish + "°."
            : focus.key === "smooth"
              ? r.path + "° travelled across a " + r.range + "° range."
              : r.range +
                "° scored range · " +
                seconds(r.liftMs + r.holdMs + r.lowerMs) +
                " including the turn.";
  return (
    <section className="form-report" aria-label="Camera rep review">
      <div className="form-takeaway">
        <div>
          <Crosshair size={16} />{" "}
          {resolved
            ? "What changed"
            : advice.kind === "wait"
              ? "Keep this rhythm"
              : "One thing to focus on"}
        </div>
        <strong lang={htmlLang(lang)}>{advice.line}</strong>
        <p>
          {moves[id].name} · Set {trial.set}, rep {trial.number}.{" "}
          {(resolved || comparison?.mechanics) && comparison
            ? comparison.label +
              " " +
              comparison.before +
              " → " +
              comparison.after +
              "."
            : proof}
        </p>
      </div>
      {r && <RepAnalysis trial={trial} />}
      <ReplayReview attempts={attempts} lang={lang} />
      <div className="meter-caption">
        <b>Camera reps reviewed</b>
        <small>
          {clear} of {attempts.length} scored
        </small>
      </div>
      <div className="form-table">
        {attempts.map((t, i) => (
          <details key={i}>
            <summary
              aria-label={`${moves[t.id].name}, set ${t.set}, rep ${t.number}, ${t.metrics ? "path score " + t.metrics.score + " out of 100" : "unscored"}. Measurement details`}
            >
              <span>
                {moves[t.id].name} · {t.set}.{t.number}
              </span>
              <b>{t.metrics ? t.metrics.score + " / 100" : "Unscored"}</b>
            </summary>
            {t.metrics && (
              <>
                <Breakdown id={t.id} r={t.metrics} />
                <RepAnalysis trial={t} />
              </>
            )}
            <dl className="measurement-notes" aria-label="Measurement details">
              {measurementNotes(t).map(([label, detail], index) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{index === 0 ? <p>{detail}</p> : detail}</dd>
                </div>
              ))}
            </dl>
          </details>
        ))}
      </div>
      <ScoreHelp />
      <small>
        Set.rep · Replays cover up to eight recent scored reps. This review
        clears when you leave. Optional set summaries stay in this browser.
      </small>
    </section>
  );
}
