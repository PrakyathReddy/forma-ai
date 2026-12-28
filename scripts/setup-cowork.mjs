// Private managed agent, no external tools, publication or connected accounts.
import { appendFile, readFile } from "node:fs/promises";
import { configuration, request } from "../cowork.mjs";
import { fileURLToPath } from "node:url";
const file = fileURLToPath(new URL("../.env", import.meta.url));
const key = process.env.SARVAM_API_KEY?.trim();
const api = (path, body) =>
  request(key, path, body, AbortSignal.timeout(15000));
const valid = (id) =>
  typeof id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id);

async function main() {
  const action = process.argv[2];
  const configured = process.env.SARVAM_COWORK_AGENT_ID;
  if (!key || !["--create-private", "--resume-private"].includes(action))
    throw Error();
  let id = configured;
  if (action === "--create-private") {
    if (
      configured ||
      /^SARVAM_COWORK_AGENT_ID=\S/m.test(await readFile(file, "utf8"))
    ) {
      console.log("An agent ID exists. Skipping creation.");
      return;
    }
    const draft = await api("/v2/agents", configuration);
    id = draft.id;
    if (!valid(id)) throw Error();
    console.log("Created private draft.");
    await appendFile(file, "\nSARVAM_COWORK_AGENT_ID=" + id + "\n");
  } else {
    // Never overwrite a different agent or roll a newer version back.
    if (!valid(id)) throw Error();
    const draft = await api("/v2/agents/" + id);
    if (
      draft.id !== id ||
      draft.name !== configuration.name ||
      draft.instructions !== configuration.instructions
    )
      throw Error();
    const list = await api("/v2/agents/" + id + "/versions");
    const versions = Array.isArray(list)
      ? list
      : (list.versions ?? list.data ?? list.items);
    if (!Array.isArray(versions) || versions.length > 1) throw Error();
    if (versions.length) {
      if (versions[0].version !== 1) throw Error();
      await api("/v2/agents/" + id + "/deploy", { version: 1 });
      console.log("First private version active.");
      return;
    }
  }
  await api("/v2/agents/" + id + "/versions", {
    note: "Prepare workout stations from a fixed movement list",
  });
  console.log("Saved first version.");
  await api("/v2/agents/" + id + "/deploy", { version: 1 });
  console.log("Private agent ready.");
}
main().catch((e) => {
  console.error(
    "Setup incomplete. Inspect the private draft before retrying.",
    e.statusCode || e.name,
  );
  process.exitCode = 1;
});
