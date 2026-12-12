import { tmpdir } from "node:os";
import { join } from "node:path";

export const E2E_ENV = {
  DB_PATH: join(tmpdir(), "diun-dashboard-e2e.db"),
  BETTER_AUTH_SECRET: "e2e-secret-e2e-secret-e2e-secret-0",
  BETTER_AUTH_URL: "http://localhost:3100",
  ADMIN_EMAIL: "guilherme@example.com",
  ADMIN_PASSWORD: "senha-forte-123",
  SUMMARY_TOKEN: "summary-token-e2e",
  DIUN_WEBHOOK_SECRET: "diun-secret-e2e",
  // nothing listens here: the settings screen falls back to typing the model name
  OLLAMA_BASE_URL: "http://127.0.0.1:9/v1",
};
