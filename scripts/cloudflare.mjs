import { runMain } from "cf";

import config from "../cloudflare.config.ts";

export const worker = config.worker;

// The cf CLI defaults to production. Require an explicit target before building
// arguments. The local path override is useful for disposable test databases.
export function databaseArgs(target) {
  if (target === "--remote") return [worker.env.DB.id];
  if (target !== "--local") throw new Error("Choose --local or --remote.");
  const path = process.env.MOONBERRY_LOCAL_STATE;
  return [worker.env.DB.id, "--local", ...(path ? ["--persist-to", path] : [])];
}

// Run cf in-process so secrets and provisioning SQL never enter the OS command line.
export async function uploadSecrets(values) {
  const secrets = Object.fromEntries(
    Object.entries(values).map(([name, text]) => [name, { type: "secret_text", text }]),
  );
  await runMain([
    "workers",
    "secrets",
    "bulk-edit",
    "--worker",
    worker.name,
    "--body",
    JSON.stringify({ secrets }),
  ]);
}
