import { useCameraZoom, type ZoomHandle } from "./useCameraZoom";
import { subjectBounds } from "./cameraZoom";
import { repSweep } from "./repLoop";
import { useEffect, useMemo, useRef, useState } from "react";
import type { MotionRep } from "./motion";
import { calibratedTracker, type Alignment } from "./calibration";
import { startPosition } from "./startPosition";
import { framingSpeech } from "./framingCopy";
import { poseOverlay } from "./poseOverlay";
import type { Point } from "./tracker";
import { mechanicsKey } from "./biomechanics";
import type { CueStatus } from "./cueEvidence";
import { checkInView } from "./checkInView";
import { measurementHint } from "./measurementHint";
import { watchVideoFrames } from "./frameClock";
import { familyOf, angleLabel } from "./movementProfiles";
import { handTestId, moves, type Lang } from "./domain";
import { HeightScale } from "./HeightScale";
import { createHeightCheck, createScaleGuard } from "./heightCheck";
import type { Comparison } from "./repInsights";
import {
  formMeter,
  measuresForm,
  type Plot,
  type Trial,
  type RepMetrics,
} from "./formMetrics";
import { LiveForm } from "./LiveForm";
import { handFraming, handTracker } from "./hand";
import {
  gestureControl,
  gestureReturn,
  type GestureControl,
} from "./gestureControl";
import type { GestureRecognizer as HandDetector } from "@mediapipe/tasks-vision";
import { CameraOff, ScanLine, CircleCheck } from "lucide-react";
type Detector = import("@mediapipe/tasks-vision").PoseLandmarker | HandDetector;
export function Camera({
  zoomHandle,
  id,
  lang = "en-IN",
  trial,
  comparison,
  active,
  counting,
  cueCheck = false,
  cueStatus,
  voiceQuestions,
  resetKey,
  onProgress,
  onHandStep,
  onRep,
  onAlignment,
  mode = "preview",
  onControl,
  onReady,
  onFailure,
}: {
  zoomHandle?: ZoomHandle;
  id: number;
  lang?: Lang;
  trial?: Trial;
  comparison?: Comparison;
  active: boolean;
  counting: boolean;
  cueCheck?: boolean;
  cueStatus?: CueStatus;
  voiceQuestions?: boolean;
  resetKey: string;
  onHandStep?: (step: "fist" | "transition" | "clear" | "rep") => void;
  onProgress?: (value: number, neutral?: boolean) => void;
  onRep: (
    sample?: MotionRep,
    metrics?: RepMetrics,
    handDurationMs?: number,
  ) => void;
  onAlignment?: (state: Alignment | null) => void;
  mode?: "preview" | "setup" | "paused";
  onControl?: (action: GestureControl) => void;
  onReady?: () => void;
  onFailure?: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const hand = id === handTestId;
  const zoom = useCameraZoom(id, hand, zoomHandle);
  const detailed = !hand && measuresForm(id);
  const lines = useRef<[number, number] | null>(null);
  const scale = useRef<number | undefined>(undefined);
  const reference = useRef<Point[]>([]);
  const guard = useMemo(() => createScaleGuard(id), [id]);
  const [scaleStatus, setScaleStatus] = useState<"ok" | "uncertain" | "moved">(
    "uncertain",
  );
  useEffect(() => {
    scale.current = undefined;
    reference.current = [];
    setScaleStatus("uncertain");
  }, [guard]);
  const [canCalibrate, calibratable] = useState(false);
  const [resolution, setResolution] = useState("");
  const [plot, setPlot] = useState<Plot>();
  const position = useMemo(() => startPosition(id), [id, resetKey, active]);
  // Preview, pauses and set changes invalidate partial reps. Only a
  // freshly verified neutral can prime the first frame of a new set.
  const track = useMemo(() => {
    let pose = calibratedTracker(id, counting);
    let first = true;
    return {
      placement: measurementHint(mechanicsKey(id)),
      pose(points: Point[], t: number, w: number, h: number) {
        if (first) {
          if (counting) pose = position.take(t) ?? pose;
          else position.clear();
          first = false;
        }
        const frame = pose(points, t, w, h);
        if (!counting) position.observe(frame, points, t, w, h);
        return frame;
      },
      meter: formMeter(id),
      sweep: repSweep(id),
      finish: gestureReturn<{ sample?: MotionRep; metrics?: RepMetrics }>(),
      checkHeight: createHeightCheck(),
      plotted: -Infinity,
      lastAngle: undefined as number | undefined,
      hand: handTracker(),
      notified: false,
      draw: poseOverlay(),
    };
  }, [id, position, counting, mode]);
  const props = {
    id,
    guard,
    active,
    counting,
    resetKey,
    cueCheck,
    track,
    onProgress,
    onHandStep,
    onRep,
    onAlignment,
    mode,
    onControl,
    onReady,
    onFailure,
  };
  const current = useRef(props);
  current.current = props;
  useEffect(() => {
    current.current.onProgress?.(0);
    current.current.onHandStep?.("clear");
    setPlot(undefined);
    calibratable(false);
  }, [track]);
  const [note, display] = useState("Opening camera…");
  const [announcement, announce] = useState("Opening camera…");
  const [bad, setBad] = useState(false);
  const [limited, setLimited] = useState(false);
  const [alignment, setAlignment] = useState<Alignment | null>(null);
  useEffect(() => {
    let done = false,
      stream: MediaStream | undefined,
      detector: Detector | undefined,
      controls: HandDetector | undefined,
      cancelFrames: (() => void) | undefined;
    const v = video.current!,
      c = canvas.current!,
      ctx = c.getContext("2d")!;
    let available: Alignment | null = null;
    // This check survives the intentional pause of the rep counter. It
    // never joins two partial reps or transfers a score across a pause.
    let continuity:
      | {
          id: number;
          key: string;
          segment: symbol;
          verify: NonNullable<ReturnType<typeof checkInView>>;
          checking: boolean;
        }
      | undefined;
    function setNote(message: string, spoken = message) {
      display(message);
      announce(spoken);
    }
    function report(next: Alignment | null) {
      if (next === null) {
        current.current.onProgress?.(0);
        current.current.onHandStep?.("clear");
        current.current.track.finish.clear();
        current.current.track.meter.reset();
        current.current.track.sweep();
        current.current.track.placement.reset();
        calibratable(false);
        setPlot(undefined);
      }
      if (available === next) return;
      available = next;
      if (!next) ctx.clearRect(0, 0, c.width, c.height);
      setAlignment(next);
      current.current.onAlignment?.(next);
    }
    const release = () => {
      done = true;
      report(null);
      stream?.getTracks().forEach((t) => {
        t.removeEventListener("ended", lost);
        t.stop();
      });
      cancelFrames?.();
      detector?.close();
      detector = undefined;
      controls?.close();
      controls = undefined;
    };
    function lost() {
      if (done) return;
      const started = !!detector;
      release();
      setBad(true);
      setNote(
        hand
          ? started
            ? "Tracking stopped. Reset to try again."
            : "Check camera access and reset to retry."
          : started
            ? "Tracking stopped. Use manual counting or reopen the camera."
            : "Camera unavailable. Check permissions or count manually.",
      );
      if (current.current.active) current.current.onFailure?.();
    }
    async function run() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 960 },
            resizeMode: { ideal: "none" },
            faceFraming: { ideal: false },
          } as MediaTrackConstraints,
          audio: false,
        });
        if (done) return release();
        const camera = stream.getVideoTracks()[0];
        if (!camera || camera.readyState === "ended") return lost();
        camera.addEventListener("ended", lost);
        v.srcObject = stream;
        await v.play();
        if (done) return;
        setNote("Loading motion tracking…");
        const { PoseLandmarker, GestureRecognizer, FilesetResolver } =
          await import("@mediapipe/tasks-vision");
        const files = await FilesetResolver.forVisionTasks("/wasm");
        if (done) return;
        const createHands = (numHands: number) =>
          GestureRecognizer.createFromOptions(files, {
            baseOptions: { modelAssetPath: "/gesture.task" },
            runningMode: "VIDEO",
            numHands,
          });
        detector = hand
          ? await createHands(1)
          : await PoseLandmarker.createFromOptions(files, {
              baseOptions: { modelAssetPath: "/pose.task" },
              runningMode: "VIDEO",
              numPoses: 1,
            });
        if (done) return release();
        if (hand && current.current.active && !document.hidden)
          current.current.onReady?.();
        let last = -Infinity,
          controlFrame = -Infinity,
          requested = false,
          read = gestureControl(),
          held: ReturnType<typeof read>;
        // Body workouts sample hands on the same stream at most 8 times a
        // second. A missing optional model must never disable pose counting.
        function limitedControls() {
          current.current.track.finish.clear();
          controls?.close();
          controls = undefined;
          held = undefined;
          if (!done) setLimited(true);
        }
        async function enableControls() {
          requested = true;
          try {
            const model = await createHands(2);
            if (done || !current.current.onControl) {
              model.close();
              requested = false;
            } else controls = model;
          } catch {
            limitedControls();
          }
        }
        const loop = (t: number) => {
          try {
            if (done || !detector) return;
            const {
              active,
              counting,
              id: move,
              track,
              onRep,
              onControl,
              mode,
            } = current.current;
            if (!active || document.hidden) {
              track.pose([], t, c.width, c.height);
              continuity = undefined;
              report(null);
              setNote("Tracking paused");
              return;
            }
            // Analyze each new video frame the browser can deliver for
            // phase timing. Keep the lighter sampling rate for other modes.
            if ((hand || !measuresForm(move)) && t - last < 50) return;
            last = t;
            if (c.width !== v.videoWidth || c.height !== v.videoHeight) {
              scale.current = undefined;
              current.current.guard.reset();
              reference.current = [];
              setScaleStatus("uncertain");
              calibratable(false);
              setResolution(v.videoWidth + "x" + v.videoHeight);
              track.meter.reset();
              track.finish.clear();
              c.parentElement!.style.setProperty(
                "--ratio",
                String(v.videoWidth / v.videoHeight),
              );
              c.width = v.videoWidth;
              c.height = v.videoHeight;
            } else ctx.clearRect(0, 0, c.width, c.height);
            const result =
              "recognizeForVideo" in detector
                ? detector.recognizeForVideo(v, t)
                : detector.detectForVideo(v, t);
            if (!onControl) {
              if (controls) {
                controls.close();
                controls = undefined;
                requested = false;
              }
              if (held) {
                read = gestureControl();
                held = undefined;
              }
            } else if ("gestures" in result) {
              held = read(result, t);
              if (held?.fire) onControl(held.action);
            } else if (!requested) {
              void enableControls();
            } else if (controls && t - controlFrame >= 125) {
              controlFrame = t;
              try {
                held = read(controls.recognizeForVideo(v, t), t, {
                  landmarks: result.landmarks[0] ?? [],
                  aspect: c.width / c.height,
                });
              } catch {
                limitedControls();
              }
              if (held?.fire) onControl(held.action);
            }
            const pts =
              result.landmarks[0]?.map((k) => ({
                visibility:
                  k.x >= 0 && k.x <= 1 && k.y >= 0 && k.y <= 1
                    ? hand
                      ? 1
                      : k.visibility
                    : 0,
                x: k.x * c.width,
                y: k.y * c.height,
              })) || [];
            zoom.recent.current = {
              at: performance.now(),
              subject: subjectBounds(pts, c.width, c.height, hand),
            };
            const { resetKey, cueCheck } = current.current;
            if (continuity) {
              if (
                move !== continuity.id ||
                resetKey !== continuity.key ||
                (!counting && !cueCheck) ||
                !continuity.verify(pts, t, c.width, c.height)
              )
                continuity = undefined;
              else if (cueCheck) continuity.checking = true;
            }
            // A brief hand shape in a squat can look like a command. Keep
            // measuring the body until a hold is confirmed. A thumbs-up
            // cannot resume an already active set. Hand practice still
            // reserves the whole gesture for control, including its onset.
            const command =
              !hand && counting && held?.action === "resume" ? undefined : held;
            if (command && (hand || !counting || command.latched)) {
              if (hand) {
                current.current.onProgress?.(0);
                current.current.onHandStep?.("clear");
                track.hand(undefined, undefined, t);
              } else {
                track.draw(
                  ctx,
                  [],
                  move,
                  track.pose([], t, c.width, c.height),
                  t,
                  true,
                );
                report(null);
              }
              setNote(
                command.latched
                  ? "Release gesture"
                  : "Hold to " + command.action,
              );
            } else if ("gestures" in result) {
              const framing = handFraming(result.landmarks[0]);
              const visible =
                pts.length === 21 && pts.every((p) => p.visibility > 0);
              const gesture = visible ? result.gestures[0]?.[0] : undefined;
              const frame = track.hand(
                gesture,
                result.handedness[0]?.[0]?.categoryName,
                t,
              );
              current.current.onProgress?.(
                !counting || !visible || frame.step === "open"
                  ? 0
                  : frame.step === "close"
                    ? 12
                    : 58,
                counting &&
                  visible &&
                  frame.step === "close" &&
                  gesture?.categoryName === "Open_Palm" &&
                  gesture.score >= 0.55,
              );
              current.current.onHandStep?.(
                !counting || !visible || frame.step === "open"
                  ? "clear"
                  : frame.rep
                    ? "rep"
                    : frame.step !== "reopen"
                      ? "clear"
                      : gesture?.categoryName === "Closed_Fist" &&
                          gesture.score >= 0.55
                        ? "fist"
                        : "transition",
              );
              if (counting && frame.rep)
                onRep(undefined, undefined, frame.durationMs);
              setNote(
                !counting
                  ? "Counting paused"
                  : framing && (!visible || frame.step === "open")
                    ? framing
                    : {
                        open: "Show your open palm",
                        close: "Make a loose fist",
                        reopen: "Open your hand again",
                      }[frame.step],
              );
            } else if (mode === "paused") {
              // Keep checking stance during a spoken reply, without
              // accepting a movement or adding anything to the meter.
              track.pose(pts, t, c.width, c.height);
              report(null);
              setNote("Counting paused");
            } else {
              const frame = track.pose(pts, t, c.width, c.height);
              if (!counting) track.draw(ctx, pts, move, frame, t, true);
              const guides = lines.current;
              if (guides && !counting && mode === "preview") {
                // Calibration needs an upright pose even for seated lifts.
                // Suspend the exercise setup voice while the guides are on.
                if (available !== null) report(null);
                const ok = track.checkHeight(pts, t, c.width, c.height);
                reference.current = ok ? pts : [];
                calibratable(ok);
                ctx.save();
                ctx.strokeStyle = ok ? "#d3fa58" : "#ffffff";
                ctx.lineWidth = Math.max(2, c.height / 210);
                ctx.setLineDash([c.width * 0.026, c.width * 0.012]);
                for (const y of guides) {
                  ctx.beginPath();
                  ctx.moveTo(0, y * c.height);
                  ctx.lineTo(c.width, y * c.height);
                  ctx.stroke();
                }
                ctx.restore();
                setNote(ok ? "Hold still" : "Align head and floor");
                return;
              }
              if (
                continuity &&
                !continuity.checking &&
                frame.status !== "ready"
              )
                continuity = undefined;
              report(frame.status);
              const ready = frame.status === "ready";
              if (ready && mode === "setup" && !track.notified) {
                track.notified = true;
                current.current.onReady?.();
              }
              if (counting) {
                const status =
                  scale.current === undefined
                    ? "uncertain"
                    : current.current.guard.check(pts, frame, c.height, t);
                setScaleStatus(status);
                const result = track.meter.frame(
                  pts,
                  frame,
                  t,
                  c.height,
                  status === "ok" ? scale.current : undefined,
                  scale.current === undefined || status === "ok",
                );
                current.current.onProgress?.(
                  track.sweep(
                    ready && !command && !result.projectionLost
                      ? result.plot
                      : undefined,
                    t,
                  ),
                  ready &&
                    !command &&
                    !result.projectionLost &&
                    frame.counterReady === true,
                );
                if (continuity?.checking && ready) {
                  if (
                    frame.counterReady &&
                    result.plot &&
                    result.plot.phase === "ready"
                  )
                    track.meter.afterQuestion(continuity.segment);
                  continuity = undefined;
                }
                const overlay = result.projectionLost
                  ? { ...frame, angleDeg: undefined }
                  : familyOf(move) === "raise" && result.plot
                    ? {
                        ...frame,
                        joint: result.plot.joint,
                        angleDeg: result.plot.degrees,
                      }
                    : frame;
                track.draw(ctx, pts, move, overlay, t, true);
                if (
                  !result.plot ||
                  frame.rep ||
                  track.lastAngle !== result.plot.degrees ||
                  t - track.plotted >= 90
                ) {
                  setPlot(result.plot);
                  track.plotted = t;
                  track.lastAngle = result.plot?.degrees;
                }
                if (!ready || !onControl) track.finish.clear();
                const completed = track.finish.read(
                  frame.rep
                    ? { sample: frame.sample, metrics: result.metrics }
                    : undefined,
                  !!command,
                  t,
                  controlFrame,
                );
                if (command) {
                  track.placement.reset();
                  if (frame.rep) continuity = undefined;
                  setNote(
                    "Hold to " + (command.action === "stop" ? "stop" : "pause"),
                  );
                  return;
                }
                if (completed) {
                  const m = completed.metrics;
                  const verify =
                    m?.biomechanics &&
                    checkInView(move, m, t, c.width, c.height);
                  continuity =
                    verify && m?.segment
                      ? {
                          id: move,
                          key: resetKey,
                          segment: m.segment,
                          verify,
                          checking: false,
                        }
                      : undefined;
                  onRep(completed.sample, m);
                }
                if (result.projectionLost) {
                  setNote("Show your arm side-on and return to the start");
                  return;
                }
              }
              const extra = track.placement.read(
                frame,
                pts,
                c.width,
                c.height,
                t,
              );
              const status = counting ? "Tracking movement" : "Camera ready";
              const hint =
                frame.status === "steady"
                  ? "Hold still for a moment"
                  : framingSpeech("en-IN", move, frame.status);
              setNote(
                !ready
                  ? frame.status === "empty"
                    ? moves[move].view + " view · Step fully into frame"
                    : hint
                  : extra
                    ? (counting ? "Tracking movement · " : "") + extra
                    : status +
                      (frame.angleDeg == null
                        ? ""
                        : " · " +
                          angleLabel(move) +
                          " ~" +
                          frame.angleDeg +
                          "°"),
                // Announce placement changes without reading a changing angle.
                ready && !extra ? status : undefined,
              );
              if (!ready || !counting) drawGuide(ctx, frame.progress);
            }
            if (!hand) return;
            ctx.lineWidth = 4;
            ctx.strokeStyle = "#d3fa58";
            ctx.fillStyle = "#fff";
            for (const { start, end } of GestureRecognizer.HAND_CONNECTIONS) {
              if (
                !pts[start] ||
                !pts[end] ||
                pts[start].visibility < 0.55 ||
                pts[end].visibility < 0.55
              )
                continue;
              const a = pts[start],
                b = pts[end];
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(a.x, a.y, 4, 0, 2 * Math.PI);
              ctx.fill();
            }
          } catch {
            lost();
          }
        };
        cancelFrames = watchVideoFrames(v, loop, () => {
          continuity = undefined;
          held = undefined;
          reference.current = [];
          // Hand practice and height guides can draw without an alignment.
          if (available === null) ctx.clearRect(0, 0, c.width, c.height);
          report(null);
          setNote(
            current.current.active && !document.hidden
              ? "Waiting for camera frames…"
              : "Tracking paused",
          );
        });
      } catch {
        lost();
      }
    }
    run();
    return release;
  }, [hand]);
  return (
    <>
      <div className="camera" data-alignment={alignment ?? undefined}>
        <div className="camera-image" style={zoom.style}>
          <video muted playsInline ref={video} />
          <canvas ref={canvas} />
        </div>
        {!bad && zoom.controls}
        <span aria-hidden="true">
          {bad && <CameraOff size={16} />}
          {alignment &&
            (alignment === "ready" ? (
              <CircleCheck size={17} />
            ) : (
              <ScanLine size={17} />
            ))}
          {note}
          {limited && onControl && !bad && " · Hand controls unavailable"}
        </span>
        <div className="spoken-status" role="status">
          {announcement}
          {limited && onControl && !bad && " · Hand controls unavailable"}
        </div>
      </div>
      {detailed && !bad && (
        <HeightScale
          key={id + ":" + resolution}
          canCalibrate={canCalibrate}
          counting={counting || mode !== "preview"}
          onChange={(cm) => {
            guard.reset();
            if (cm)
              guard.capture(reference.current, canvas.current?.height ?? 0);
            setScaleStatus("uncertain");
            scale.current = cm;
          }}
          onLines={(value) => {
            if (value) zoomHandle?.current?.("reset");
            lines.current = value;
            reference.current = [];
            calibratable(false);
          }}
        />
      )}
      {detailed && counting && !bad && (
        <LiveForm
          id={id}
          trial={trial}
          comparison={comparison}
          cueStatus={cueStatus}
          voiceQuestions={voiceQuestions && !limited}
          plot={plot}
          lang={lang}
          scaleStatus={scale.current === undefined ? "off" : scaleStatus}
        />
      )}
    </>
  );
}

// Paint in the video coordinate system. The preview can be letterboxed.
function drawGuide(ctx: CanvasRenderingContext2D, progress: number) {
  const { width: w, height: h } = ctx.canvas;
  const unit = Math.min(w, h),
    d = unit * 0.04,
    len = unit * 0.08;
  ctx.save();
  ctx.strokeStyle = progress === 1 ? "#d3fa58" : "#fff";
  ctx.lineWidth = Math.max(2, unit * 0.005);
  ctx.lineCap = "round";
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      const x = i > 0 ? d : w - d,
        y = j > 0 ? d : h - d;
      ctx.beginPath();
      ctx.moveTo(x + i * len, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y + j * len);
      ctx.stroke();
    }
  if (progress > 0) {
    ctx.strokeStyle = "#d3fa58";
    ctx.beginPath();
    ctx.moveTo(w / 2 - unit * 0.18 * progress, d);
    ctx.lineTo(w / 2 + unit * 0.18 * progress, d);
    ctx.stroke();
  }
  ctx.restore();
}
