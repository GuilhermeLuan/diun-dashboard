import Database from "better-sqlite3";
import { LOCAL_HOST } from "./hosts";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/** A machine the runner acts on: `init01` through its socket, the others over SSH (AD-010). */
export const host = sqliteTable("host", {
  name: text("name").primaryKey(),
  reachable: integer("reachable", { mode: "boolean" }).notNull(),
  checkedAt: integer("checked_at", { mode: "timestamp_ms" }).notNull(),
});

export { LOCAL_HOST };

export const container = sqliteTable("container", {
  host: text("host").notNull().default(LOCAL_HOST),
  name: text("name").notNull(),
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
}, (t) => [primaryKey({ columns: [t.host, t.name] })]);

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
    /** null = the model was not asked yet; false = asked, none found; true = found, with its literal sentence. */
    security: integer("security", { mode: "boolean" }),
    securityExcerpt: text("security_excerpt"),
    releases: text("releases"),
    model: text("model"),
    analysedAt: integer("analysed_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [uniqueIndex("release_analysis_range").on(t.notesRepo, t.fromVersion, t.toVersion)],
);

export const updateRequest = sqliteTable("update_request", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  container: text("container").notNull(),
  host: text("host").notNull().default(LOCAL_HOST),
  /** `update`, or `rollback` of the `updated` request in `rollbackOf` (AD-009). */
  kind: text("kind").notNull().default("update"),
  rollbackOf: integer("rollback_of"),
  /** Written by the runner on `updated` rows: the previous images are still on the host. null = not checked yet. */
  rollbackReady: integer("rollback_ready", { mode: "boolean" }),
  /** The user chose to update without a backup, after one failed (AD-016). */
  skipBackup: integer("skip_backup", { mode: "boolean" }).notNull().default(false),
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

/** One e-mail per update and recipient, so a loop or a retry never sends the same notice twice. */
export const emailNotification = sqliteTable(
  "email_notification",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    updateKey: text("update_key").notNull(),
    recipient: text("recipient").notNull(),
    mode: text("mode").notNull(),
    container: text("container").notNull(),
    host: text("host").notNull().default(LOCAL_HOST),
    status: text("status").notNull(),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    lastAttemptAt: integer("last_attempt_at", { mode: "timestamp_ms" }),
    nextAttemptAt: integer("next_attempt_at", { mode: "timestamp_ms" }),
    sentAt: integer("sent_at", { mode: "timestamp_ms" }),
  },
  (t) => [uniqueIndex("email_notification_update_recipient").on(t.updateKey, t.recipient), index("email_notification_status").on(t.status)],
);

/** What the runner did and why a step failed, newest first on the Logs tab; pruned after 14 days. */
export const appLog = sqliteTable("app_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  at: integer("at", { mode: "timestamp_ms" }).notNull(),
  level: text("level").notNull(),
  area: text("area").notNull(),
  message: text("message").notNull(),
  detail: text("detail"),
}, (t) => [index("app_log_at").on(t.at)]);

const CONTAINER_DDL = `
CREATE TABLE IF NOT EXISTS container (
  host TEXT NOT NULL DEFAULT 'init01', name TEXT NOT NULL, image TEXT NOT NULL, repo TEXT NOT NULL, tag TEXT NOT NULL, tag_kind TEXT NOT NULL,
  version TEXT, version_source TEXT, digest TEXT, notes_repo TEXT, project TEXT, compose_service TEXT,
  project_dir TEXT, updatable INTEGER NOT NULL, not_updatable_reason TEXT, refreshed_at INTEGER NOT NULL,
  PRIMARY KEY (host, name));
`;

