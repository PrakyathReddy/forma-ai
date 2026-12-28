import {
  closeSync,
  constants,
  lstatSync,
  mkdirSync,
  openSync,
  realpathSync,
} from "node:fs";
import { homedir } from "node:os";
import { join, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { packWorkout, snapshot } from "./hosting/workouts.mjs";

function privatePath(directory) {
  if (directory === ":memory:") return directory;
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const stat = lstatSync(directory);
  const root = realpathSync(fileURLToPath(new URL(".", import.meta.url)));
  const folder = realpathSync(directory);
  if (
    !stat.isDirectory() ||
    stat.mode & 0o077 ||
    folder === root ||
    folder.startsWith(root + sep)
  )
    throw new Error("Choose a private workout directory outside the project.");
  const file = join(folder, "workouts.sqlite");
  closeSync(
    openSync(
      file,
      constants.O_RDWR | constants.O_CREAT | constants.O_NOFOLLOW,
      0o600,
    ),
  );
  const db = lstatSync(file);
  if (!db.isFile() || db.nlink !== 1 || db.mode & 0o077)
    throw new Error("The workout database must be a private file.");
  return file;
}

export function localWorkoutStore(directory = join(homedir(), ".forma-ai")) {
  const db = new DatabaseSync(privatePath(directory));
  db.exec(`
    PRAGMA busy_timeout=5000;
    PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS workouts (
      account TEXT PRIMARY KEY NOT NULL,
      revision INTEGER NOT NULL,
      reset INTEGER NOT NULL,
      payload BLOB
    ) STRICT;
  `);
  const read = db.prepare(
    "SELECT revision, reset, payload FROM workouts WHERE account = ?",
  );
  // Each write, including its revision check, is a single atomic statement.
  const create = db.prepare(`
    INSERT INTO workouts VALUES (?, 1, ?, ?)
    ON CONFLICT (account) DO NOTHING RETURNING reset
  `);
  const update = db.prepare(`
    UPDATE workouts SET revision = revision + 1,
      reset = CASE WHEN ? THEN revision + 1 ELSE reset END, payload = ?
    WHERE account = ? AND revision = ? RETURNING reset
  `);

  return {
    async get(id) {
      const row = read.get(id);
      return row ? snapshot(row.revision, row.reset, row.payload) : snapshot();
    },
    async put(id, expected, data) {
      const payload = packWorkout(data);
      const row =
        expected === 0
          ? create.get(id, data === null ? 1 : 0, payload)
          : update.get(data === null ? 1 : 0, payload, id, expected);
      return row ? { revision: expected + 1, reset: row.reset, data } : null;
    },
    close: () => db.close(),
  };
}
