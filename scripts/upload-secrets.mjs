import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { parse } from "dotenv";
const values = parse(readFileSync(".env", "utf8"));
if (!values.BETTER_AUTH_SECRET) throw new Error("Run pnpm setup:env first");
const secrets = {
  BETTER_AUTH_SECRET: values.BETTER_AUTH_SECRET,
  BETTER_AUTH_URL: "https://moonberry.birdy.workers.dev",
};
const result = spawnSync("./node_modules/.bin/wrangler", ["secret", "bulk"], {
  input: JSON.stringify(secrets),
  stdio: ["pipe", "inherit", "inherit"],
  env: process.env,
});
process.exit(result.status ?? 1);
