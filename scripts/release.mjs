import { execFileSync } from "node:child_process";

import config from "../cloudflare.config.ts";

const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || args[0] !== "--dry-run")) {
  console.error("Usage: pnpm run deploy [--dry-run]");
  process.exit(1);
}

function run(command, ...args) {
  execFileSync(command, args, { stdio: "inherit" });
}

// Validate and publish the same Vite output. Never auto-create databases or KV.
const deploy = ["deploy", "--prebuilt", "--no-provision"];
run("pnpm", "run", "verify");
run("cf", ...deploy, "--dry-run");

const { name, env } = config.worker;
const required = Object.keys(env).filter((key) => env[key].type === "secret");
if (!required.length) throw new Error("Missing required secret declarations.");
const configured = JSON.parse(
  execFileSync("cf", ["workers", "secrets", "list", "--worker", name], {
    encoding: "utf8",
    stdio: ["inherit", "pipe", "inherit"],
  }),
);
const missing = required.filter((key) => !configured.some((secret) => secret.name === key));
if (missing.length) {
  console.error("Missing Worker secrets for %s: %s", name, missing.join(", "));
  process.exit(1);
}
console.log("Required secrets are configured for %s.", name);

if (args[0] === "--dry-run") {
  console.log("Pending production D1 migrations");
  run("cf", "d1", "migrations", "list", env.DB.id);
  console.log("Dry run complete. No migrations applied or Worker published.");
} else {
  run("pnpm", "run", "db:migrate:remote");
  run("cf", ...deploy);
}
