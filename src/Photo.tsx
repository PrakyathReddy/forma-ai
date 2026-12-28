import { curlId, moves, needsEquipment } from "./domain";
import { studies } from "./study3d";
import { studyPose } from "./kinematics";
import { Illustration } from "./MovementGuide";
export function Photo({ id }: { id: number }) {
  if (id >= studies.length) {
    // One static sheet avoids loading dozens of WebGL contexts in a grid.
    // See scripts/render-camera-gallery.mjs and public/library/LICENSE.txt.
    const index = id - studies.length,
      cells = 7;
    return (
      <div
        className="photo camera-thumb"
        role="img"
        aria-label={moves[id].name}
        style={{
          backgroundImage: 'url("/camera-gallery.jpg")',
          backgroundSize: cells * 100 + "% " + cells * 100 + "%",
          backgroundPosition:
            ((index % cells) * 100) / (cells - 1) +
            "% " +
            (Math.floor(index / cells) * 100) / (cells - 1) +
            "%",
        }}
      />
    );
  }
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
