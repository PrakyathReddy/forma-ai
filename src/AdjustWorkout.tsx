import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Check,
  Mic,
  Moon,
  Square,
  VolumeX,
  X,
} from "lucide-react";
import { moves, htmlLang, type Lang } from "./domain";
import { bodyweightOnly, durationSeconds, type Limits } from "./backup";
import { durationText, repText } from "./memory";
import { adjust, quiet, speak, type Adjustment } from "./voice";
import { useMicrophone } from "./useMicrophone";
import {
  exercise,
  fits,
  proposeFinish,
  timeLeft,
  totalReps,
  type Workout,
} from "./workout";

type Review = {
  result: Adjustment;
  deadline?: number;
  plan: Workout | null;
  question: string;
};

// Speak only the finish that survived the local movement and time checks.
function describeFinish(lang: Lang, next: Workout) {
  const sets = next.plan.items.length;
  const seconds = durationSeconds(next.plan) + next.rest;
  return {
    "en-IN": `Your shorter finish has ${sets} ${sets === 1 ? "set" : "sets"}, about ${seconds} seconds. Check the changes first.`,
    "te-IN": `కొత్త ప్లాన్‌లో ${sets} సెట్లు. సుమారు ${seconds} సెకన్లు పడుతుంది. మార్పులను చూసుకోండి.`,
    "hi-IN": `अब ${sets} सेट हैं। लगभग ${seconds} सेकंड लगेंगे। बदलाव देख लें।`,
    "ta-IN": `புதிய திட்டத்தில் ${sets} செட். சுமார் ${seconds} வினாடிகள் ஆகும். மாற்றங்களைப் பாருங்கள்.`,
    "kn-IN": `ಹೊಸ ಯೋಜನೆಯಲ್ಲಿ ${sets} ಸೆಟ್. ಸುಮಾರು ${seconds} ಸೆಕೆಂಡು ಬೇಕು. ಬದಲಾವಣೆಗಳನ್ನು ನೋಡಿ.`,
    "bn-IN": `নতুন পরিকল্পনায় ${sets} সেট। প্রায় ${seconds} সেকেন্ড লাগবে। পরিবর্তনগুলো দেখে নিন।`,
    "mr-IN": `नव्या योजनेत ${sets} सेट आहेत. साधारण ${seconds} सेकंद लागतील. बदल तपासा.`,
    "gu-IN": `નવી યોજનામાં ${sets} સેટ છે. આશરે ${seconds} સેકન્ડ લાગશે. ફેરફારો જોઈ લો.`,
    "ml-IN": `പുതിയ പ്ലാനിൽ ${sets} സെറ്റുണ്ട്. ഏകദേശം ${seconds} സെക്കൻഡ് വേണ്ടിവരും. മാറ്റങ്ങൾ നോക്കൂ.`,
    "pa-IN": `ਨਵੀਂ ਯੋਜਨਾ ਵਿੱਚ ${sets} ਸੈੱਟ ਹਨ। ਲਗਭਗ ${seconds} ਸਕਿੰਟ ਲੱਗਣਗੇ। ਤਬਦੀਲੀਆਂ ਵੇਖ ਲਓ।`,
    "od-IN": `ନୂଆ ଯୋଜନାରେ ${sets} ସେଟ୍ ଅଛି। ପ୍ରାୟ ${seconds} ସେକେଣ୍ଡ ଲାଗିବ। ପରିବର୍ତ୍ତନଗୁଡ଼ିକୁ ଦେଖନ୍ତୁ।`,
  }[lang];
}

