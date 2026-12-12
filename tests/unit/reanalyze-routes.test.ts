import { beforeEach, describe, expect, test, vi } from "vitest";
import { setting, type Db } from "@/lib/db";
import { tempDb } from "../helpers/db";

const state = vi.hoisted(() => ({ user: null as { email: string } | null, db: null as unknown, touched: 0 }));
vi.mock("@/server/session", () => ({
  sessionUser: async () => state.user,
  unauthorized: () => Response.json({ error: "unauthorized", message: "Faça login para continuar." }, { status: 401 }),
}));
vi.mock("@/lib/db", async (orig) => ({ ...(await orig<typeof import("@/lib/db")>()), db: () => { state.touched++; return state.db as Db; } }));

const rerun = await import("@/app/api/analyses/rerun/route");
const post = (body: unknown) => rerun.POST(new Request("http://x/api/analyses/rerun", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  state.user = { email: "a@b.c" };
  state.db = tempDb();
  state.touched = 0;
});

describe("rerun route", () => {
  test("C28 answers 401 without a session and creates no request", async () => {
    state.user = null;
    expect((await post({ container: "immich" })).status).toBe(401);
    expect(state.touched).toBe(0);
  });

  test("C25 answers 404 'Nada pendente para esse container.' and creates no request", async () => {
    const r = await post({ container: "nope" });
    expect([r.status, (await r.json()).message]).toEqual([404, "Nada pendente para esse container."]);
    expect((state.db as Db).select().from(setting).all()).toEqual([]);
  });

  test("C24 answers 202 with the count for 'failed' even when none failed", async () => {
    const r = await post({ failed: true });
    expect([r.status, await r.json()]).toEqual([202, { ok: true, requested: 0 }]);
  });
});
