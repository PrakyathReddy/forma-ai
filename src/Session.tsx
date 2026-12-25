import { useEffect, useState, useRef } from "react";
import {
  ArrowRight,
  Camera as Cam,
  Check,
  ChevronRight,
  Pause,
  Play,
  Plus,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Camera } from "./Camera";
import { moves, type Plan, type Lang } from "./domain";
import { ask, quiet, speak } from "./voice";
import { Photo } from "./Photo";
import { repText, type Log } from "./memory";
export const clock = (n: number) =>
  [Math.floor(n / 60), n % 60].map((x) => String(x).padStart(2, "0")).join(":");
const cues: Record<Lang, string[]> = {
  "en-IN": moves.map((x) => x.name + ". " + x.tip),
  "te-IN": [
    "స్క్వాట్స్. పాదాలు నేలపై ఉంచి నెమ్మదిగా కూర్చుని పైకి లేవండి.",
    "పుష్ అప్స్. శరీరాన్ని నిటారుగా ఉంచండి.",
    "జంపింగ్ జాక్స్. కాళ్లు దూరంగా జరుపుతూ చేతులు పైకి ఎత్తండి.",
    "ఒక్కో మోకాలిని పైకి ఎత్తుతూ మార్చి చేయండి.",
    "రివర్స్ లంజెస్. ఒక అడుగు వెనక్కి వేసి మోకాళ్లు వంచండి.",
    "చేతులు పక్కలకు భుజాల ఎత్తు వరకు ఎత్తండి.",
  ],
  "hi-IN": [
    "स्क्वाट्स। पैर ज़मीन पर रखें और धीरे से उठें।",
    "पुश अप्स। शरीर सीधा रखें।",
    "जंपिंग जैक्स। पैर फैलाते हुए हाथ ऊपर उठाएँ।",
    "एक बार में एक घुटना ऊपर उठाएँ।",
    "रिवर्स लंज। एक कदम पीछे लें और दोनों घुटने मोड़ें।",
    "दोनों हाथ बगल से कंधों तक उठाएँ।",
  ],
  "ta-IN": [
    "ஸ்குவாட்ஸ். பாதங்களை தரையில் வைத்து மெதுவாக எழுங்கள்.",
    "புஷ் அப். உடலை நேராக வையுங்கள்.",
    "ஜம்பிங் ஜாக்ஸ். கால்களை விரித்து கைகளை மேலே உயர்த்துங்கள்.",
    "முழங்கால்களை மாறி மாறி உயர்த்துங்கள்.",
    "ஒரு அடி பின்னால் வைத்து முழங்கால்களை மடியுங்கள்.",
    "கைகளை பக்கவாட்டில் தோள் வரை உயர்த்துங்கள்.",
  ],
  "kn-IN": [
    "ಸ್ಕ್ವಾಟ್ಸ್. ಪಾದಗಳನ್ನು ನೆಲದ ಮೇಲಿಟ್ಟು ನಿಧಾನವಾಗಿ ಎದ್ದೇಳಿ.",
    "ಪುಷ್ ಅಪ್ಸ್. ದೇಹವನ್ನು ನೇರವಾಗಿ ಇರಿಸಿ.",
    "ಜಂಪಿಂಗ್ ಜ್ಯಾಕ್ಸ್. ಕಾಲುಗಳನ್ನು ಅಗಲಿಸಿ ಕೈಗಳನ್ನು ಮೇಲೆತ್ತಿ.",
    "ಒಂದೊಂದು ಮೊಣಕಾಲನ್ನು ಮೇಲಕ್ಕೆ ಎತ್ತಿ.",
    "ಒಂದು ಹೆಜ್ಜೆ ಹಿಂದೆ ಇಟ್ಟು ಮೊಣಕಾಲುಗಳನ್ನು ಬಗ್ಗಿಸಿ.",
    "ಕೈಗಳನ್ನು ಬದಿಗೆ ಭುಜದ ಎತ್ತರಕ್ಕೆ ಎತ್ತಿ.",
  ],
};
export function Session({
  plan,
  lang,
  voice,
  setVoice,
  close,
  save,
  backup,
  remember,
}: {
  backup: boolean;
  remember?: (date: number) => void;
  plan: Plan;
  lang: Lang;
  voice: boolean;
  setVoice: (v: boolean) => void;
  close: () => void;
  save: (l: Log) => void;
}) {
  const [stage, stageTo] = useState<
    "ready" | "go" | "pause" | "rest" | "confirm" | "done"
  >("ready");
  const [cam, setCam] = useState(false),
    [index, setIndex] = useState(0),
    [count, setCount] = useState(0),
    [total, setTotal] = useState(0);
  const [seconds, tick] = useState(0),
    [rest, setRest] = useState(30),
    [recap, setRecap] = useState(""),
    [warn, setWarn] = useState(false);
  const previous = useRef(stage),
    saved = useRef<Log | null>(null),
    mounted = useRef(true);
  const playback = useRef({ voice, lang });
  playback.current = { voice, lang };
  const previousRep = useRef(0),
    [fast, setFast] = useState(false);
  const slowCue = {
    "en-IN": "Try a slower, controlled pace.",
    "hi-IN": "थोड़ा धीमे और नियंत्रण से करें।",
    "te-IN": "కొంచెం నెమ్మదిగా, నియంత్రణతో చేయండి.",
    "ta-IN": "சற்று மெதுவாக, கட்டுப்பாட்டுடன் செய்யுங்கள்.",
    "kn-IN": "ಸ್ವಲ್ಪ ನಿಧಾನವಾಗಿ ಮತ್ತು ನಿಯಂತ್ರಣದಿಂದ ಮಾಡಿ.",
  }[lang];
  const length = plan.items.length,
    sets = length * plan.rounds,
    round = Math.floor(index / length) + 1;
  const item = plan.items[index % length],
    move = moves[item.id],
    cue = cues[lang][item.id];
  useEffect(
    () => () => {
      mounted.current = false;
      quiet();
    },
    [],
  );
  useEffect(() => {
    if (stage !== "go" && stage !== "rest") return;
    const timer = setInterval(() => {
      tick((v) => v + 1);
      if (stage === "rest") setRest((r) => Math.max(0, r - 1));
    }, 1000);
    const onHide = () => {
      if (document.hidden) stageTo("pause");
    };
    if (stage === "go") document.addEventListener("visibilitychange", onHide);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [stage]);
  useEffect(() => {
    if (!rest && stage === "rest") stageTo("go");
  }, [rest, stage]);
  useEffect(() => {
    previousRep.current = 0;
    setFast(false);
    setWarn(false);
    if (stage === "go" && voice) speak(cue, lang).catch(() => setWarn(true));
    return quiet;
  }, [stage, voice, lang, cue, index]);
  function finish(done: boolean, reps = total) {
    if (saved.current) return;
    const entry = {
      title: plan.title,
      date: Date.now(),
      seconds,
      reps,
      sets: done ? sets : index,
      complete: done,
      backup,
    };
    saved.current = entry;
    if (reps) save(entry);
    stageTo("done");
  }
  function trackedRep() {
    if (stage !== "go") return;
    const now = performance.now();
    const rushing =
      previousRep.current > 0 &&
      now - previousRep.current < 1200 &&
      [0, 1, 4, 5].includes(item.id) &&
      count + 1 < item.reps;
    if (rushing && !fast && voice)
      speak(slowCue, lang).catch(() => setWarn(true));
    setFast(rushing);
    previousRep.current = now;
    add();
  }
  function add(all = false) {
    if (stage !== "go") return;
    const value = all ? item.reps : count + 1;
    const sum = total + value - count;
    setTotal(sum);
    if (value < item.reps) {
      setCount(value);
      return;
    }
    if (index === sets - 1) {
      finish(true, sum);
      return;
    }
    setIndex(index + 1);
    setCount(0);
    setRest(30);
    stageTo("rest");
  }
  async function summary() {
    setRecap("Preparing recap…");
    try {
      const r = await ask(
        "Briefly recap the recorded session and encourage me. Do not infer exercise quality or change the plan.",
        plan,
        lang,
        JSON.stringify(saved.current, [
          "title",
          "seconds",
          "reps",
          "sets",
          "complete",
          "backup",
        ]),
      );
      if (mounted.current) {
        setRecap(r.reply);
        if (
          playback.current.voice &&
          playback.current.lang === lang &&
          !document.hidden &&
          !document.querySelector("dialog[open]")
        )
          speak(r.reply, lang).catch(() => setWarn(true));
      }
    } catch (e) {
      setRecap((e as Error).message);
    }
  }
  if (stage === "done")
    return (
      <div className="panel finish">
        <div className="badge">
          <Check />
        </div>
        <h1>
          {saved.current?.complete
            ? backup
              ? "Backup complete"
              : "Workout complete"
            : "Workout ended"}
        </h1>
        <p>
          {plan.title} · {clock(seconds)} · {repText(total)}
        </p>
        <p>{total ? "Saved to Activity on this device." : "No reps logged."}</p>
        {backup && <small>Today’s regular plan is unchanged.</small>}
        {recap && <p>{recap}</p>}
        {warn && <small>Voice unavailable.</small>}
        <div className="actions">
          {total > 0 && (
            <button
              className="secondary"
              disabled={recap === "Preparing recap…"}
              onClick={summary}
            >
              Get Sarvam recap
            </button>
          )}
          {remember && saved.current?.complete && (
            <button
              className="secondary"
              onClick={() => remember(saved.current!.date)}
            >
              Remember what worked
            </button>
          )}
          <button className="primary" onClick={close}>
            Back to studio
          </button>
        </div>
      </div>
    );
  return (
    <main className="session">
      <div className="row sessionbar">
        <button
          className="secondary"
          onClick={() => {
            if (stage === "ready") return close();
            previous.current = stage;
            stageTo("confirm");
          }}
        >
          <X size={18} />
          {stage === "ready" ? "Back" : "End workout"}
        </button>
        <strong>{clock(seconds)}</strong>
        <button
          aria-label="Toggle voice cues"
          className="icon"
          onClick={() => setVoice(!voice)}
        >
          {voice ? <Volume2 /> : <VolumeX />}
        </button>
      </div>
      <div className="layout">
        <div className="frame">
          {cam && stage !== "confirm" ? (
            <Camera
              id={item.id}
              active={stage === "go" || stage === "ready"}
              onRep={trackedRep}
            />
          ) : (
            <Photo id={item.id} />
          )}
        </div>
        <div className="panel player">
          <div className="row">
            <b className="eyebrow">
              {backup ? "BACKUP · " : ""}ROUND {round} / {plan.rounds}
            </b>
            <small>
              Exercise {(index % length) + 1} of {length}
            </small>
          </div>
          <progress value={index + count / item.reps} max={sets} />
          {stage === "rest" && <h1>Rest · {clock(rest)}</h1>}
          <h2>
            {stage === "rest" ? "Up next · " : ""}
            {move.name}
          </h2>
          <p className={fast ? "pace" : ""} aria-live="polite">
            {fast ? slowCue : cue}
          </p>
          <small>{move.view} view · Keep your whole body visible.</small>
          <div className="tally">
            <b>{count}</b> / {repText(item.reps)}
          </div>
          {warn && <small>Voice unavailable. Follow the text cue.</small>}
          {stage === "ready" && (
            <button className="primary" onClick={() => stageTo("go")}>
              <Play size={18} fill="currentColor" />
              Begin set
            </button>
          )}
          {stage === "go" && (
            <>
              <div className="actions">
                <button className="primary" onClick={() => add()}>
                  <Plus />1 rep
                </button>
                <button className="secondary" onClick={() => stageTo("pause")}>
                  <Pause size={18} /> Pause
                </button>
              </div>
              <button className="link" onClick={() => add(true)}>
                Log all {repText(item.reps)} <ChevronRight size={16} />
              </button>
            </>
          )}
          {stage === "pause" && (
            <button className="primary" onClick={() => stageTo("go")}>
              Resume <Play size={18} />
            </button>
          )}
          {stage === "rest" && (
            <button className="primary" onClick={() => stageTo("go")}>
              Skip rest <SkipForward size={18} />
            </button>
          )}
          {stage === "confirm" ? (
            <>
              <p>End now? Completed reps will be saved.</p>
              <div className="actions">
                <button
                  className="secondary"
                  onClick={() => stageTo(previous.current)}
                >
                  Go back
                </button>
                <button className="primary" onClick={() => finish(false)}>
                  End <ArrowRight size={17} />
                </button>
              </div>
            </>
          ) : (
            <button
              className="secondary"
              onClick={() => {
                setCam(!cam);
                setFast(false);
                previousRep.current = 0;
              }}
            >
              <Cam size={18} />
              {cam ? "Turn camera off" : "Use camera to count"}
            </button>
          )}
          <small>Video stays on this device. Counts are estimates.</small>
        </div>
      </div>
    </main>
  );
}