const DDL = `
CREATE TABLE IF NOT EXISTS host (name TEXT PRIMARY KEY, reachable INTEGER NOT NULL, checked_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS update_event (
  id INTEGER PRIMARY KEY AUTOINCREMENT, received_at INTEGER NOT NULL, status TEXT NOT NULL, image TEXT NOT NULL,
  digest TEXT NOT NULL, created INTEGER, container_name TEXT, candidate_version TEXT, superseded_by INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS update_event_image_digest ON update_event(image, digest);
CREATE TABLE IF NOT EXISTS release_analysis (
  id INTEGER PRIMARY KEY AUTOINCREMENT, notes_repo TEXT, from_version TEXT, to_version TEXT NOT NULL,
  verdict TEXT NOT NULL, reason TEXT, excerpt TEXT, summary TEXT, security INTEGER, security_excerpt TEXT, releases TEXT, model TEXT, analysed_at INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS release_analysis_range ON release_analysis(notes_repo, from_version, to_version);
CREATE TABLE IF NOT EXISTS update_request (
  id INTEGER PRIMARY KEY AUTOINCREMENT, container TEXT NOT NULL, host TEXT NOT NULL DEFAULT 'init01', kind TEXT NOT NULL DEFAULT 'update',
  rollback_of INTEGER, rollback_ready INTEGER, skip_backup INTEGER NOT NULL DEFAULT 0, unit TEXT, requested_by TEXT NOT NULL,
  target_version TEXT, from_version TEXT, analysis_id INTEGER, status TEXT NOT NULL, outcome TEXT, detail TEXT,
  backup TEXT, previous TEXT, requested_at INTEGER NOT NULL, started_at INTEGER, finished_at INTEGER);
CREATE TABLE IF NOT EXISTS dismissal (
  unit_key TEXT NOT NULL, to_version TEXT NOT NULL, dismissed_by TEXT NOT NULL, dismissed_at INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS dismissal_unit_version ON dismissal(unit_key, to_version);
CREATE TABLE IF NOT EXISTS setting (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS email_notification (
  id INTEGER PRIMARY KEY AUTOINCREMENT, update_key TEXT NOT NULL, recipient TEXT NOT NULL, mode TEXT NOT NULL,
  container TEXT NOT NULL, host TEXT NOT NULL DEFAULT 'init01', status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT, created_at INTEGER NOT NULL, last_attempt_at INTEGER, next_attempt_at INTEGER, sent_at INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS email_notification_update_recipient ON email_notification(update_key, recipient);
CREATE INDEX IF NOT EXISTS email_notification_status ON email_notification(status);
CREATE TABLE IF NOT EXISTS app_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, level TEXT NOT NULL, area TEXT NOT NULL, message TEXT NOT NULL, detail TEXT);
CREATE INDEX IF NOT EXISTS app_log_at ON app_log(at);
`;

const tableExists = (sqlite: Database.Database, t: string) => !!sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);

export type Db = BetterSQLite3Database & { $client: Database.Database };

/** The bootstrap only creates missing tables, so a database from before this change gets its new columns here. */
function migrate(sqlite: Database.Database) {
  const columns = (t: string) => (sqlite.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name);
  const add = (t: string, c: string, def: string) => { if (!columns(t).includes(c)) sqlite.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${def}`); };
  add("release_analysis", "security", "INTEGER");
  add("release_analysis", "security_excerpt", "TEXT");
  add("update_request", "host", "TEXT NOT NULL DEFAULT 'init01'");
  add("update_request", "kind", "TEXT NOT NULL DEFAULT 'update'");
  add("update_request", "rollback_of", "INTEGER");
  add("update_request", "rollback_ready", "INTEGER");
  add("update_request", "skip_backup", "INTEGER NOT NULL DEFAULT 0");
  // the key changes to (host, name), which SQLite cannot alter: the old rows move into the new table as init01's
  if (!columns("container").includes("host")) {
    const old = columns("container").join(", ");
    sqlite.transaction(() => {
      sqlite.exec("ALTER TABLE container RENAME TO container_old");
      sqlite.exec(CONTAINER_DDL);
      sqlite.exec(`INSERT INTO container (${old}, host) SELECT ${old}, 'init01' FROM container_old`);
      sqlite.exec("DROP TABLE container_old");
    })();
  }
  sqlite.prepare("INSERT OR IGNORE INTO host (name, reachable, checked_at) VALUES ('init01', 1, ?)").run(Date.now());
}

export function openDb(path = process.env.DB_PATH ?? "/data/diun-dashboard.db"): Db {
  const sqlite = new Database(path);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("busy_timeout = 5000");
  const hadContainer = tableExists(sqlite, "container");
  sqlite.exec(DDL);
  if (!hadContainer) sqlite.exec(CONTAINER_DDL);
  migrate(sqlite);
  return drizzle(sqlite) as Db;
}

let shared: Db | undefined;
export function db(): Db {
  shared ??= openDb();
  return shared;
}
