import { bindings, exports, type CloudflareConfig } from "cf/config";

export default {
  worker: {
    name: "moonberry",
    entrypoint: "./src/worker.ts",
    compatibilityDate: "2026-10-30",
    compatibilityFlags: ["nodejs_compat"],
    workersDev: true,
    previewUrls: false,
    observability: { enabled: false },
    env: {
      HEALTH: bindings.analyticsEngineDataset({ name: "moonberry_health" }),
      DB: bindings.d1({ id: "3b2829fd-c207-488b-a9a4-a494eec8032f", name: "moonberry" }),
      OAUTH_KV: bindings.kv({ id: "7b2167b8099549fbb163425bde4e89a5" }),
      BETTER_AUTH_SECRET: bindings.secret(),
      BETTER_AUTH_URL: bindings.secret(),
    },
    exports: {
      LiveRoom: exports.durableObject({ storage: "sqlite" }),
    },
  },
} satisfies CloudflareConfig;
