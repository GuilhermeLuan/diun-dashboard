import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { createAuth } from "@/lib/auth";
import { seedAdmin } from "@/server/seed";

const tmp = () => join(mkdtempSync(join(tmpdir(), "dd-auth-")), "a.db");

describe("admin seed", () => {
  test("C1 seeds exactly one admin and is idempotent", async () => {
    process.env.BETTER_AUTH_SECRET = "test-secret-test-secret-test-secret";
    const path = tmp();
    const auth = createAuth(path);
    expect(await seedAdmin(auth, "g@example.com", "first-password")).toBe(1);
    expect(await seedAdmin(auth, "g@example.com", "second-password")).toBe(0);
    expect(await seedAdmin(createAuth(path), "other@example.com", "x-password")).toBe(0);
    const ctx = await auth.$context;
    expect(await ctx.adapter.count({ model: "user" })).toBe(1);
    const ok = await auth.api.signInEmail({ body: { email: "g@example.com", password: "first-password" } });
    expect(ok.user.email).toBe("g@example.com");
    await expect(auth.api.signInEmail({ body: { email: "g@example.com", password: "second-password" } })).rejects.toThrow();
  });

  test("C2 refuses to start without admin variables", () => {
    const env: Record<string, string | undefined> = { ...process.env, DB_PATH: tmp(), BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret" };
    delete env.ADMIN_EMAIL;
    delete env.ADMIN_PASSWORD;
    const r = spawnSync("npx", ["tsx", "src/server/boot.ts"], { env: env as NodeJS.ProcessEnv, encoding: "utf8" });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("ADMIN_EMAIL e ADMIN_PASSWORD são obrigatórios na primeira execução");
  });
});
