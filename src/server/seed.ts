import { getMigrations } from "better-auth/db/migration";
import type { Auth } from "@/lib/auth";

export const MISSING_ADMIN = "ADMIN_EMAIL e ADMIN_PASSWORD são obrigatórios na primeira execução";

/** Creates Better Auth's tables and the only account (AD-005). Returns how many users it created. */
export async function seedAdmin(auth: Auth, email = process.env.ADMIN_EMAIL, password = process.env.ADMIN_PASSWORD): Promise<number> {
  await (await getMigrations(auth.options)).runMigrations();
  const ctx = await auth.$context;
  const users = await ctx.adapter.count({ model: "user" });
  if (users > 0) return 0;
  if (!email || !password) throw new Error(MISSING_ADMIN);
  const user = await ctx.internalAdapter.createUser({ email: email.toLowerCase(), name: "Admin", emailVerified: true }, { method: "email-password" });
  await ctx.internalAdapter.linkAccount({ userId: user.id, providerId: "credential", accountId: user.id, password: await ctx.password.hash(password) });
  return 1;
}
