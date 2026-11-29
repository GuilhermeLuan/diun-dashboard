// Saves each capture's running picture at the capture's size; needs the e2e server on :3100.
import { chromium } from "@playwright/test";
import { resetFixture } from "../e2e/fixture";
import { E2E_ENV } from "../e2e/env";

const dir = ".specs/features/diun-dashboard/captures";
const base = E2E_ENV.BETTER_AUTH_URL;
(async () => {
  resetFixture();
  const browser = await chromium.launch();
  const shot = async (name: string, h: number, go: (p: import("@playwright/test").Page) => Promise<void>, ctxOpts = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: h }, deviceScaleFactor: 1, ...ctxOpts });
    const p = await ctx.newPage();
    await go(p);
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${dir}/${name}.running.png` });
    return ctx;
  };
  await shot("login", 900, async (p) => { await p.goto(`${base}/login`); });
  const auth = await shot("dashboard", 1206, async (p) => {
    await p.goto(`${base}/login`);
    await p.getByLabel("E-mail").fill(E2E_ENV.ADMIN_EMAIL);
    await p.getByLabel("Senha").fill(E2E_ENV.ADMIN_PASSWORD);
    await p.getByRole("button", { name: "Entrar" }).click();
    await p.waitForURL(`${base}/`);
  });
  const state = await auth.storageState();
  await shot("confirm-breaking", 1206, async (p) => {
    await p.goto(`${base}/`);
    await p.getByRole("button", { name: "Revisar e atualizar" }).click();
    // the capture draws the acknowledged state
    await p.getByLabel("Li o trecho e já ajustei o que for preciso").check();
  }, { storageState: state });
  await shot("history", 612, async (p) => { await p.goto(`${base}/historico`); }, { storageState: state });
  await browser.close();
})();
