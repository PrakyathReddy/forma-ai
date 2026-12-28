import { equipmentFor } from "./src/preparation.ts";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { moves, maxPlanItems } from "./src/domain.ts";

export const configuration = {
  name: "forma-station-planner",
  instructions: [
    "Prepare a workout station order using only the supplied movement IDs. Keep the first movement first. Return every ID once.",
    "Group by the requested priority (camera view or equipment). Minimize changes of that attribute between adjacent movements first. Then within each group minimize changes of the other attribute. Preserve original order on ties. Group repeated equipment or the same camera view even when separated in the original order.",
    "Do not give advice, add a movement or change exercise doses. Return only the order of integer IDs in the specified schema.",
  ].join(" "),
  settings: {
    version: 1,
    output_schema: {
      type: "object",
      additionalProperties: false,
      required: ["order"],
      properties: {
        order: {
          type: "array",
          items: { type: "integer" },
          maxItems: maxPlanItems,
          minItems: 1,
        },
      },
    },
  },
};
const base = "https://chat.sarvamclaw.sarvam.ai";
const identifier = (s) =>
  typeof s === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(s);
export async function request(key, path, body, signal) {
  if (!key) throw Error("Missing key");
  const res = await fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    redirect: "error",
    signal,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + key,
      "X-Panja-Origin": "managed_agents",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok)
    throw Object.assign(Error("Managed agent unavailable"), {
      statusCode: res.status,
    });
  return res.status === 204 ? {} : await res.json();
}
export function validPrep(input) {
  const { ids, priority } = input ?? {};
  return (
    ["view", "gear"].includes(priority) &&
    Array.isArray(ids) &&
    ids.length > 0 &&
    ids.length <= maxPlanItems &&
    new Set(ids).size === ids.length &&
    ids.every((n) => Number.isInteger(n) && moves[n]) &&
    Object.keys(input).every((k) =>
      ["ids", "priority", "loaded"].includes(k),
    ) &&
    (input.loaded === undefined ||
      (Array.isArray(input.loaded) &&
        input.loaded.length <= ids.length &&
        new Set(input.loaded).size === input.loaded.length &&
        input.loaded.every(
          (n) => ids.includes(n) && n >= 5 && moves[n].gear === "Bodyweight",
        )))
  );
}
export function verifiedOrder(input, order) {
  if (
    !validPrep(input) ||
    !Array.isArray(order) ||
    order.length !== input.ids.length ||
    new Set(order).size !== order.length ||
    order[0] !== input.ids[0] ||
    !order.every((id) => input.ids.includes(id))
  )
    return false;
  const attrFor = (id, attr) =>
    attr === "gear"
      ? equipmentFor(id, input.loaded?.includes(id))
      : moves[id].view;
  const changes = (values, attr) =>
    values.filter(
      (id, i) => i > 0 && attrFor(values[i - 1], attr) !== attrFor(id, attr),
    ).length;
  const cost = (ids) =>
    changes(ids, input.priority) * maxPlanItems +
    changes(ids, input.priority === "view" ? "gear" : "view");
  return cost(order) <= cost(input.ids);
}
export async function prepare(key, agentId, input, signal, send = request) {
  if (!identifier(agentId) || !key || !validPrep(input))
    throw Error("Invalid setup");
  const api = (path, body) => send(key, path, body, signal);
  const { id } = await api("/v1/conversations", { agentId });
  if (!identifier(id)) throw Error();
  const text = JSON.stringify({
    priority: input.priority,
    movements: input.ids.map((id) => {
      const { name, view } = moves[id];
      const gear = equipmentFor(id, input.loaded?.includes(id));
      return { id, name, view, gear };
    }),
  });
  const { responseId } = await api("/v1/responses", {
    id,
    agentId,
    stream: false,
    message: {
      id: randomUUID(),
      role: "user",
      parts: [{ type: "text", text }],
    },
  });
  if (!identifier(responseId)) throw Error();
  const path = "/v1/conversations/" + id + "/responses/" + responseId;
  for (let retry = 0; retry < 18; retry++) {
    if (retry) await wait(850, null, { signal });
    const status = (await api(path + "/status")).status;
    if (status === "in_progress" || status === "queued") continue;
    if (status !== "completed") throw Error("Failed turn");
    const result = await api(path);
    const order = (result.structuredOutput ?? result.structured_output)?.order;
    if (!verifiedOrder(input, order)) throw Error("Unverified result");
    return { order };
  }
  throw Error("Turn timed out");
}
export function addCowork(
  app,
  key,
  agentId = process.env.SARVAM_COWORK_AGENT_ID,
) {
  app.post("/api/prepare", async (req, res) => {
    if (!validPrep(req.body)) return res.sendStatus(400);
    if (!identifier(agentId) || !key)
      return res
        .status(503)
        .json({ error: "Session preparation is unavailable." });
    const ac = new AbortController();
    res.once("close", () => ac.abort());
    const signal = AbortSignal.any([ac.signal, AbortSignal.timeout(22000)]);
    try {
      res.json(await prepare(key, agentId, req.body, signal));
    } catch {
      if (!ac.signal.aborted)
        res.status(502).json({
          error: "Couldn’t verify a setup. Your plan hasn’t changed.",
        });
    }
  });
}
