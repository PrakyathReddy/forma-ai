import { Search } from "lucide-react";
import { moves } from "./domain";
import { scored, angleLabel } from "./movementProfiles";
import { hasStudy3D } from "./study3d";

export function singleTitle(id: number) {
  // A one-set title shares the 40-character plan limit. The full exercise
  // name always comes from its id, regardless of how the plan is titled.
  const { name: fullName } = moves[id];
  const name =
    fullName.length > 40 ? fullName.replace(/^Standing /, "") : fullName;
  return name.length <= 40
    ? name
    : "Single set · " + moves[id].gear + " " + moves[id].family;
}
const groups = new Map<string, number[]>();
for (const [id, m] of moves.entries()) {
  if (!scored(id)) continue;
  const key =
    (
      {
        squat: "Squats",
        hinge: "Hip hinges",
        raise: "Raises",
        press: "Overhead presses",
        curl: "Curls",
        pushup: "Push-ups",
        row: "Rows",
        pulldown: "Pulldowns",
      } as Record<string, string>
    )[m.family] ?? m.group;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key)!.push(id);
}
export const groupedMoves = [...groups];

const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export function matchesMove(id: number, query: string) {
  const move = moves[id];
  const terms = [
    move.name,
    move.slug,
    move.family,
    move.gear,
    move.group,
    move.view,
  ].map(normalize);
  return query
    .trim()
    .split(/\s+/)
    .every((word) => {
      const key = normalize(word);
      return terms.some(
        (t) =>
          t.includes(key) ||
          (key.length > 4 && key.endsWith("s") && t.includes(key.slice(0, -1))),
      );
    });
}

export function MoveSearch({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  return (
    <div className="move-search">
      <Search size={17} aria-hidden />
      <input
        type="search"
        aria-label={label}
        placeholder="Search exercises"
        value={value}
        onChange={(e) => onChange(e.currentTarget.value)}
      />
    </div>
  );
}

export function ProfileInfo({ id }: { id: number }) {
  const move = moves[id];
  const measured = scored(id);
  const joint = angleLabel(id);
  return (
    <div className="profile-info">
      <b>
        {move.view} camera view ·{" "}
        {measured ? joint + " motion" : "Rep counting"}
      </b>
      <span>
        {measured
          ? "Rep match compares your range and tempo with three steady reps and includes movement control."
          : "This movement supports rep counting only."}
        {!hasStudy3D(id) && " Beta tracking uses visible movement only."}
      </span>
    </div>
  );
}
