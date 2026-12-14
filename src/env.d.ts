declare module "cloudflare:workers" {
  import type { D1Database } from "@cloudflare/workers-types";
  export const env: {
    DB: D1Database;
    RESEND_API_KEY?: string;
    RESEND_FROM?: string;
    BETTER_AUTH_SECRET: string;
    BETTER_AUTH_URL: string;
  };
}
