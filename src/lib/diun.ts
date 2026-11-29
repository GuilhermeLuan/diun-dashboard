import { and, eq, isNull } from "drizzle-orm";
import { container, updateEvent, type Db } from "./db";
import { compareVersions, parseVersion, splitImage } from "./versions";

export type DiunPayload = { status?: string; image?: string; digest?: string; created?: string };

export function secretMatches(given: string | null, expected: string | undefined): boolean {
  return !!expected && !!given && given === expected;
}

/** Stores one Diun notice. Returns the HTTP status for the webhook. */
export function ingestNotice(db: Db, secret: string | null, payload: DiunPayload, now = new Date()): 204 | 400 | 401 {
  if (!secretMatches(secret, process.env.DIUN_WEBHOOK_SECRET)) return 401;
  const { status, image, digest } = payload;
  if (!image || !digest || (status !== "new" && status !== "update")) return 400;
  const { repo, tag } = splitImage(image);
  const match = db.select().from(container).all().find((c) => c.repo === repo);
  const inserted = db
    .insert(updateEvent)
    .values({
      receivedAt: now,
      status,
      image,
      digest,
      created: payload.created ? new Date(payload.created) : null,
      containerName: match?.name ?? null,
      candidateVersion: parseVersion(tag) ? tag : null,
    })
    .onConflictDoNothing()
    .returning({ id: updateEvent.id })
    .all();
  if (inserted.length && parseVersion(tag)) {
    // older pending fixed-tag candidates of the same repo point at the newer one
    const id = inserted[0].id;
    const open = db.select().from(updateEvent).where(and(eq(updateEvent.status, "new"), isNull(updateEvent.supersededBy))).all();
    for (const e of open) {
      const t = splitImage(e.image);
      if (e.id !== id && t.repo === repo && parseVersion(t.tag) && compareVersions(t.tag, tag) < 0) {
        db.update(updateEvent).set({ supersededBy: id }).where(eq(updateEvent.id, e.id)).run();
      }
    }
  }
  return 204;
}
