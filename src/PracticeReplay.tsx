import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, RotateCcw, VideoOff } from "lucide-react";
import { cueReview, explainEvidence } from "./cueEvidence";
import { htmlLang, type Lang } from "./domain";
import { cueExample } from "./repExample";
import { ReplayReview } from "./ReplayReview";
import { trainerCopy } from "./trainerCopy";
import "./practiceReplay.css";

// Only reveal the follow-up after the user chooses it. The same tracker and
// cue review used by the camera determine the highlight and the outcome.
export function PracticeReplay({
  lang,
  close,
}: {
  lang: Lang;
  close: () => void;
}) {
  const trials = useMemo(cueExample, []);
  const [compare, setCompare] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const [, cue, next] = trials;
  const review = compare ? cueReview(cue, next) : cueReview(undefined, cue);
  useLayoutEffect(() => {
    title.current?.focus();
  }, []);
  return (
    <main className="practice-replay">
      <div className="row">
        <button className="secondary" onClick={close}>
          <ArrowLeft size={16} /> Back to practice
        </button>
        <small>
          <VideoOff size={15} /> Camera and mic off
        </small>
      </div>
      <div className="practice-review">
        <div className="practice-story" data-follow-up={compare}>
          <span className="eyebrow">SIMULATED PUSH-UP</span>
          <h1 ref={title} tabIndex={-1}>
            See what Forma noticed
          </h1>
          {review && (
            <div role="status" aria-atomic="true">
              <b>{compare ? "After the cue" : "After two reps"}</b>
              <p lang={htmlLang(lang)}>
                {compare
                  ? explainEvidence("progress", lang, review)
                  : trainerCopy(lang).fix[review.key]}
              </p>
            </div>
          )}
          {review && next?.metrics?.replay && (
            <button
              className={compare ? "secondary" : "primary"}
              onClick={() => setCompare(!compare)}
            >
              {compare ? (
                <>
                  <RotateCcw size={17} /> Back to the cue
                </>
              ) : (
                <>
                  See the next rep <ArrowRight size={17} />
                </>
              )}
            </button>
          )}
        </div>
        {review ? (
          <ReplayReview
            key={compare ? "follow-up" : "cue"}
            attempts={compare ? [cue, next] : [cue]}
            illustration
            cueDemo
            lang={lang}
          />
        ) : (
          <p role="status">This example doesn’t have a clear comparison.</p>
        )}
      </div>
    </main>
  );
}
