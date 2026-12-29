import { beforeEach, describe, expect, test, vi } from "vitest";
import { backupLimitMb, backupView, clearRequestedAt, requestClear, saveBackupLimit } from "@/lib/backups";
import { updateRequest, type Db } from "@/lib/db";
import { clearBackups } from "@/runner/backups";
import { DEFAULT_SETTINGS } from "@/runner/executor";
import { tempDb } from "../helpers/db";
import { memHost, untouched } from "../helpers/memhost";

const state = vi.hoisted(() => ({ user: null as { email: string } | null, db: null as unknown }));
vi.mock("@/server/session", () => ({
  sessionUser: async () => state.user,
  unauthorized: () => Response.json({ error: "unauthorized" }, { status: 401 }),
}));
vi.mock("@/lib/db", async (orig) => ({ ...(await orig<typeof import("@/lib/db")>()), db: () => state.db as Db }));
const route = await import("@/app/api/settings/backup/route");

let db: Db;
beforeEach(() => {
  db = tempDb();
  state.db = db;
  state.user = { email: "a@b.c" };
});

const dir = "/srv/backups";
const registry = (hosts: Record<string, ReturnType<typeof memHost>["host"]>, up = true) => ({
  names: Object.keys(hosts), remote: Object.keys(hosts).filter((n) => n !== "init01"), ping: async () => up,
  host: (n: string) => hosts[n], settings: () => ({ ...DEFAULT_SETTINGS, backupDir: dir }),
});
// 12:00:00 in São Paulo
const asked = new Date("2026-12-29T15:00:00Z");

describe("backup limit", () => {
  test("defaults to 2 GB, then to BACKUP_LIMIT_MB, and the saved value wins", () => {
    expect(backupLimitMb(db)).toBe(2048);
    vi.stubEnv("BACKUP_LIMIT_MB", "3072");
    expect(backupLimitMb(db)).toBe(3072);
    expect(saveBackupLimit(db, 5).ok).toBe(true);
    expect(backupLimitMb(db)).toBe(5120);
    vi.unstubAllEnvs();
  });

  test.each([0, -1, 21, NaN, "5", null, undefined])("refuses %s and keeps the old one", (v) => {
    expect(saveBackupLimit(db, v).ok).toBe(false);
    expect(backupLimitMb(db)).toBe(2048);
  });
});

describe("clearBackups", () => {
  test("does nothing when not asked", async () => {
    await clearBackups(db, registry({ init01: untouched() }));
    expect(backupView(db).cleared).toBeNull();
  });

  test("removes the archives of every host made before the request, and nothing else", async () => {
    const a = memHost({ infos: [], archives: ["sonarr-20261228-100000.tar.gz", "gone-20261101-000000.tar.gz", "sonarr-20261229-120001.tar.gz", "notes.txt", "db.tar.gz"] });
    const b = memHost({ infos: [], archives: ["ml-20261228-100000.tar.gz"] });
    const add = (host: string, file: string) => db.insert(updateRequest).values({ container: "x", host, requestedBy: "a", status: "done", backup: `${dir}/${file}`, requestedAt: asked }).run();
    add("init01", "sonarr-20261228-100000.tar.gz");
    add("init01", "sonarr-20261229-120001.tar.gz");
    requestClear(db, asked);
    await clearBackups(db, registry({ init01: a.host, "pc-console": b.host }));
    expect(a.log.filter((l) => l.startsWith("rm"))).toEqual([`rm ${dir}/sonarr-20261228-100000.tar.gz`, `rm ${dir}/gone-20261101-000000.tar.gz`]);
    expect(b.log).toContain(`rm ${dir}/ml-20261228-100000.tar.gz`);
    expect(db.select().from(updateRequest).all().map((r) => r.backup)).toEqual([null, `${dir}/sonarr-20261229-120001.tar.gz`]);
    expect(backupView(db)).toMatchObject({ clearing: false, cleared: "3 backups apagados." });
  });

  test("says which host did not answer or failed, and still closes the request", async () => {
    const a = memHost({ infos: [], archives: ["sonarr-20261228-100000.tar.gz"] });
    a.host.remove = async () => { throw new Error("EACCES"); };
    requestClear(db, asked);
    await clearBackups(db, registry({ init01: a.host, "pc-console": untouched() }, false));
    expect(backupView(db)).toMatchObject({ clearing: false, cleared: "Nenhum backup apagado. Falha ao apagar em init01; veja os Logs. pc-console não respondeu e os backups de lá continuam." });
  });
});

describe("backup settings route", () => {
  const req = (method: string, body?: unknown) => new Request("http://x/api/settings/backup", { method, body: body === undefined ? undefined : JSON.stringify(body) });

  test("answers 401 without a session and changes nothing", async () => {
    state.user = null;
    const all = [await route.GET(req("GET")), await route.PUT(req("PUT", { limitGb: 5 })), await route.DELETE(req("DELETE"))];
    expect(all.map((r) => r.status)).toEqual([401, 401, 401]);
    expect([backupLimitMb(db), clearRequestedAt(db)]).toEqual([2048, null]);
  });

  test("saves the limit, refuses a bad one and queues the clean-up", async () => {
    expect((await route.PUT(req("PUT", { limitGb: 5 }))).status).toBe(200);
    expect((await route.PUT(req("PUT", { limitGb: 99 }))).status).toBe(400);
    expect((await route.DELETE(req("DELETE"))).status).toBe(202);
    expect(await (await route.GET(req("GET"))).json()).toEqual({ limitGb: 5, clearing: true, cleared: null });
  });
});
