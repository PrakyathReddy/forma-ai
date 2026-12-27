import { useEffect, useMemo, useRef, useState } from "react";
import type { MotionRep } from "./motion";
import { calibratedTracker, type Alignment } from "./calibration";
import { framingSpeech } from "./framingCopy";
import { poseOverlay } from "./poseOverlay";
import { maxFrameGapMs } from "./tracker";
import { handTestId, moves } from "./domain";
import { handTracker } from "./hand";
import { gestureControl, type GestureControl } from "./gestureControl";
import type { GestureRecognizer as HandDetector } from "@mediapipe/tasks-vision";
import { CameraOff, ScanLine, CircleCheck } from "lucide-react";
type Detector = import("@mediapipe/tasks-vision").PoseLandmarker | HandDetector;
export function Camera({
  id,
  active,
  counting,
  resetKey,
  onRep,
  onAlignment,
  mode = "preview",
  onControl,
  onReady,
  onFailure,
}: {
  id: number;
  active: boolean;
  counting: boolean;
  resetKey: string;
  onRep: (sample?: MotionRep) => void;
  onAlignment?: (state: Alignment | null) => void;
  mode?: "preview" | "setup" | "paused";
  onControl?: (action: GestureControl) => void;
  onReady?: () => void;
  onFailure?: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const hand = id === handTestId;
  // Preview, pauses and set changes invalidate partial reps. Keep the
  // detector and stream alive when only the counting state changes.
  const track = useMemo(
    () => ({
      pose: calibratedTracker(id, counting),
      hand: handTracker(),
      notified: false,
      draw: poseOverlay(),
    }),
    [id, resetKey, active, counting, mode],
  );
  const props = {
    id,
    active,
    counting,
    track,
    onRep,
    onAlignment,
    mode,
    onControl,
    onReady,
    onFailure,
  };
  const current = useRef(props);
  current.current = props;
  const [note, setNote] = useState("Opening camera…");
  const [bad, setBad] = useState(false);
  const [limited, setLimited] = useState(false);
  const [alignment, setAlignment] = useState<Alignment | null>(null);
  useEffect(() => {
    let done = false,
      stream: MediaStream | undefined,
      detector: Detector | undefined,
      controls: HandDetector | undefined,
      raf = 0;
    const v = video.current!,
      c = canvas.current!,
      ctx = c.getContext("2d")!;
    let available: Alignment | null = null;
    function report(next: Alignment | null) {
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
      cancelAnimationFrame(raf);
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
          video: { facingMode: "user", width: { ideal: 960 } },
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
        let last = -1,
          videoTime = -1,
          controlFrame = -Infinity,
          requested = false,
          read = gestureControl(),
          held: ReturnType<typeof read>;
        // Body workouts sample hands on the same stream at most 8 times a
        // second. A missing optional model must never disable pose counting.
        function limitedControls() {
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
            raf = requestAnimationFrame(loop);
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
              report(null);
              setNote("Tracking paused");
              return;
            }
            if (t - last < 50) return;
            if (v.readyState < 2 || v.currentTime === videoTime) {
              if (t - last > maxFrameGapMs) {
                report(null);
                setNote("Waiting for camera frames…");
              }
              return;
            }
            last = t;
            videoTime = v.currentTime;
            c.width = v.videoWidth;
            c.height = v.videoHeight;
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
                held = read(controls.recognizeForVideo(v, t), t);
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
            if (held) {
              // Discard a partial cycle as soon as a command pose appears.
              if (hand) track.hand(undefined, undefined, t);
              else {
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
                held.latched ? "Release gesture" : "Hold to " + held.action,
              );
            } else if ("gestures" in result) {
              const visible =
                pts.length === 21 && pts.every((p) => p.visibility > 0);
              const gesture = visible ? result.gestures[0]?.[0] : undefined;
              const frame = track.hand(
                gesture,
                result.handedness[0]?.[0]?.categoryName,
                t,
              );
              if (counting && frame.rep) onRep();
              setNote(
                !counting
                  ? "Counting paused"
                  : !visible
                    ? "Show one whole hand"
                    : {
                        open: "Show your open palm",
                        close: "Make a loose fist",
                        reopen: "Open your hand again",
                      }[frame.step],
              );
            } else if (mode === "paused") {
              report(null);
              setNote("Counting paused");
            } else {
              const frame = track.pose(pts, t, c.width, c.height);
              track.draw(ctx, pts, move, frame, t, true);
              report(frame.status);
              const ready = frame.status === "ready";
              if (ready && mode === "setup" && !track.notified) {
                track.notified = true;
                current.current.onReady?.();
              }
              if (counting && frame.rep) onRep(frame.sample);
              const hint =
                frame.status === "steady"
                  ? "Hold still for a moment"
                  : framingSpeech("en-IN", move, frame.status);
              setNote(
                !ready
                  ? frame.status === "empty"
                    ? moves[move].view + " view · Step fully into frame"
                    : hint
                  : (counting ? "Tracking movement" : "Camera ready") +
                      (frame.angleDeg == null
                        ? ""
                        : " · " +
                          (move === 0 ? "Knee" : "Elbow") +
                          " ~" +
                          frame.angleDeg +
                          "°"),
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
        raf = requestAnimationFrame(loop);
      } catch {
        lost();
      }
    }
    run();
    return release;
  }, [hand]);
  return (
    <div className="camera" data-alignment={alignment ?? undefined}>
      <video muted playsInline ref={video} />
      <canvas ref={canvas} />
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
        {alignment === "ready"
          ? counting
            ? "Tracking movement"
            : "Camera ready"
          : note}
        {limited && onControl && !bad && " · Hand controls unavailable"}
      </div>
    </div>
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
