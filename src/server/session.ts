import { auth } from "@/lib/auth";

export async function sessionUser(headers: Headers): Promise<{ email: string } | null> {
  const s = await auth().api.getSession({ headers });
  return s ? { email: s.user.email } : null;
}

export const unauthorized = () => Response.json({ error: "unauthorized", message: "Faça login para continuar." }, { status: 401 });
