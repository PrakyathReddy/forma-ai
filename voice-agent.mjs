import { randomUUID } from "node:crypto";

// Voice Agents uses its own workspace credential. The Models API key and
// browser identity are never passed to the Voice Agents service.
function settings(env, secret) {
  const {
    SARVAM_VOICE_ORG_ID: org,
    SARVAM_VOICE_WORKSPACE_ID: workspace,
    SARVAM_VOICE_APP_ID: app,
    SARVAM_VOICE_VERSION: version,
  } = env;
  if (
    ![org, workspace, app].every(
      (x) => typeof x === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(x),
    ) ||
    (version && !/^[1-9]\d{0,8}$/.test(version)) ||
    !(typeof secret === "function" || env.SARVAM_VOICE_AGENT_KEY?.trim())
  )
    return;
  return { org, workspace, app, version };
}

export function voiceAgentConfigured(env = process.env, secret) {
  return !!settings(env, secret);
}

// Wire format follows @sarvam/voice-agents-sdk 0.0.42. Issue a single-use
// ticket server-side. Only the provider chooses the signed URL and app.
// Do not log tickets, workspace credentials or response bodies.
export function addVoiceAgent(app, _client, opts = {}) {
  app.post("/api/voice-agent", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const { action } = req.body ?? {};
    if (
      !["status", "connect"].includes(action) ||
      Object.keys(req.body).length !== 1
    )
      return res.sendStatus(400);
    const conf = settings(process.env, opts.voiceAgentKey);
    if (action === "status") return res.json({ ready: !!conf });
    const unavailable = () =>
      res.status(503).json({ error: "Use a standard voice check-in." });
    if (!conf) return unavailable();
    const { org, workspace, app: agent, version } = conf;
    const address = new URL(
      `https://apps.sarvam.ai/api/app-runtime/orgs/${org}/workspaces/${workspace}/apps/${agent}/url`,
    );
    address.searchParams.set("interaction_type", "call");
    if (version) address.searchParams.set("version", version);
    try {
      const key = (
        opts.voiceAgentKey
          ? await opts.voiceAgentKey()
          : process.env.SARVAM_VOICE_AGENT_KEY
      )?.trim();
      if (!key) return unavailable();
      const response = await fetch(address, {
        method: "GET",
        headers: { "X-API-Key": key },
        signal: AbortSignal.timeout(5000),
        redirect: "error",
        cache: "no-store",
      });
      if (!response.ok) return unavailable();
      const { url, reference_id } = await response.json();
      if (
        !reference_id ||
        typeof url !== "string" ||
        url.length > 8192 ||
        /[\s\\#]/.test(url) ||
        url.includes(key) ||
        decodeURIComponent(url).includes(key)
      )
        return unavailable();
      const ticket = new URL(url);
      if (
        ticket.origin !== "wss://apps.sarvam.ai" ||
        ticket.username ||
        ticket.password ||
        !ticket.pathname.startsWith(address.pathname.slice(0, -3)) ||
        (!ticket.search && !/\/[^/]{32,}\/?$/.test(ticket.pathname)) ||
        [
          "interaction_type",
          "input_sample_rate",
          "output_sample_rate",
          "user_identifier",
          "user_identifier_type",
        ].some((k) => ticket.searchParams.has(k))
      )
        return unavailable();
      // Keep the literal signed query intact. URL.searchParams.set would
      // normalize escaping in the provider's signature.
      const params = new URLSearchParams({
        user_identifier: randomUUID(),
        user_identifier_type: "custom",
        input_sample_rate: "16000",
        output_sample_rate: "16000",
        interaction_type: "call",
      });
      return res.json({ url: url + (ticket.search ? "&" : "?") + params });
    } catch {
      return unavailable();
    }
  });
}
