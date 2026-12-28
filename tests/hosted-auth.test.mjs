import assert from "node:assert/strict";
import test from "node:test";
import { localSessions } from "../auth.mjs";
import { createHandler } from "../hosting/handler.mjs";
import { sessionStore } from "../hosting/sessions.mjs";

function request(route, cookies = []) {
  return {
    version: "2.0",
    rawPath: "/api/auth/" + route,
    requestContext: { http: { method: "POST", sourceIp: "192.0.2.1" } },
    headers: {
      origin: "https://forma.beyondmatter.ai",
      "x-forma": "1",
      "content-type": "application/json",
    },
    body: "{}",
    cookies,
  };
}

test("hosted sign-in is opt-in, validates requests first and never charges the coach", async () => {
  let coach = 0,
    attempts = 0;
  const getClient = () => coach++;
  const auth = createHandler(getClient, () => {
    attempts++;
    throw Object.assign(new Error("internal limit"), { statusCode: 429 });
  });
  const event = request("challenge");
  assert.equal((await createHandler(getClient)(event)).statusCode, 403);
  for (const other of [
    request("unknown"),
    { ...event, rawQueryString: "a=1" },
    { ...event, headers: { ...event.headers, origin: "https://example.com" } },
  ])
    assert.equal((await auth(other)).statusCode, 403);
  const limited = await auth(event);
  assert.equal(limited.statusCode, 429);
  assert.doesNotMatch(limited.body, /internal/);
  assert.equal(attempts, 1);
  assert.equal(coach, 0);
});

test("Lambda v2 passes secure cookies across instances and removes outstanding challenges on logout", async () => {
  const store = localSessions();
  let consumed;
  const getAuth = () => ({
    clientId: "123-test.apps.googleusercontent.com",
    store: {
      ...store,
      take(key) {
        consumed = store.take(key);
        return consumed;
      },
    },
  });
  const started = await createHandler(null, getAuth)(request("challenge"));
  assert.equal(started.statusCode, 200);
  assert.equal(started.headers["cache-control"], "no-store");
  assert.equal(started.headers["set-cookie"], undefined);
  assert.equal(started.cookies.length, 1);
  const [cookie] = started.cookies;
  assert.match(cookie, /^__Host-forma-challenge=/);
  for (const flag of ["Secure", "HttpOnly", "SameSite=Strict", "Path=/"])
    assert.ok(cookie.split("; ").includes(flag));
  const result = await createHandler(
    null,
    getAuth,
  )(request("logout", [cookie.split(";")[0]]));
  assert.equal(consumed.nonce, JSON.parse(started.body).nonce);
  assert.equal(result.cookies.length, 2);
  assert.ok(result.cookies.every((value) => value.includes("Max-Age=0")));
  assert.deepEqual(JSON.parse(result.body), { user: null });
});

test("session table uses TTL, consistent reads, atomic consumption and a separate minute limit", async () => {
  const commands = [];
  class Command {
    constructor(input) {
      commands.push(input);
    }
  }
  const sdk = {
    PutItemCommand: Command,
    GetItemCommand: Command,
    DeleteItemCommand: Command,
    UpdateItemCommand: Command,
  };
  const store = sessionStore(
    sdk,
    {
      send() {
        const last = commands.at(-1);
        if (last.UpdateExpression)
          throw Object.assign(new Error(), {
            name: "ConditionalCheckFailedException",
          });
        return { Item: commands[0].Item, Attributes: commands[0].Item };
      },
    },
    "Sessions",
  );
  const value = { nonce: "test", expires: 1234 };
  await store.put("challenge/key", value);
  assert.equal(commands[0].Item.expires.N, "1234");
  assert.deepEqual(await store.get("challenge/key"), value);
  assert.equal(commands[1].ConsistentRead, true);
  assert.deepEqual(await store.take("challenge/key"), value);
  assert.equal(commands[2].ReturnValues, "ALL_OLD");
  await assert.rejects(store.throttle("192.0.2.1", 60), { statusCode: 429 });
  assert.ok(commands.every((command) => command.TableName === "Sessions"));
  assert.doesNotMatch(JSON.stringify(commands[3]), /192\.0\.2\.1/);
});
