import { expect, test } from "@playwright/test";
import { E2E_ENV } from "./env";
import { resetFixture } from "./fixture";

const token = { "X-Summary-Token": E2E_ENV.SUMMARY_TOKEN };
test.beforeEach(() => {
  resetFixture();
});

test("C53 summary answers with the token", async ({ request }) => {
  const res = await request.get("/api/summary", { headers: token });
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ pending: 8, updatable_now: 7, breaking: 1, oldest_days: 22, oldest_container: "gluetun", attention: 1 });
});

test("C54 summary refuses without token", async ({ request }) => {
  for (const headers of [{}, { "X-Summary-Token": "errado" }] as Record<string, string>[]) {
    const res = await request.get("/api/summary", { headers });
    expect(res.status()).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthorized", message: "Faça login para continuar." });
  }
});

test("C56 summary token cannot request updates", async ({ request }) => {
  const post = await request.post("/api/updates", { headers: token, data: { container: "sonarr" } });
  expect(post.status()).toBe(401);
  expect((await request.get("/api/updates/1", { headers: token })).status()).toBe(401);
});
