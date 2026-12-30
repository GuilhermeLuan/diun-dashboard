"use client";

import { useState } from "react";
import { isValidEmail, MAX_RECIPIENTS, normalizeEmail } from "@/lib/email-address";
import type { EmailMode, EmailSecurity, EmailView } from "@/lib/email-settings";
import { Button, Icon, State } from "./ui";
import alertDanger from "./icons/alert-danger.svg";
import alertDanger16 from "./icons/alert-danger-16.svg";
import alertMuted from "./icons/alert-muted.svg";
import alertOption from "./icons/alert-option.svg";
import bellInk from "./icons/bell-ink.svg";
import bellMuted from "./icons/bell-muted.svg";
import check from "./icons/check.svg";
import eye from "./icons/eye-muted.svg";
import hide from "./icons/hide-muted.svg";
import mail from "./icons/mail.svg";
import shieldMuted from "./icons/shield-muted.svg";
import shieldOption from "./icons/shield-option.svg";
import chevronDown from "./icons/select-down.svg";

const field = "h-11 w-full min-w-0 rounded-lg border bg-surface px-3 text-sm font-medium text-ink lg:h-10";
const box = (error?: boolean, placeholder = "placeholder:text-muted") => `${field} ${placeholder} ${error ? "border-danger" : "border-line-control"}`;
const label = "flex min-w-0 flex-1 flex-col gap-1.5 text-[13px] leading-[18px] font-medium";
const MODES: { value: EmailMode; title: string; description: string; icon: typeof bellInk; muted: typeof bellInk; selected: string; border: string }[] = [
  { value: "all", title: "Todas as atualizações", description: "Qualquer nova versão detectada para um container atualizável.", icon: bellInk, muted: bellMuted, selected: "border-ink bg-subtle", border: "border-ink" },
  { value: "security", title: "Só correções de segurança", description: "Quando a análise encontra uma correção de falha de segurança.", icon: shieldOption, muted: shieldMuted, selected: "border-security bg-[#6733c40f]", border: "border-security" },
  { value: "breaking", title: "Só breaking changes", description: "Quando a análise marca a atualização como breaking change.", icon: alertOption, muted: alertMuted, selected: "border-review bg-[#ad46090f]", border: "border-review" },
];
const RADIO_DOT: Record<EmailMode, string> = { all: "bg-ink", security: "bg-security", breaking: "bg-review" };
const SECURITIES: [EmailSecurity, string][] = [["starttls", "STARTTLS"], ["tls", "TLS"], ["none", "Sem criptografia"]];
const URL = "/api/settings/email";
type SaveMessage = { text: string; ok: boolean };

