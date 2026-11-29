import Database from "better-sqlite3";
import { betterAuth } from "better-auth";

export function createAuth(path = process.env.DB_PATH ?? "/data/diun-dashboard.db") {
  const sqlite = new Database(path);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("busy_timeout = 5000");
  return betterAuth({
    database: sqlite,
    emailAndPassword: { enabled: true, disableSignUp: true },
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.BETTER_AUTH_URL,
    trustedOrigins: process.env.BETTER_AUTH_URL ? [process.env.BETTER_AUTH_URL] : [],
  });
}

export type Auth = ReturnType<typeof createAuth>;

let shared: Auth | undefined;
/** Lazy so that `next build` never opens the database. */
export function auth(): Auth {
  shared ??= createAuth();
  return shared;
}
