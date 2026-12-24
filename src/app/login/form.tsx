"use client";

import { useState } from "react";
import { createAuthClient } from "better-auth/react";
import logo from "@/components/icons/logo-login.svg";
import { Button, Icon } from "@/components/ui";

const client = createAuthClient();
const field = "h-10 rounded-lg border border-line-control bg-surface px-3 text-sm font-medium placeholder:text-muted";
const label = "flex flex-col gap-1.5 text-[13px] leading-[18px] font-medium";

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
    <form onSubmit={submit} className="flex w-full max-w-[400px] flex-col gap-6 rounded-2xl bg-surface p-8">
      <Icon icon={logo} />
      <div className="flex flex-col gap-2">
        <h1 className="text-xl leading-[26px] font-semibold tracking-[-0.01em]">Entrar no Diun Dashboard</h1>
        <p className="text-[13px] leading-[18px] text-muted">Acesso de uma conta só. Quem entra aqui pode recriar containers no init01.</p>
      </div>
      <div className="flex flex-col gap-4">
        <label className={label}>
          E-mail
          <input name="email" type="email" required autoComplete="username" autoFocus placeholder="voce@exemplo.com" className={field} />
        </label>
        <label className={label}>
          Senha
          <input name="password" type="password" required autoComplete="current-password" placeholder="••••••••••" className={field} />
        </label>
      </div>
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      <Button type="submit" disabled={pending} className="w-full">Entrar</Button>
    </form>
  );
}
