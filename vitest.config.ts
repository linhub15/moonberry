import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    include: ["src/**/*_test.?(c|m)[jt]s?(x)"],
  },
});
