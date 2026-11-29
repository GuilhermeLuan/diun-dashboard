import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const container = sqliteTable("container", {
  name: text("name").primaryKey(),
  image: text("image").notNull(),
  repo: text("repo").notNull(),
  tag: text("tag").notNull(),
  tagKind: text("tag_kind").notNull(),
  version: text("version"),
  versionSource: text("version_source"),
  digest: text("digest"),
  notesRepo: text("notes_repo"),
  project: text("project"),
  composeService: text("compose_service"),
  projectDir: text("project_dir"),
  updatable: integer("updatable", { mode: "boolean" }).notNull(),
  notUpdatableReason: text("not_updatable_reason"),
  refreshedAt: integer("refreshed_at", { mode: "timestamp_ms" }).notNull(),
});

export const updateEvent = sqliteTable(
  "update_event",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    receivedAt: integer("received_at", { mode: "timestamp_ms" }).notNull(),
    status: text("status").notNull(),
    image: text("image").notNull(),
    digest: text("digest").notNull(),
    created: integer("created", { mode: "timestamp_ms" }),
    containerName: text("container_name"),
    candidateVersion: text("candidate_version"),
    supersededBy: integer("superseded_by"),
  },
  (t) => [uniqueIndex("update_event_image_digest").on(t.image, t.digest)],
);

export const releaseAnalysis = sqliteTable(
  "release_analysis",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    notesRepo: text("notes_repo"),
    fromVersion: text("from_version"),
    toVersion: text("to_version").notNull(),
    verdict: text("verdict").notNull(),
    reason: text("reason"),
    excerpt: text("excerpt"),
    summary: text("summary"),
    releases: text("releases"),
    model: text("model"),
    analysedAt: integer("analysed_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [uniqueIndex("release_analysis_range").on(t.notesRepo, t.fromVersion, t.toVersion)],
);

export const updateRequest = sqliteTable("update_request", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  container: text("container").notNull(),
  unit: text("unit"),
  requestedBy: text("requested_by").notNull(),
  targetVersion: text("target_version"),
  fromVersion: text("from_version"),
  analysisId: integer("analysis_id"),
  status: text("status").notNull(),
  outcome: text("outcome"),
  detail: text("detail"),
  backup: text("backup"),
  previous: text("previous"),
  requestedAt: integer("requested_at", { mode: "timestamp_ms" }).notNull(),
  startedAt: integer("started_at", { mode: "timestamp_ms" }),
  finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
});

/** A version the user chose to skip; a newer candidate brings the row back. */
export const dismissal = sqliteTable("dismissal", {
  unitKey: text("unit_key").notNull(),
  toVersion: text("to_version").notNull(),
  dismissedBy: text("dismissed_by").notNull(),
  dismissedAt: integer("dismissed_at", { mode: "timestamp_ms" }).notNull(),
}, (t) => [uniqueIndex("dismissal_unit_version").on(t.unitKey, t.toVersion)]);

/** Small key/value flags shared by web and runner (e.g. inventory_requested_at). */
export const setting = sqliteTable("setting", { key: text("key").primaryKey(), value: text("value").notNull() });

const DDL = `
CREATE TABLE IF NOT EXISTS container (
  name TEXT PRIMARY KEY, image TEXT NOT NULL, repo TEXT NOT NULL, tag TEXT NOT NULL, tag_kind TEXT NOT NULL,
  version TEXT, version_source TEXT, digest TEXT, notes_repo TEXT, project TEXT, compose_service TEXT,
  project_dir TEXT, updatable INTEGER NOT NULL, not_updatable_reason TEXT, refreshed_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS update_event (
  id INTEGER PRIMARY KEY AUTOINCREMENT, received_at INTEGER NOT NULL, status TEXT NOT NULL, image TEXT NOT NULL,
  digest TEXT NOT NULL, created INTEGER, container_name TEXT, candidate_version TEXT, superseded_by INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS update_event_image_digest ON update_event(image, digest);
CREATE TABLE IF NOT EXISTS release_analysis (
  id INTEGER PRIMARY KEY AUTOINCREMENT, notes_repo TEXT, from_version TEXT, to_version TEXT NOT NULL,
  verdict TEXT NOT NULL, reason TEXT, excerpt TEXT, summary TEXT, releases TEXT, model TEXT, analysed_at INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS release_analysis_range ON release_analysis(notes_repo, from_version, to_version);
CREATE TABLE IF NOT EXISTS update_request (
  id INTEGER PRIMARY KEY AUTOINCREMENT, container TEXT NOT NULL, unit TEXT, requested_by TEXT NOT NULL,
  target_version TEXT, from_version TEXT, analysis_id INTEGER, status TEXT NOT NULL, outcome TEXT, detail TEXT,
  backup TEXT, previous TEXT, requested_at INTEGER NOT NULL, started_at INTEGER, finished_at INTEGER);
CREATE TABLE IF NOT EXISTS dismissal (
  unit_key TEXT NOT NULL, to_version TEXT NOT NULL, dismissed_by TEXT NOT NULL, dismissed_at INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS dismissal_unit_version ON dismissal(unit_key, to_version);
CREATE TABLE IF NOT EXISTS setting (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

export type Db = BetterSQLite3Database & { $client: Database.Database };

export function openDb(path = process.env.DB_PATH ?? "/data/diun-dashboard.db"): Db {
  const sqlite = new Database(path);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.exec(DDL);
  return drizzle(sqlite) as Db;
}

let shared: Db | undefined;
export function db(): Db {
  shared ??= openDb();
  return shared;
}
