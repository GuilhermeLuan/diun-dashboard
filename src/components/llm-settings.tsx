"use client";
import { useEffect, useState } from "react";
import type { Provider, SettingsView } from "@/lib/llm";
import { Button, Icon } from "@/components/ui";
import down from "./icons/select-down.svg";

const NAMES: Record<Provider, string> = { ollama: "Ollama", deepseek: "DeepSeek", opencode: "OpenCode Go" };
const field = "h-10 w-full min-w-0 appearance-none rounded-lg border border-line-control bg-surface px-3 text-sm font-medium text-ink";
const label = "flex min-w-0 flex-1 flex-col gap-1.5 text-[13px] leading-[18px] font-medium";

function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="relative">
      <select {...props} className={`${field} pr-9`} />
      <Icon icon={down} className="pointer-events-none absolute top-3 right-3" />
    </span>
  );
}

type SlotState = { provider: Provider | ""; model: string; ready: boolean };

function SlotForm({ title, note, state, providers, optional, onChange }: { title: string; note: string; state: SlotState; providers: Provider[]; optional?: boolean; onChange: (s: SlotState) => void }) {
  const [models, setModels] = useState<string[] | null>(null);
  const [failed, setFailed] = useState("");
  const { provider } = state;
  useEffect(() => {
    setModels(null);
    setFailed("");
    if (!provider || !state.ready) return;
    let live = true;
    fetch(`/api/settings/llm/models?provider=${provider}`)
      .then(async (r) => (r.ok ? ((await r.json()) as { models: string[] }).models : Promise.reject(await r.json())))
      .then((m) => live && setModels(m))
      .catch((e: { message?: string }) => live && setFailed(e.message ?? `Não foi possível listar os modelos de ${NAMES[provider]}.`));
    return () => { live = false; };
  }, [provider, state.ready]);
  return (
    <section className="flex flex-col gap-4 border-b border-line p-4 md:p-6">
      <div>
        <h2 className="text-[15px] leading-5 font-semibold">{title}</h2>
        <p className="text-[13px] leading-[18px] text-muted">{note}</p>
      </div>
      <div className="flex flex-col gap-4 md:flex-row md:items-start">
        <label className={label}>Provedor
          <Select aria-label={`Provedor ${title}`} value={provider} onChange={(e) => onChange({ provider: e.target.value as Provider | "", model: "", ready: true })}>
            {optional && <option value="">Nenhum</option>}
            {provider && !providers.includes(provider) && <option value={provider}>{NAMES[provider]} (sem credencial)</option>}
            {providers.map((p) => <option key={p} value={p}>{NAMES[p]}</option>)}
          </Select>
        </label>
        {provider ? (
          <label className={label}>Modelo
            {models ? (
              <Select aria-label={`Modelo ${title}`} value={state.model} onChange={(e) => onChange({ ...state, model: e.target.value })}>
                {!models.includes(state.model) && <option value={state.model}>{state.model || "Escolha um modelo"}</option>}
                {models.map((m) => <option key={m} value={m}>{m}</option>)}
              </Select>
            ) : (
              <input aria-label={`Modelo ${title}`} className={field} value={state.model} onChange={(e) => onChange({ ...state, model: e.target.value })} />
            )}
          </label>
        ) : <div className="flex-1" />}
      </div>
      {provider && !state.ready && <p className="text-[13px] text-review">{NAMES[provider]} está sem credencial no .env: o analisador pula este provedor.</p>}
      {failed && <p className="text-[13px] text-review">{failed}</p>}
    </section>
  );
}

export function LlmSettings({ initial }: { initial: SettingsView }) {
  const [primary, setPrimary] = useState<SlotState>(initial.primary);
  const [fallback, setFallback] = useState<SlotState>(initial.fallback ?? { provider: "", model: "", ready: true });
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const save = async () => {
    const slot = (s: SlotState) => ({ provider: s.provider, model: s.model });
    const res = await fetch("/api/settings/llm", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ primary: slot(primary), fallback: fallback.provider ? slot(fallback) : null }) });
    setMessage({ text: ((await res.json()) as { message: string }).message, ok: res.ok });
  };
  return (
    <div className="flex min-w-0 flex-1 flex-col self-start rounded-xl bg-surface max-lg:self-stretch">
      <SlotForm title="Principal" note="Usado em toda análise." state={primary} providers={initial.providers} onChange={setPrimary} />
      <SlotForm title="Fallback" note="Assume quando o principal falha." state={fallback} providers={initial.providers} optional onChange={setFallback} />
      <div className="flex flex-wrap items-center justify-end gap-3 rounded-b-xl bg-subtle px-4 py-3 md:px-6">
        {message && <span role="status" className={`text-[13px] ${message.ok ? "text-ready" : "text-danger"}`}>{message.text}</span>}
        <Button onClick={save}>Salvar</Button>
      </div>
    </div>
  );
}
