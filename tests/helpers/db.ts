import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { container, openDb, type Db } from "@/lib/db";

export function tempDb(): Db {
  return openDb(join(mkdtempSync(join(tmpdir(), "dd-")), "t.db"));
}

export function addContainer(db: Db, o: Partial<typeof container.$inferInsert> & { name: string; repo: string }) {
  db.insert(container).values({
    image: `${o.repo}:latest`, tag: "latest", tagKind: "floating", updatable: true, refreshedAt: new Date(),
    project: o.name, projectDir: `/home/guilherme/${o.name}`, composeService: o.name, ...o,
  }).run();
}
