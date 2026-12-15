import { defineConfig } from "@playwright/test";

// Runs against a server that is already up and seeded (`npm run seed`).
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  workers: 1,
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", trace: "retain-on-failure" },
});
