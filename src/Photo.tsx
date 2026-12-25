import { moves } from "./domain";
export function Photo({ id }: { id: number }) {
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
