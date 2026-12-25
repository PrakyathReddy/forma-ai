import { useEffect, useRef, useState } from "react";
import { counter, phase } from "./tracker";
import { moves } from "./domain";
import { CameraOff } from "lucide-react";
type Detector = import("@mediapipe/tasks-vision").PoseLandmarker;
export function Camera({
  id,
  active,
  onRep,
}: {
  id: number;
  active: boolean;
  onRep: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef({ id, active, onRep });
  current.current = { id, active, onRep };
  const [note, setNote] = useState("Opening camera…");
  const [bad, setBad] = useState(false);
  useEffect(() => {
    let done = false,
      stream: MediaStream | undefined,
      detector: Detector | undefined,
      raf = 0;
    const v = video.current!,
      c = canvas.current!,
      ctx = c.getContext("2d")!;
    const release = () => {
      stream?.getTracks().forEach((t) => t.stop());
      cancelAnimationFrame(raf);
      detector?.close();
      detector = undefined;
    };
    async function run() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 960 } },
          audio: false,
        });
        if (done) return release();
        v.srcObject = stream;
        await v.play();
        setNote("Loading motion tracking…");
        const { PoseLandmarker, FilesetResolver } =
          await import("@mediapipe/tasks-vision");
        const files = await FilesetResolver.forVisionTasks("/wasm");
        if (done) return;
        detector = await PoseLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: "/pose.task" },
          runningMode: "VIDEO",
          numPoses: 1,
        });
        if (done) return release();
        let track = counter(),
          last = -1,
          prev = -1;
        const loop = (t: number) => {
          try {
            if (done || !detector) return;
            raf = requestAnimationFrame(loop);
            if (!current.current.active) {
              track = counter();
              setNote("Tracking paused");
              return;
            }
            if (v.readyState < 2 || t - last < 50) return;
            last = t;
            const move = current.current.id;
            if (move !== prev) {
              prev = move;
              track = counter();
            }
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            const pts =
              detector
                .detectForVideo(v, t)
                .landmarks[0]?.map((k) => ({
                  ...k,
                  x: k.x * c.width,
                  y: k.y * c.height,
                })) || [];
            const stage = phase(move, pts);
            if (track(stage, t)) current.current.onRep();
            setNote(
              stage === "missing"
                ? moves[move].view + " view · Step fully into frame"
                : "Tracking movement",
            );
            ctx.lineWidth = 4;
            ctx.strokeStyle = "#ff7641";
            ctx.fillStyle = "#fff";
            for (const { start, end } of PoseLandmarker.POSE_CONNECTIONS) {
              if (
                start < 11 ||
                end < 11 ||
                !pts[start] ||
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
            release();
            setBad(true);
            setNote(
              "Tracking stopped. Use manual counting or reopen the camera.",
            );
          }
        };
        raf = requestAnimationFrame(loop);
      } catch {
        release();
        if (!done) {
          setBad(true);
          setNote("Camera unavailable. Check permissions or count manually.");
        }
      }
    }
    run();
    return () => {
      done = true;
      release();
    };
  }, []);
  return (
    <div className="camera">
      <video muted playsInline ref={video} />
      <canvas ref={canvas} />
      <span>
        {bad && <CameraOff size={16} />}
        {note}
      </span>
    </div>
  );
}
