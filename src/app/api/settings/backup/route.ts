import { backupView, requestClear, saveBackupLimit } from "@/lib/backups";
import { db } from "@/lib/db";
import { logEvent } from "@/lib/logs";
import { sessionUser, unauthorized } from "@/server/session";

export async function GET(req: Request) {
  if (!(await sessionUser(req.headers))) return unauthorized();
  return Response.json(backupView(db()));
}

export async function PUT(req: Request) {
  if (!(await sessionUser(req.headers))) return unauthorized();
  const body = (await req.json().catch(() => null)) as { limitGb?: unknown } | null;
  const result = saveBackupLimit(db(), body?.limitGb);
  return Response.json(result.ok ? result : { error: "invalid", message: result.message }, { status: result.ok ? 200 : 400 });
}

/** Asks the runner to delete every backup made until now: this side cannot see the files (AD-001). */
export async function DELETE(req: Request) {
  const user = await sessionUser(req.headers);
  if (!user) return unauthorized();
  requestClear(db());
  logEvent(db(), "info", "backup", `limpeza pedida por ${user.email}`);
  return Response.json({ clearing: true }, { status: 202 });
}
