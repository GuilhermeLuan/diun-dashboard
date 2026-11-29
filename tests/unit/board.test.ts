import { expect, test } from "vitest";
import { updateEvent } from "@/lib/db";
import { dismissVersion, inventoryPending, loadBoard, requestInventory } from "@/server/board";
import { addContainer, tempDb } from "../helpers/db";

const notice = (tag: string, at: number) => ({ receivedAt: new Date(at), status: "new", image: `traefik:${tag}`, digest: `sha256:${tag}` });

test("ignoring a version hides the row until a newer one arrives", () => {
  const db = tempDb();
  addContainer(db, { name: "traefik", repo: "traefik", image: "traefik:v3.7.17", tag: "v3.7.17", tagKind: "fixed", version: "v3.7.17" });
  db.insert(updateEvent).values(notice("v3.8.0", 1)).run();
  expect(loadBoard(db).board.pending).toHaveLength(1);
  expect(dismissVersion(db, "traefik", "a@b")).toBe(true);
  expect(loadBoard(db).board.pending).toHaveLength(0);
  expect(loadBoard(db).summary.pending).toBe(0);
  expect(dismissVersion(db, "traefik", "a@b")).toBe(false);
  db.insert(updateEvent).values(notice("v3.8.1", 2)).run();
  expect(loadBoard(db).board.pending[0].candidate.to).toBe("v3.8.1");
});

test("an inventory request stays pending until the containers are re-read", () => {
  const db = tempDb();
  addContainer(db, { name: "traefik", repo: "traefik", refreshedAt: new Date(1000) });
  expect(inventoryPending(db)).toBeNull();
  requestInventory(db, new Date(2000));
  expect(inventoryPending(db)).toBe(2000);
  addContainer(db, { name: "other", repo: "other", refreshedAt: new Date(3000) });
  expect(inventoryPending(db)).toBeNull();
});
