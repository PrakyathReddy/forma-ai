import { curlId, moves, needsEquipment } from "./domain";
import { studyPose } from "./kinematics";
import { Illustration } from "./MovementGuide";
export function Photo({ id }: { id: number }) {
  // The original sprite contains only the first six movements.
  if (id === curlId || needsEquipment(id))
    return (
      <div
        className="photo"
        role="img"
        aria-label={moves[id].name}
        style={{
          position: "relative",
          overflow: "hidden",
          background: "radial-gradient(circle, #3d4d40, #141b17)",
          filter: "none",
        }}
      >
        <Illustration id={id} pose={studyPose(id, 0.39)} thumbnail />
      </div>
    );
  return (
    <div
      className="photo"
      role="img"
      aria-label={moves[id].name}
      style={{
        backgroundPosition:
          (id % 3) * 50 + "% " + Math.floor(id / 3) * 100 + "%",
      }}
    />
  );
}