export function EmailSettings({ initial }: { initial: EmailView }) {
  const [view, setView] = useState<EmailView>(initial);
  const [mode, setMode] = useState<EmailMode>(initial.mode);
  const [host, setHost] = useState(initial.host);
  const [port, setPort] = useState(initial.port == null ? "" : String(initial.port));
  const [security, setSecurity] = useState<EmailSecurity>(initial.security);
  const [user, setUser] = useState(initial.user);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [senderName, setSenderName] = useState(initial.senderName);
  const [senderEmail, setSenderEmail] = useState(initial.senderEmail);
  const [recipients, setRecipients] = useState<string[]>(initial.recipients);
  const [addValue, setAddValue] = useState("");
  const [addError, setAddError] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saveMessage, setSaveMessage] = useState<SaveMessage | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const savedPort = view.port == null ? "" : String(view.port);
  const dirty = password !== "" || mode !== view.mode || host !== view.host || port.trim() !== savedPort || security !== view.security
    || user !== view.user || senderName !== view.senderName || senderEmail !== view.senderEmail
    || recipients.length !== view.recipients.length || recipients.some((r, i) => r !== view.recipients[i]);
  const authError = view.status === "error" && view.lastTest?.ok === false && view.lastTest.error.kind === "auth" && password === "";
  const testDisabled = !view.configured || dirty || testing || saving;
  const passwordHelper = authError
    ? "O servidor recusou esta senha."
    : view.hasPassword
      ? "Senha salva. Deixe em branco para manter."
      : "A senha fica guardada e não aparece depois de salvar.";

  function changed() {
    setSaveMessage(null);
    setTestError(null);
  }

  function addRecipient() {
    const email = normalizeEmail(addValue);
    if (!isValidEmail(email)) {
      setAddError("Digite um e-mail válido.");
      return;
    }
    if (recipients.some((r) => r.toLowerCase() === email.toLowerCase())) {
      setAddError("Este e-mail já está cadastrado.");
      return;
    }
    if (recipients.length >= MAX_RECIPIENTS) {
      setAddError(`Você pode cadastrar até ${MAX_RECIPIENTS} destinatários.`);
      return;
    }
    setRecipients([...recipients, email]);
    setAddValue("");
    setAddError("");
    changed();
  }

  function removeRecipient(email: string) {
    setRecipients(recipients.filter((r) => r !== email));
    changed();
  }

  function applyView(next: EmailView) {
    setView(next);
    setMode(next.mode);
    setHost(next.host);
    setPort(next.port == null ? "" : String(next.port));
    setSecurity(next.security);
    setUser(next.user);
    setPassword("");
    setShowPassword(false);
    setSenderName(next.senderName);
    setSenderEmail(next.senderEmail);
    setRecipients(next.recipients);
    setAddValue("");
    setAddError("");
  }

  async function save() {
    setSaving(true);
    setSaveMessage(null);
    setTestError(null);
    const res = await fetch(URL, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, host, port: port.trim() ? Number(port) : null, security, user, password, senderName, senderEmail, recipients }),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { message?: string; view?: EmailView } | null;
    if (res?.ok && body?.view) {
      applyView(body.view);
      setSaveMessage({ text: body.message ?? "Configuração salva.", ok: true });
    } else {
      setSaveMessage({ text: body?.message ?? "Não foi possível salvar a configuração.", ok: false });
    }
    setSaving(false);
  }

  async function test() {
    setTesting(true);
    setTestError(null);
    const res = await fetch(`${URL}/test`, { method: "POST" }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { view?: EmailView } | null;
    if (body?.view) setView(body.view);
    else setTestError("Não foi possível enviar o e-mail de teste.");
    setTesting(false);
  }

  const status = !view.configured
    ? { tone: "neutral" as const, label: "Não configurado" }
    : view.status === "error"
      ? { tone: "failed" as const, label: "Falha no teste" }
      : { tone: "ready" as const, label: "Ativo" };

  return (
    <div className="flex min-w-0 flex-1 flex-col self-start rounded-xl bg-surface max-lg:self-stretch">
      <section className="border-b border-line p-4 md:p-6">
        <h3 className="text-[15px] leading-5 font-semibold">Avisar sobre</h3>
        <p className="text-[13px] leading-[18px] text-muted">Quais atualizações geram um e-mail.</p>
        <fieldset className="mt-4">
          <legend className="sr-only">Avisar sobre</legend>
          <div className="flex flex-col gap-3 md:flex-row">
            {MODES.map((m) => {
              const selected = mode === m.value;
              return (
                <label
                  key={m.value}
                  className={`relative flex cursor-pointer flex-col rounded-lg border p-3.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus md:min-w-0 md:flex-1 ${selected ? m.selected : "border-line bg-surface hover:bg-subtle"}`}
                >
                  <input
                    type="radio"
                    name="email-mode"
                    value={m.value}
                    checked={selected}
                    onChange={() => { setMode(m.value); changed(); }}
                    aria-label={m.title}
                    className="absolute inset-0 cursor-pointer opacity-0"
                  />
                  <span className="flex w-full items-center justify-between">
                    <Icon icon={selected ? m.icon : m.muted} />
                    <span aria-hidden className={`flex size-[18px] items-center justify-center rounded-full border bg-surface ${selected ? m.border : "border-line-control"}`}>
                      {selected && <span className={`size-2 rounded-full ${RADIO_DOT[m.value]}`} />}
                    </span>
                  </span>
                  <span className="mt-2.5 text-sm leading-5 font-semibold">{m.title}</span>
                  <span className="mt-1 text-[13px] leading-[18px] text-muted">{m.description}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      </section>

      <section className="border-b border-line p-4 md:p-6">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[15px] leading-5 font-semibold">Servidor SMTP</h3>
          <State tone={status.tone}>{status.label}</State>
        </div>
        {view.status === "error" && view.lastTest?.ok === false && (
          <div role="alert" className="mt-4 flex items-start gap-2.5 rounded-lg bg-danger/10 px-3.5 py-3">
            <Icon icon={alertDanger16} className="mt-0.5" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="text-[13px] leading-[18px] font-semibold text-danger">{view.lastTest.error.title}</p>
              <p className="text-[13px] leading-[18px]">{view.lastTest.error.detail}</p>
            </div>
          </div>
        )}
        <div className="mt-4 flex flex-col gap-4 md:flex-row md:items-start">
          <label className={label} htmlFor="email-host">Servidor
            <input id="email-host" type="text" inputMode="url" autoComplete="off" placeholder="smtp.exemplo.com" value={host} onChange={(e) => { setHost(e.target.value); changed(); }} className={box()} />
          </label>
          <label className={`${label} md:w-28 md:flex-none`} htmlFor="email-port">Porta
            <input id="email-port" type="text" inputMode="numeric" autoComplete="off" placeholder="587" value={port} onChange={(e) => { setPort(e.target.value); changed(); }} className={`${box()} tabular-nums`} />
          </label>
          <div className={`${label} md:w-44 md:flex-none`}>
            <label htmlFor="email-security">Segurança</label>
            <span className="relative">
              <select id="email-security" value={security} onChange={(e) => { setSecurity(e.target.value as EmailSecurity); changed(); }} className={`${box()} appearance-none pr-9`}>
                {SECURITIES.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select>
              <Icon icon={chevronDown} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2" />
            </span>
          </div>
        </div>
        <div className="mt-4 flex flex-col gap-4 md:flex-row md:items-start">
          <label className={label} htmlFor="email-user">Usuário
            <input id="email-user" type="text" autoComplete="off" placeholder="avisos@exemplo.com" value={user} onChange={(e) => { setUser(e.target.value); changed(); }} className={box()} />
          </label>
          <div className={`${label} max-md:flex-none`}>
            <label htmlFor="email-password">Senha</label>
            <span className="relative">
              <input
                id="email-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder={view.hasPassword ? "••••••••••••" : "Senha ou token de app"}
                value={password}
                onChange={(e) => { setPassword(e.target.value); changed(); }}
                className={`${box(authError, view.hasPassword ? "placeholder:text-ink" : "placeholder:text-muted")} pr-10`}
              />
              <button
                type="button"
                aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                onClick={() => setShowPassword((s) => !s)}
                className="absolute inset-y-0 right-0 flex w-10 cursor-pointer items-center justify-center rounded-lg"
              >
                <Icon icon={showPassword ? eye : hide} />
              </button>
            </span>
            <span className={`text-[13px] leading-[18px] font-normal ${authError ? "text-danger" : "text-muted"}`}>{passwordHelper}</span>
          </div>
        </div>
        <div className="mt-4 flex flex-col gap-4 md:flex-row md:items-start">
          <label className={label} htmlFor="email-sender-name">Nome do remetente
            <input id="email-sender-name" type="text" autoComplete="off" placeholder="Diun Dashboard" value={senderName} onChange={(e) => { setSenderName(e.target.value); changed(); }} className={box()} />
          </label>
          <label className={label} htmlFor="email-sender-email">E-mail do remetente
            <input id="email-sender-email" type="email" autoComplete="off" placeholder="avisos@exemplo.com" value={senderEmail} onChange={(e) => { setSenderEmail(e.target.value); changed(); }} className={box()} />
          </label>
        </div>
      </section>

      <section className="p-4 md:p-6">
        <h3 className="text-[15px] leading-5 font-semibold">Destinatários</h3>
        <p className="text-[13px] leading-[18px] text-muted">Quem recebe os avisos.</p>
        {recipients.length === 0 ? (
          <p className="mt-4 flex items-center gap-2.5 rounded-lg bg-subtle px-4 py-3.5 text-[13px] leading-[18px] text-muted">
            <Icon icon={mail} />
            Nenhum destinatário cadastrado. Adicione ao menos um para ativar os avisos.
          </p>
        ) : (
          <ul className="mt-4 overflow-hidden rounded-lg border border-line">
            {recipients.map((email) => (
              <li key={email} className="flex min-h-11 items-center gap-2.5 border-b border-line px-3 last:border-b-0">
                <Icon icon={mail} />
                <span className="min-w-0 flex-1 text-sm leading-5 font-medium [overflow-wrap:anywhere]">{email}</span>
                <button type="button" onClick={() => removeRecipient(email)} aria-label={`Remover ${email}`} className="min-h-11 shrink-0 cursor-pointer px-1 text-[13px] leading-[18px] font-medium text-muted hover:text-danger">Remover</button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex flex-col gap-2 md:flex-row md:items-start">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <input
              type="email"
              inputMode="email"
              autoComplete="off"
              aria-label="Novo destinatário"
              placeholder="nome@exemplo.com"
              value={addValue}
              onChange={(e) => { setAddValue(e.target.value); if (addError) setAddError(""); }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addRecipient(); } }}
              className={box(!!addError)}
            />
            {addError && <span role="alert" className="text-[13px] leading-[18px] text-danger">{addError}</span>}
          </div>
          <Button type="button" variant="secondary" onClick={addRecipient} className="lg:h-10">Adicionar</Button>
        </div>
      </section>

      <div className="flex flex-col gap-3 rounded-b-xl bg-subtle px-4 py-3 md:flex-row md:flex-wrap md:items-center md:justify-between md:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="secondary" disabled={testDisabled} onClick={test}>{testing ? "Enviando…" : "Enviar e-mail de teste"}</Button>
          {!testing && view.status === "error" && !dirty && view.lastTest?.ok === false ? (
            <span aria-live="polite" className="inline-flex items-center gap-1.5 text-[13px] leading-[18px] font-medium text-danger"><Icon icon={alertDanger} />Falha no teste.</span>
          ) : !testing && !view.configured ? (
            <span className="text-[13px] leading-[18px] text-muted">Salve a configuração para testar.</span>
          ) : !testing && dirty ? (
            <span className="text-[13px] leading-[18px] text-muted">Salve para testar as alterações.</span>
          ) : !testing && testError ? (
            <span aria-live="polite" className="inline-flex items-center gap-1.5 text-[13px] leading-[18px] font-medium text-danger"><Icon icon={alertDanger} />{testError}</span>
          ) : !testing && view.lastTest?.ok ? (
            <span aria-live="polite" className="inline-flex items-center gap-1.5 text-[13px] leading-[18px] font-medium text-ready"><Icon icon={check} />{view.lastTest.message}</span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          {saveMessage && <span role="status" className={`text-[13px] leading-[18px] ${saveMessage.ok ? "text-ready" : "text-danger"}`}>{saveMessage.text}</span>}
          <Button type="button" onClick={save} disabled={saving || testing} aria-label="Salvar configuração de e-mail">{saving ? "Salvando…" : "Salvar"}</Button>
        </div>
      </div>
    </div>
  );
}
