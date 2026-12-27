import { useEffect, useMemo, useRef, useState } from "react";
import { motionTracker, type MotionRep } from "./motion";
import { maxFrameGapMs } from "./tracker";
import {
  calibrationGate,
  calibrationText,
  type CalibrationStatus,
} from "./calibration";
import { handTestId, moves } from "./domain";
import { handTracker } from "./hand";
import { gestureControl, type GestureControl } from "./gestureControl";
import type { GestureRecognizer as HandDetector } from "@mediapipe/tasks-vision";
import { CameraOff } from "lucide-react";
type Detector = import("@mediapipe/tasks-vision").PoseLandmarker | HandDetector;
export function Camera({
  id,
  active,
  counting,
  resetKey,
  calibrate = false,
  onCalibration,
  onRep,
  onTracking,
  onControl,
  onReady,
  onFailure,
}: {
  id: number;
  active: boolean;
  counting: boolean;
  resetKey: string;
  calibrate?: boolean;
  onCalibration?: (status: CalibrationStatus) => void;
  onRep: (sample?: MotionRep) => void;
  onTracking?: (available: boolean) => void;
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
    () => ({ pose: motionTracker(id), hand: handTracker() }),
    [id, resetKey, active, counting],
  );
  const props = {
    id,
    active,
    counting,
    track,
    calibrate,
    onCalibration,
    onRep,
    onTracking,
    onControl,
    onReady,
    onFailure,
  };
  const current = useRef(props);
  current.current = props;
  const [note, setNote] = useState("Opening camera…");
  const [bad, setBad] = useState(false);
  const [limited, setLimited] = useState(false);
  useEffect(() => {
    let done = false,
      stream: MediaStream | undefined,
      detector: Detector | undefined,
      controls: HandDetector | undefined,
      raf = 0;
    const v = video.current!,
      c = canvas.current!,
      ctx = c.getContext("2d")!;
    let available = false;
    function report(next: boolean) {
      if (available === next) return;
      available = next;
      if (!next) ctx.clearRect(0, 0, c.width, c.height);
      current.current.onTracking?.(next);
    }
    const release = () => {
      done = true;
      report(false);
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
        const connections = hand
          ? GestureRecognizer.HAND_CONNECTIONS
          : PoseLandmarker.POSE_CONNECTIONS;
        if (hand && current.current.active && !document.hidden)
          current.current.onReady?.();
        let last = -1,
          videoTime = -1,
          controlFrame = -Infinity,
          requested = false,
          read = gestureControl(),
          held: ReturnType<typeof read>;
        const gate = calibrationGate();
        let setup = false,
          setupMove = -1,
          setupReady = false;
        const resetSetup = () => {
          gate.reset();
          setupReady = false;
        };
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
              calibrate,
              onCalibration,
              onRep,
              onControl,
            } = current.current;
            if (setup !== calibrate || setupMove !== move) {
              resetSetup();
              setup = calibrate;
              setupMove = move;
            }
            if (!active || document.hidden) {
              resetSetup();
              report(false);
              setNote("Tracking paused");
              return;
            }
            if (t - last < 50) return;
            if (v.readyState < 2 || v.currentTime === videoTime) {
              if (t - last > maxFrameGapMs) {
                resetSetup();
                report(false);
                if (calibrate) onCalibration?.("waiting");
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
              resetSetup();
              if (calibrate) onCalibration?.("waiting");
              // Discard a partial cycle as soon as a command pose appears.
              if (hand) track.hand(undefined, undefined, t);
              else track.pose([], t);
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
              report(visible);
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
            } else if (calibrate) {
              // Do not bank a preview movement or open a microphone window from
              // a transient detection. Stop gestures still work at setup time.
              report(false);
              track.pose([], t);
              const status = gate.frame(move, result.landmarks[0] || [], t);
              onCalibration?.(status);
              setNote(calibrationText[status]);
              if (status === "ready" && !setupReady) {
                setupReady = true;
                current.current.onReady?.();
              }
            } else {
              const frame = track.pose(pts, t);
              report(frame.available);
              if (counting && frame.rep) onRep(frame.sample);
              setNote(
                !frame.available
                  ? moves[move].view + " view · Step fully into frame"
                  : counting && frame.needsStart
                    ? "Return to the starting position to count"
                    : frame.angleDeg == null
                      ? "Tracking movement"
                      : "Tracking movement · " +
                        (move === 0 ? "Knee" : "Elbow") +
                        " ~" +
                        frame.angleDeg +
                        "°",
              );
            }
            ctx.lineWidth = 4;
            ctx.strokeStyle = "#ff7641";
            ctx.fillStyle = "#fff";
            for (const { start, end } of connections) {
              if (
                (!hand && (start < 11 || end < 11)) ||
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
    <div className="camera">
      <video muted playsInline ref={video} />
      <canvas ref={canvas} />
      <span>
        {bad && <CameraOff size={16} />}
        {note}
        {limited && onControl && !bad && " · Hand controls unavailable"}
      </span>
    </div>
  );
}
