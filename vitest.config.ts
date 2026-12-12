import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": import.meta.dirname + "/src" } },
  test: { env: { LOG_STDOUT: "off" }, include: ["tests/**/*.test.ts"], fileParallelism: false },
});
