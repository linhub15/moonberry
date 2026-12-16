import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { uploadSecrets } from "./cloudflare.mjs";
const values = parseEnv(readFileSync(".env", "utf8"));
if (!values.BETTER_AUTH_SECRET) throw new Error("Run pnpm setup:env first");
const secrets = {
  BETTER_AUTH_SECRET: values.BETTER_AUTH_SECRET,
  BETTER_AUTH_URL: "https://moonberry.birdy.workers.dev",
};
await uploadSecrets(secrets);
