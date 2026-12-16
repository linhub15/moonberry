import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4188";

export default defineConfig({
  testDir: "./tests/mobile",
  webServer: {
    command: "pnpm run preview --host 127.0.0.1 --port 4188 --strictPort",
    url: baseURL,
    reuseExistingServer: false,
  },
  use: {
    baseURL,
    isMobile: true,
    hasTouch: true,
    timezoneId: "UTC",
    serviceWorkers: "block",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "small-light",
      use: { viewport: { width: 320, height: 640 }, colorScheme: "light", reducedMotion: "reduce" },
    },
    { name: "phone-dark", use: { viewport: { width: 390, height: 844 }, colorScheme: "dark" } },
  ],
});
