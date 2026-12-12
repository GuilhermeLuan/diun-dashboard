import { defineConfig } from "@playwright/test";
import { E2E_ENV } from "./e2e/env";

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  fullyParallel: false,
  use: { baseURL: E2E_ENV.BETTER_AUTH_URL, viewport: { width: 1440, height: 900 } },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    { name: "signed-out", testMatch: /(auth|summary)\.spec\.ts/, dependencies: ["setup"] },
    { name: "signed-in", testMatch: /(dashboard|history|notes|rollback|remote|screens|settings|logs|reanalyze)\.spec\.ts/, dependencies: ["setup"], use: { storageState: "test-results/.auth.json" } },
  ],
  webServer: {
    command: `rm -f "${E2E_ENV.DB_PATH}"* && npx next build && npx tsx src/server/boot.ts && npx next start -p 3100`,
    url: `${E2E_ENV.BETTER_AUTH_URL}/login`,
    reuseExistingServer: false,
    timeout: 240_000,
    env: E2E_ENV,
  },
});
