import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { describe, expect, test } from "vitest";
import { container, emailNotification, host, openDb, releaseAnalysis, updateRequest } from "@/lib/db";

// the tables as they were before this change
const OLD = `
CREATE TABLE container (
  name TEXT PRIMARY KEY, image TEXT NOT NULL, repo TEXT NOT NULL, tag TEXT NOT NULL, tag_kind TEXT NOT NULL,
  version TEXT, version_source TEXT, digest TEXT, notes_repo TEXT, project TEXT, compose_service TEXT,
  project_dir TEXT, updatable INTEGER NOT NULL, not_updatable_reason TEXT, refreshed_at INTEGER NOT NULL);
CREATE TABLE release_analysis (
  id INTEGER PRIMARY KEY AUTOINCREMENT, notes_repo TEXT, from_version TEXT, to_version TEXT NOT NULL,
  verdict TEXT NOT NULL, reason TEXT, excerpt TEXT, summary TEXT, releases TEXT, model TEXT, analysed_at INTEGER NOT NULL);
CREATE TABLE update_request (
  id INTEGER PRIMARY KEY AUTOINCREMENT, container TEXT NOT NULL, unit TEXT, requested_by TEXT NOT NULL,
  target_version TEXT, from_version TEXT, analysis_id INTEGER, status TEXT NOT NULL, outcome TEXT, detail TEXT,
  backup TEXT, previous TEXT, requested_at INTEGER NOT NULL, started_at INTEGER, finished_at INTEGER);
INSERT INTO container VALUES ('gluetun','qmcgaw/gluetun:latest','qmcgaw/gluetun','latest','floating',NULL,NULL,'sha256:a','qdm12/gluetun','vpn',NULL,'/home/g/vpn',1,NULL,1);
INSERT INTO release_analysis (notes_repo, from_version, to_version, verdict, analysed_at) VALUES ('qdm12/gluetun','v3.40.0','v3.41.0','safe',1);
INSERT INTO update_request (container, requested_by, status, outcome, requested_at) VALUES ('gluetun','g@x','done','updated',1);
`;

describe("database bootstrap", () => {
  test("[rh] C30: opens a database created before this change, adds the columns and loses no row", () => {
    const path = join(mkdtempSync(join(tmpdir(), "dd-mig-")), "old.db");
    const old = new Database(path);
    old.exec(OLD);
    old.close();
    const db = openDb(path);
    expect(db.select().from(container).all()).toMatchObject([{ name: "gluetun", host: "init01", repo: "qmcgaw/gluetun" }]);
    expect(db.select().from(releaseAnalysis).all()).toMatchObject([{ toVersion: "v3.41.0", security: null, securityExcerpt: null }]);
    expect(db.select().from(updateRequest).all()).toMatchObject([{ container: "gluetun", kind: "update", host: "init01", rollbackOf: null, rollbackReady: null, skipBackup: false }]);
    expect(db.select().from(host).all()).toMatchObject([{ name: "init01", reachable: true }]);
    db.insert(emailNotification).values({ updateKey: "k", recipient: "a@b.co", mode: "security", container: "gluetun", host: "init01", status: "pending", createdAt: new Date(1) }).run();
    expect(db.select().from(emailNotification).all()).toMatchObject([{ updateKey: "k", status: "pending" }]);
    // opened a second time (web and runner both do) it changes nothing
    const again = openDb(path);
    expect(again.select().from(container).all()).toHaveLength(1);
    // the key is (host, name): the same name on another host is another row
    again.insert(container).values({ ...again.select().from(container).get()!, host: "pc-console" }).run();
    expect(again.select().from(container).all()).toHaveLength(2);
  });
});
