import { counters } from "./access.mjs";

// Lambda instances share one table. The auth router checks expiry on every
// read because DynamoDB's TTL cleanup is asynchronous.
export function sessionStore(ddb, client, table) {
  const key = (id) => ({ bucket: { S: id } });
  const read = (item) => item && JSON.parse(item.record.S);
  return {
    async put(id, value) {
      await client.send(
        new ddb.PutItemCommand({
          TableName: table,
          Item: {
            ...key(id),
            expires: { N: String(value.expires) },
            record: { S: JSON.stringify(value) },
          },
        }),
      );
    },
    async get(id) {
      const { Item } = await client.send(
        new ddb.GetItemCommand({
          TableName: table,
          Key: key(id),
          ConsistentRead: true,
        }),
      );
      return read(Item);
    },
    async take(id) {
      // Consume a challenge exactly once even across concurrent workers.
      const { Attributes } = await client.send(
        new ddb.DeleteItemCommand({
          TableName: table,
          Key: key(id),
          ReturnValues: "ALL_OLD",
        }),
      );
      return read(Attributes);
    },
    async throttle(ip, now) {
      // The minute counter lives in the session table, separate from AI usage.
      const [{ Update }] = counters(ip, now, table);
      try {
        await client.send(new ddb.UpdateItemCommand(Update));
      } catch (err) {
        if (err.name === "ConditionalCheckFailedException")
          throw Object.assign(new Error("Sign-in limit"), { statusCode: 429 });
        throw err;
      }
    },
  };
}

let store;
export async function authStore(event) {
  if (!store) {
    const ddb = await import("@aws-sdk/client-dynamodb");
    store = sessionStore(ddb, new ddb.DynamoDBClient({}), process.env.SESSIONS);
  }
  if (
    event.rawPath === "/api/auth/challenge" ||
    event.rawPath === "/api/auth/google"
  )
    await store.throttle(
      event.headers["x-forma-ip"],
      Math.floor(Date.now() / 1000),
    );
  return store;
}
