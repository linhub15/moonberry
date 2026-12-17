import { defineConfig } from "vitest/config";

const nodeTests = [
  "src/lib/family_test.ts",
  "src/lib/migration_test.ts",
  "src/lib/monitoring_test.ts",
  "src/lib/usage_test.ts",
  "src/mcp/journal-read_test.ts",
];

export default defineConfig({
  test: {
    projects: [
      { test: { name: "node", environment: "node", include: nodeTests } },
      {
        test: {
          name: "browser",
          environment: "jsdom",
          include: ["src/**/*_test.?(c|m)[jt]s?(x)"],
          exclude: nodeTests,
        },
      },
    ],
  },
});
