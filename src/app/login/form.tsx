"use client";

import { useState } from "react";
import { createAuthClient } from "better-auth/react";
import { Button, Logo } from "@/components/ui";

const client = createAuthClient();

export function LoginForm() {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // onSubmit, not a form action: a form action resets the fields, and the e-mail must survive a wrong password
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    const { error } = await client.signIn.email({ email: String(form.get("email")), password: String(form.get("password")) });
    if (error) {
      setError("E-mail ou senha incorretos.");
      setPending(false);
      return;
    }
    window.location.assign("/");
  }

  return (
    <form onSubmit={submit} className="flex w-full max-w-[380px] flex-col gap-4 rounded-[14px] border border-line bg-surface p-8">
      <Logo />
      <h1 className="text-xl font-semibold">Entrar no Diun Dashboard</h1>
      <p className="text-[13px] text-muted">Acesso de uma conta só. Quem entra aqui pode recriar containers no init01.</p>
      <label className="flex flex-col gap-1.5 text-[13px] font-medium">
        E-mail
        <input name="email" type="email" required autoComplete="username" placeholder="voce@exemplo.com" className="rounded-md border border-line px-3 py-2.5 text-sm font-normal placeholder:text-muted" />
      </label>
      <label className="flex flex-col gap-1.5 text-[13px] font-medium">
        Senha
        <input name="password" type="password" required autoComplete="current-password" placeholder="••••••••••" className="rounded-md border border-line px-3 py-2.5 text-sm font-normal placeholder:text-muted" />
      </label>
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      <Button type="submit" disabled={pending} className="w-full">Entrar</Button>
    </form>
  );
}
