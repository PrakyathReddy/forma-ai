import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createHandler } from "../hosting/handler.mjs";
import { syncBodyLimit, workoutStore } from "../hosting/workouts.mjs";
import { localWorkoutStore } from "../sync-store.mjs";

// Match the subset of DynamoDB's conditional updates used by this adapter.
// Each simulated worker has a fresh adapter and a shared table.
function hosted() {
  const rows = new Map();
  class GetItemCommand {
    constructor(input) {
      this.input = input;
    }
  }
  class UpdateItemCommand extends GetItemCommand {}
  const client = {
    async send(command) {
      const req = command.input;
      assert.equal(req.TableName, "workouts");
      const key = req.Key.account.S;
      const current = rows.get(key);
      if (!(command instanceof UpdateItemCommand)) {
        assert.equal(req.ConsistentRead, true);
        return { Item: current };
      }
      const values = req.ExpressionAttributeValues;
      assert.equal(req.ReturnValues, "ALL_NEW");
      assert.deepEqual(req.ExpressionAttributeNames, {
        "#v": "revision",
        "#reset": "reset",
        "#data": "payload",
      });
      assert.equal(
        req.ConditionExpression,
        values[":current"] ? "#v = :current" : "attribute_not_exists(#v)",
      );
      if (current?.revision.N !== values[":current"]?.N)
        throw Object.assign(new Error("conflict"), {
          name: "ConditionalCheckFailedException",
        });
      const revision = values[":next"];
      const payload = values[":data"];
      assert.match(
        req.UpdateExpression,
        payload
          ? /if_not_exists\(#reset, :zero\)/
          : /#reset = :next REMOVE #data/,
      );
      const row = payload
        ? { revision, payload, reset: current?.reset ?? values[":zero"] }
        : { revision, reset: revision };
      rows.set(key, row);
      return { Attributes: row };
    },
  };
  return () =>
    workoutStore({ GetItemCommand, UpdateItemCommand }, client, "workouts");
}

function local(t) {
  const directory = mkdtempSync(join(tmpdir(), "forma-sync-"));
  t.after(() => rmSync(directory, { recursive: true }));
  const open = () => localWorkoutStore(directory);
  return { open, directory };
}

for (const type of ["SQLite", "DynamoDB adapter"]) {
  test(
    type +
      " isolates accounts and atomically rejects conflicting saves and stale erases",
    async (t) => {
      const open = type === "SQLite" ? local(t).open : hosted();
      const first = open(),
        second = open();
      try {
        assert.deepEqual(await first.get("a"), {
          revision: 0,
          reset: 0,
          data: null,
        });
        assert.equal(await first.put("a", 8, {}), null);
        const data = { title: "తెలుగు", progress: 3 };
        const initial = { revision: 1, reset: 0, data };
        assert.deepEqual(await first.put("a", 0, data), initial);
        assert.equal(await second.put("a", 0, {}), null);
        assert.deepEqual(await second.get("a"), initial);
        assert.deepEqual(await second.get("b"), {
          revision: 0,
          reset: 0,
          data: null,
        });
        await second.put("b", 0, { private: true });
        const changes = await Promise.all([
          first.put("a", 1, { progress: 4 }),
          second.put("a", 1, { progress: 5 }),
        ]);
        assert.equal(changes.filter(Boolean).length, 1);
        assert.deepEqual(await first.get("a"), changes.find(Boolean));
        assert.equal(await first.put("a", 1, null), null);
        const deleted = { revision: 3, reset: 3, data: null };
        assert.deepEqual(await second.put("a", 2, null), deleted);
        assert.deepEqual(await first.get("a"), deleted);
        assert.equal(await first.put("a", 0, data), null);
        assert.equal(await first.put("a", 2, data), null);
        assert.deepEqual(await second.put("a", 3, {}), {
          revision: 4,
          reset: 3,
          data: {},
        });
        assert.deepEqual(await first.get("b"), {
          revision: 1,
          reset: 0,
          data: { private: true },
        });
        assert.deepEqual(await first.put("new", 0, null), {
          revision: 1,
          reset: 1,
          data: null,
        });
      } finally {
        first.close?.();
        second.close?.();
      }
    },
  );

  test(
    type +
      " enforces raw and compressed limits without truncating the previous revision",
    async (t) => {
      const db = type === "SQLite" ? localWorkoutStore(":memory:") : hosted()();
      try {
        const data = { x: "a".repeat(1024 * 1024 - 8) };
        const first = await db.put("a", 0, data);
        assert.deepEqual(await db.get("a"), first);
        for (const x of [
          data.x + "a",
          randomBytes(440 * 1024).toString("base64"),
        ]) {
          await assert.rejects(db.put("a", 1, { x }), { statusCode: 413 });
          assert.deepEqual(await db.get("a"), first);
        }
      } finally {
        db.close?.();
      }
    },
  );
}

test("local data survives a restart outside the project with private storage permissions", async (t) => {
  const { open, directory } = local(t);
  const db = open();
  const saved = await db.put("member", 0, { note: "test" });
  await db.put("other", 0, null);
  db.close();
  assert.equal(statSync(directory).mode & 0o077, 0);
  assert.equal(statSync(join(directory, "workouts.sqlite")).mode & 0o077, 0);
  const fresh = open();
  try {
    assert.deepEqual(await fresh.get("member"), saved);
    assert.deepEqual(await fresh.get("other"), {
      revision: 1,
      reset: 1,
      data: null,
    });
  } finally {
    fresh.close();
  }
});

test("only sync gets the larger account payload budget and skips the coach", async () => {
  let auth = 0,
    coach = 0;
  const handler = createHandler(
    () => coach++,
    () => {
      auth++;
      throw new Error("Unavailable");
    },
  );
  const request = async (path, size) => {
    const response = await handler({
      version: "2.0",
      rawPath: "/api/auth/" + path,
      requestContext: { http: { method: "POST" } },
      headers: {
        origin: "https://forma.beyondmatter.ai",
        "x-forma": "1",
        "content-type": "application/json",
      },
      body: "{}".padEnd(size),
    });
    assert.equal(response.headers["cache-control"], "no-store");
    return response.statusCode;
  };
  assert.equal(await request("session", 13 * 1024), 413);
  assert.equal(await request("sync", syncBodyLimit + 1), 413);
  assert.equal(await request("sync", syncBodyLimit), 503);
  assert.equal(auth, 1);
  assert.equal(coach, 0);
});
