import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Db } from "@/lib/db";
import { logEvent } from "@/lib/logs";
import { tempDb } from "../helpers/db";

const state = vi.hoisted(() => ({ user: null as { email: string } | null, db: null as unknown, touched: 0 }));
vi.mock("@/server/session", () => ({
  sessionUser: async () => state.user,
  unauthorized: () => Response.json({ error: "unauthorized", message: "Faça login para continuar." }, { status: 401 }),
}));
vi.mock("@/lib/db", async (orig) => ({ ...(await orig<typeof import("@/lib/db")>()), db: () => { state.touched++; return state.db as Db; } }));

const logs = await import("@/app/api/logs/route");

beforeEach(() => {
  state.user = { email: "a@b.c" };
  state.db = tempDb();
  state.touched = 0;
});

describe("logs route", () => {
  test("C21 answers 401 without a session and reads nothing", async () => {
    state.user = null;
    const r = await logs.GET(new Request("http://x/api/logs"));
    expect(r.status).toBe(401);
    expect(state.touched).toBe(0);
  });

  test("C18 C19 lists newest first and only errors with ?nivel=erro", async () => {
    logEvent(state.db as Db, "info", "host", "a", undefined, new Date(1000));
    logEvent(state.db as Db, "error", "host", "b", undefined, new Date(2000));
    logEvent(state.db as Db, "info", "host", "c", undefined, new Date(3000));
    const all = (await (await logs.GET(new Request("http://x/api/logs"))).json()).events.map((e: { message: string }) => e.message);
    const errors = (await (await logs.GET(new Request("http://x/api/logs?nivel=erro"))).json()).events.map((e: { message: string }) => e.message);
    expect([all, errors]).toEqual([["c", "b", "a"], ["b"]]);
  });
});
