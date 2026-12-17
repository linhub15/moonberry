declare module "cloudflare:workers" {
  import type {
    AnalyticsEngineDataset,
    D1Database,
    DurableObjectNamespace,
  } from "@cloudflare/workers-types";
  export function waitUntil(task: Promise<unknown>): void;
  export const exports: { LiveRoom: DurableObjectNamespace };
  export const env: {
    HEALTH: AnalyticsEngineDataset;
    DB: D1Database;
    RESEND_API_KEY?: string;
    RESEND_FROM?: string;
    BETTER_AUTH_SECRET: string;
    BETTER_AUTH_URL: string;
  };
}
