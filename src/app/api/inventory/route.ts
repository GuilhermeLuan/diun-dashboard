import { db } from "@/lib/db";
import { inventoryPending, requestInventory } from "@/server/board";
import { sessionUser, unauthorized } from "@/server/session";

/** Asks the runner to re-read the running containers now (e.g. after an update made outside the dashboard). */
export async function POST(req: Request) {
  if (!(await sessionUser(req.headers))) return unauthorized();
  requestInventory(db());
  return Response.json({ pending: true }, { status: 202 });
}

export async function GET(req: Request) {
  if (!(await sessionUser(req.headers))) return unauthorized();
  return Response.json({ pending: inventoryPending(db()) !== null });
}
