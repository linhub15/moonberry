import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { parse } from "dotenv";
const { RESEND_API_KEY, RESEND_FROM } = parse(readFileSync(".env", "utf8"));
if (!RESEND_API_KEY?.startsWith("re_") || !RESEND_FROM?.includes("@"))
  throw new Error("Set RESEND_API_KEY and RESEND_FROM in .env first.");
const result = spawnSync(
  "./node_modules/.bin/wrangler",
  ["secret", "bulk", "--name", "moonberry"],
  { input: JSON.stringify({ RESEND_API_KEY, RESEND_FROM }), stdio: ["pipe", "inherit", "inherit"] },
);
process.exit(result.status ?? 1);
