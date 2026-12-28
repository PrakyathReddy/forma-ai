import { deflateRawSync, inflateRawSync } from "node:zlib";

// Match the local and hosted limits. Leave 1 KiB for the account key,
// revision, deletion marker, and attribute names in a 400 KiB DynamoDB item.
const rawLimit = 1024 * 1024;
const compressedLimit = 399 * 1024;
export const syncBodyLimit = rawLimit + 4096;

export function packWorkout(data) {
  if (data === null) return null;
  const json = JSON.stringify(data);
  if (Buffer.byteLength(json) <= rawLimit) {
    const compressed = deflateRawSync(json);
    if (compressed.length <= compressedLimit) return compressed;
  }
  throw Object.assign(new Error("Workout data too large"), { statusCode: 413 });
}

export function snapshot(revision = 0, reset = 0, payload = null) {
  const data =
    payload === null
      ? null
      : JSON.parse(
          inflateRawSync(payload, { maxOutputLength: rawLimit }).toString(),
        );
  return { revision, reset, data };
}

export function workoutStore(ddb, client, table) {
  function key(id) {
    return { TableName: table, Key: { account: { S: id } } };
  }

  return {
    async get(id) {
      const { Item } = await client.send(
        new ddb.GetItemCommand({ ...key(id), ConsistentRead: true }),
      );
      return Item
        ? snapshot(
            Number(Item.revision.N),
            Number(Item.reset.N),
            Item.payload?.B,
          )
        : snapshot();
    },
    async put(id, expected, data) {
      const payload = packWorkout(data);
      // Preserve the last erase revision through all subsequent edits. A
      // stale device cannot insert into a deleted slot as if it were new.
      const names = { "#v": "revision", "#reset": "reset", "#data": "payload" };
      const values = { ":next": { N: String(expected + 1) } };
      if (expected !== 0) values[":current"] = { N: String(expected) };
      if (payload) {
        values[":data"] = { B: payload };
        values[":zero"] = { N: "0" };
      }
      try {
        const { Attributes } = await client.send(
          new ddb.UpdateItemCommand({
            ...key(id),
            ConditionExpression:
              expected === 0 ? "attribute_not_exists(#v)" : "#v = :current",
            UpdateExpression: payload
              ? "SET #v = :next, #reset = if_not_exists(#reset, :zero), #data = :data"
              : "SET #v = :next, #reset = :next REMOVE #data",
            ExpressionAttributeNames: names,
            ExpressionAttributeValues: values,
            ReturnValues: "ALL_NEW",
          }),
        );
        return {
          revision: expected + 1,
          reset: Number(Attributes.reset.N),
          data,
        };
      } catch (err) {
        if (err.name === "ConditionalCheckFailedException") return null;
        throw err;
      }
    },
  };
}

let hosted;
export async function hostedWorkouts(table) {
  if (!hosted) {
    const ddb = await import("@aws-sdk/client-dynamodb");
    hosted = workoutStore(ddb, new ddb.DynamoDBClient({}), table);
  }
  return hosted;
}
