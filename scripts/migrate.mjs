import { runMain } from "cf";

import { databaseArgs } from "./cloudflare.mjs";

if (process.argv.length !== 3) throw new Error("Choose --local or --remote.");
await runMain(["d1", "migrations", "apply", ...databaseArgs(process.argv[2])]);
