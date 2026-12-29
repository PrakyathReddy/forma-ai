import { createHash } from "node:crypto";
import { isIP } from "node:net";

// CloudFront replaces this header with the viewer address before signing.
// Use rotating pseudonyms for quota keys. Never persist audio or a raw IP.
export function counters(ip, now, table) {
  if (!isIP(ip))
    throw Object.assign(new Error("No viewer address"), { statusCode: 403 });
  const minute = Math.floor(now / 60);
  const day = Math.floor(now / 86400);
  const viewer = createHash("sha256")
    .update(day + "/" + ip)
    .digest("hex");
  function count(key, limit, expiry) {
    return {
      Update: {
        TableName: table,
        Key: { bucket: { S: key } },
        UpdateExpression: "SET #ttl = :ttl ADD #calls :one",
        ConditionExpression: "attribute_not_exists(#calls) OR #calls < :limit",
        ExpressionAttributeNames: { "#ttl": "expires", "#calls": "calls" },
        ExpressionAttributeValues: {
          ":one": { N: "1" },
          ":limit": { N: String(limit) },
          ":ttl": { N: String(expiry) },
        },
      },
    };
  }
  return [
    count("minute/" + minute + "/" + viewer, 30, (minute + 1) * 60),
    // Several judges can share one public IP. Keep the burst cap independent.
    count("day/" + day + "/" + viewer, 1200, (day + 1) * 86400),
    count("total/" + day, 5000, (day + 1) * 86400),
  ];
}

export function gateOpen(comment, now) {
  const match = /^Imagine API paused until UTC epoch second (\d+)$/.exec(
    comment ?? "",
  );
  return !!match && now >= Number(match[1]);
}

let clients;
async function services() {
  const [cf, ssm, ddb] = await Promise.all([
    import("@aws-sdk/client-cloudfront"),
    import("@aws-sdk/client-ssm"),
    import("@aws-sdk/client-dynamodb"),
  ]);
  const edge = new cf.CloudFrontClient({});
  const parameters = new ssm.SSMClient({});
  const usage = new ddb.DynamoDBClient({});
  return {
    gate: async () => {
      const result = await edge.send(
        new cf.DescribeFunctionCommand({
          Name: process.env.GATE,
          Stage: "LIVE",
        }),
      );
      return result.FunctionSummary?.FunctionConfig?.Comment;
    },
    key: async (path = process.env.KEY_PATH) => {
      const result = await parameters.send(
        new ssm.GetParameterCommand({
          Name: path,
          WithDecryption: true,
        }),
      );
      return result.Parameter?.Value;
    },
    debit: (items) =>
      usage.send(new ddb.TransactWriteItemsCommand({ TransactItems: items })),
  };
}

let gate,
  checkedAt = 0,
  key,
  fetchedAt = 0;
export async function authorize(event) {
  const now = Math.floor(Date.now() / 1000);
  const items = counters(event.headers["x-forma-ip"], now, process.env.USAGE);
  const aws = await (clients ??= services());
  try {
    if (now - checkedAt >= 60) {
      gate = await aws.gate();
      checkedAt = now;
    }
    if (!gateOpen(gate, now)) throw new Error("Spending paused");
    await aws.debit(items);
    if (!key || now - fetchedAt >= 300) {
      key = await aws.key();
      fetchedAt = now;
    }
    return key;
  } catch (err) {
    const limited =
      err.name === "TransactionCanceledException" &&
      err.CancellationReasons?.some((r) => r.Code === "ConditionalCheckFailed");
    if (!limited) console.warn("Forma access unavailable", err.name);
    throw Object.assign(new Error("Access unavailable"), {
      statusCode: limited ? 429 : 503,
    });
  }
}

// Separate from the Models key and loaded only for an authorized connect.
export async function voiceAgentKey() {
  if (!process.env.VOICE_KEY_PATH) return;
  const aws = await (clients ??= services());
  return aws.key(process.env.VOICE_KEY_PATH);
}
