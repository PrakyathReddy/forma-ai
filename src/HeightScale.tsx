import {
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Check, ChevronDown, Ruler } from "lucide-react";
import { heightGuides } from "./heightCheck";
import "./heightScale.css";

export { heightGuides };

export function HeightScale({
  onChange,
  onLines,
  canCalibrate,
  counting = false,
}: {
  onChange: (cmPerFrame: number | undefined) => void;
  onLines: (lines: [number, number] | null) => void;
  canCalibrate: boolean;
  counting?: boolean;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [calibrated, setCalibrated] = useState(false);
  const [armed, setArmed] = useState<{ cm: number; until: number } | null>(
    null,
  );
  const [seconds, setSeconds] = useState(0);
  const [notice, setNotice] = useState("");
  const lines = useEffectEvent(onLines);

  function close() {
    setOpen(false);
    setArmed(null);
    setNotice("");
  }
  function confirm(cm: number) {
    onChange(cm / (heightGuides[1] - heightGuides[0]));
    setCalibrated(true);
    close();
  }
  const capture = useEffectEvent(confirm);

  useLayoutEffect(() => {
    if (counting) close();
    if (!open || counting) return;
    lines(heightGuides);
    const cancel = () => {
      if (document.hidden) close();
    };
    document.addEventListener("visibilitychange", cancel);
    return () => {
      document.removeEventListener("visibilitychange", cancel);
      lines(null);
    };
  }, [open, counting]);

  useLayoutEffect(() => {
    if (armed)
      panel.current?.parentElement?.scrollIntoView({ block: "nearest" });
  }, [armed]);

  // A dropped pose restarts the hold but never extends the capture window.
  useLayoutEffect(() => {
    if (!armed || counting) return;
    let since = performance.now(),
      last = since;
    const tick = () => {
      const now = performance.now();
      if (now >= armed.until || document.hidden) {
        setArmed(null);
        setNotice("Alignment timed out. Try again or skip calibration.");
        return;
      }
      if (now - last > 500) since = now;
      last = now;
      const left = canCalibrate ? 2000 - (now - since) : armed.until - now;
      if (left <= 0) capture(armed.cm);
      else setSeconds(Math.ceil(left / 1000));
    };
    tick();
    const timer = window.setInterval(tick, 100);
    return () => window.clearInterval(timer);
  }, [armed, canCalibrate, counting]);

  if (counting) return null;
  return (
    <div className="height-scale" ref={panel} data-guides={open || undefined}>
      {calibrated ? (
        <div className="height-row">
          <strong role="status">
            <Check size={17} /> Height calibrated
          </strong>
          <button
            type="button"
            onClick={() => {
              onChange(undefined);
              setCalibrated(false);
            }}
          >
            Clear calibration
          </button>
        </div>
      ) : armed ? (
        <div className="height-row">
          <strong role="status">
            {canCalibrate ? "Hold still" : "Align head and floor"}
            <span aria-hidden="true">{seconds}s</span>
          </strong>
          <button type="button" onClick={close}>
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="height-toggle"
          aria-expanded={open}
          onClick={() => (open ? close() : setOpen(true))}
        >
          <Ruler size={17} /> Calibrate height
          <small aria-hidden="true">Optional</small>
          <ChevronDown size={17} />
        </button>
      )}
      {open && !armed && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const cm = Number(new FormData(e.currentTarget).get("height"));
            if (!Number.isFinite(cm) || cm < 50 || cm > 300) return;
            setArmed({ cm, until: performance.now() + 30000 });
          }}
        >
          <p id={id}>
            Stand upright. Align the top of your head and the floor under your
            feet with the lines. After you confirm your height, hold that
            alignment for 2 seconds to set the scale.
          </p>
          <div className="height-fields">
            <label>
              Height (cm)
              <input
                name="height"
                type="number"
                inputMode="decimal"
                min={50}
                max={300}
                step="any"
                required
                autoComplete="off"
                aria-describedby={id}
              />
            </label>
            <button className="primary" type="submit">
              Confirm height
            </button>
          </div>
          {notice && <small role="alert">{notice}</small>}
        </form>
      )}
      {(open || calibrated) && (
        <p>
          Estimated vertical travel only. Keep the camera fixed and stay the
          same distance away. Height stays on this device.
        </p>
      )}
    </div>
  );
}
