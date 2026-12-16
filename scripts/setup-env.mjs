import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { parseEnv } from "node:util";

const original = existsSync(".env") ? readFileSync(".env", "utf8") : "";
const values = parseEnv(original);
const secrets = {
  BETTER_AUTH_SECRET:
    values.BETTER_AUTH_SECRET && !values.BETTER_AUTH_SECRET.includes("replace")
      ? values.BETTER_AUTH_SECRET
      : randomBytes(32).toString("base64url"),
  BETTER_AUTH_URL: values.BETTER_AUTH_URL || "http://localhost:3000",
};
let next = original;
for (const [key, value] of Object.entries(secrets)) {
  const line = `${key}="${value}"`;
  const pattern = new RegExp(`^${key}=.*$`, "m");
  next = pattern.test(next) ? next.replace(pattern, line) : `${next}\n${line}\n`;
}
writeFileSync(".env", next, { mode: 0o600 });
chmodSync(".env", 0o600);
writeFileSync(
  ".dev.vars",
  Object.entries(secrets)
    .map(([k, v]) => `${k}="${v}"`)
    .join("\n") + "\n",
  { mode: 0o600 },
);
chmodSync(".dev.vars", 0o600);
console.log("Auth settings saved to .env and .dev.vars. Password hidden.");