export function AdjustWorkout({
  work,
  lang,
  voice,
  cancel,
  apply,
  end,
  rest,
}: {
  work: Workout;
  lang: Lang;
  voice: boolean;
  cancel: () => void;
  apply: (next: Workout) => void;
  end: () => void;
  rest: () => void;
}) {
  const [question, setQuestion] = useState(""),
    [error, setError] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [thinking, setThinking] = useState(false);
  const [speechError, warn] = useState(false);
  const [now, setNow] = useState(Date.now);
  const controller = useRef<AbortController | null>(null);
  const mic = useMicrophone(
    false,
    (text, started) => void request(text, started),
    setError,
  );
  const busy = thinking || !!mic.busy;
  const pending = busy || mic.recording;
  const prior = review?.result.limits ?? work.limits;
  const deadline = review?.deadline ?? work.deadline;
  const plan = review?.plan;
  const voiceOn = useRef(voice);
  voiceOn.current = voice;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => {
      window.clearInterval(timer);
      controller.current?.abort();
      quiet();
    };
  }, []);
  function propose(result: Adjustment, query: string, start: number) {
    const until = result.timed
      ? start + result.limits.seconds * 1000
      : deadline;
    const time = Date.now();
    setNow(time);
    warn(false);
    const next =
      result.kind === "adjust"
        ? proposeFinish(work, result.limits, until, time)
        : null;
    const reply =
      next && query
        ? describeFinish(lang, next)
        : result.kind === "adjust"
          ? ""
          : result.reply;
    setReview({
      result: { ...result, reply },
      deadline: until,
      question: query,
      plan: next,
    });
    setQuestion("");
    return reply;
  }
  function shortcut(fields: Partial<Limits>) {
    quiet();
    setError("");
    propose(
      {
        kind: "adjust",
        reply: "",
        limits: { ...prior, ...fields },
        timed: fields.seconds !== undefined,
      },
      "",
      Date.now(),
    );
  }
  async function request(text: string, start: number) {
    if (!text.trim() || thinking) return;
    // Keep explicit, standalone durations available offline. Compound
    // requests still need the coach to interpret all of their constraints.
    const duration = /^(\d{1,3})\s*(?:sec|seconds?)$/i.exec(text.trim());
    if (duration && +duration[1] >= 15 && +duration[1] <= 900) {
      shortcut({ seconds: Number(duration[1]) });
      return;
    }
    quiet();
    setThinking(true);
    setError("");
    setQuestion(text);
    const ac = (controller.current = new AbortController());
    try {
      const result = await adjust(
        text.trim(),
        lang,
        exercise(plan ?? work).id,
        prior,
        ac.signal,
      );
      if (ac.signal.aborted) return;
      const line = propose(result, text, start);
      if (
        voiceOn.current &&
        !result.limits.quiet &&
        !prior.quiet &&
        !document.hidden &&
        line
      )
        void speak(line, lang).catch(() => {
          if (!ac.signal.aborted) warn(true);
        });
    } catch (e) {
      if (!ac.signal.aborted) setError((e as Error).message);
    } finally {
      if (!ac.signal.aborted) setThinking(false);
    }
  }
  const stale = plan && !fits(plan, now);
  const kind = review?.result.kind;
  const noGear = bodyweightOnly(prior);
  const excluded = prior.avoid.filter((id) => !noGear || !moves[id].equipment);
  return (
    <section className="panel player adjust-player" aria-label="Adjust workout">
      <div className="row">
        <span className="eyebrow">
          PAUSED · {repText(totalReps(work)).toUpperCase()} LOGGED
        </span>
        <button
          className="icon"
          aria-label="Cancel adjustment"
          onClick={cancel}
        >
          <X size={17} />
        </button>
      </div>
      <h2>What changed?</h2>
      <p>Keep your logged reps and adjust what’s left of this round.</p>
      <button
        className={"speak-change" + (mic.recording ? " recording" : "")}
        disabled={busy}
        onClick={() => {
          setError("");
          void mic.toggle();
        }}
        aria-label={mic.recording ? "Stop recording" : "Speak to Forma"}
      >
        {mic.recording ? (
          <Square size={15} fill="currentColor" />
        ) : (
          <Mic size={18} />
        )}
        {mic.recording
          ? "Listening… tap to send"
          : mic.busy ||
            (thinking ? "Reviewing your request…" : "Speak to Forma")}
      </button>
      <form
        className="ask"
        onSubmit={(e) => {
          e.preventDefault();
          if (!pending) void request(question, Date.now());
        }}
      >
        <input
          value={question}
          maxLength={400}
          disabled={pending}
          onChange={(e) => setQuestion(e.target.value)}
          aria-label="Change my workout"
          placeholder="Skip this exercise…"
        />
        <button
          disabled={pending || !question.trim()}
          aria-label="Send adjustment"
        >
          <ArrowUp size={17} />
        </button>
      </form>
      {!pending && kind !== "stop" && (
        <div className="quick-edits">
          <button
            aria-pressed={prior.quiet}
            onClick={() => shortcut({ quiet: true })}
          >
            <VolumeX size={15} />
            Quiet
          </button>
          <button onClick={rest}>
            <Moon size={15} />
            Rest 30 sec
          </button>
        </div>
      )}
      {error && (
        <span role="alert" className="error">
          {error}
        </span>
      )}
      {speechError && !pending && !error && (
        <small>Voice unavailable. Read the reply below.</small>
      )}
      {review && !pending && !error && (
        <div className="review-change">
          {review.question && <small>“{review.question}”</small>}
          {review.result.reply && (
            <p lang={htmlLang(lang)}>{review.result.reply}</p>
          )}
          {kind === "adjust" && (
            <>
              {plan ? (
                <>
                  <div className="row">
                    <b>Remaining work</b>
                    <b>
                      ~{durationText(durationSeconds(plan.plan) + plan.rest)}
                    </b>
                  </div>
                  {plan.rest > 0 && <div>Rest · {durationText(plan.rest)}</div>}
                  {plan.plan.items.map((x) => (
                    <div key={x.id} className="row">
                      <span>{moves[x.id].name}</span>
                      <b>
                        {x.kg ? x.kg + " kg " : ""}× {x.reps}
                      </b>
                    </div>
                  ))}
                  {plan.plan.items.length > 1 && (
                    <small>Includes 30 seconds between sets.</small>
                  )}
                </>
              ) : (
                <p>
                  No remaining exercise fits. Change your request or finish
                  here.
                </p>
              )}
              <small>
                {[
                  prior.quiet && "Quiet · voice off",
                  prior.standing && "Standing only",
                  noGear && "No equipment",
                  excluded.length > 0 &&
                    "Skip " + excluded.map((i) => moves[i].name).join(", "),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
              {deadline !== undefined && (
                <strong>
                  {timeLeft(deadline, now)} sec left in your time limit
                </strong>
              )}
              {plan &&
                (stale ? (
                  <button className="secondary" onClick={() => shortcut({})}>
                    Recalculate for time left
                  </button>
                ) : (
                  <button
                    className="primary"
                    onClick={() => {
                      if (fits(plan, Date.now())) apply(plan);
                      else setNow(Date.now());
                    }}
                  >
                    <Check size={16} />
                    Use this finish
                  </button>
                ))}
            </>
          )}
          {kind === "rest" && <p>Stay paused for as long as you need.</p>}
          {(kind === "stop" ||
            kind === "rest" ||
            (kind === "adjust" && !plan)) && (
            <button className="primary" onClick={end}>
              Finish here
            </button>
          )}
        </div>
      )}
      <small>
        {mic.recording
          ? "Up to 22 seconds · Audio sent to Sarvam"
          : "Sarvam processes voice or text. Quick choices work on this device."}
      </small>
      <button className="link" onClick={cancel}>
        Back to paused workout
      </button>
    </section>
  );
}
