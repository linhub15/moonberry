import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { uploadSecrets } from "./cloudflare.mjs";
const { RESEND_API_KEY, RESEND_FROM } = parseEnv(readFileSync(".env", "utf8"));
if (!RESEND_API_KEY?.startsWith("re_") || !RESEND_FROM?.includes("@"))
  throw new Error("Set RESEND_API_KEY and RESEND_FROM in .env first.");
await uploadSecrets({ RESEND_API_KEY, RESEND_FROM });
