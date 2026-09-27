import { existsSync } from "node:fs";
import path from "node:path";

import { defineConfig, devices } from "@playwright/test";

const systemChrome =
  process.platform === "darwin" &&
  existsSync("/Applications/Google Chrome.app");

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  timeout: 120_000,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        ...(systemChrome ? { channel: "chrome" as const } : {}),
      },
    },
  ],
  webServer: {
    command: "pnpm exec next dev --hostname 127.0.0.1 --port 3100",
    env: {
      ...process.env,
      API_CONTRACT_GATE_DB_PATH: path.resolve("test-results/e2e.db"),
    },
    url: "http://127.0.0.1:3100/api/contracts",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
