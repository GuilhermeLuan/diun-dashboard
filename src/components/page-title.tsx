import Link from "next/link";

export function PageTitle({ tab, pending }: { tab: "pendentes" | "historico" | "configuracoes" | "logs"; pending: number }) {
  const cls = (on: boolean) => `rounded-md px-3 py-1.5 text-[13px] font-medium ${on ? "bg-surface text-ink" : "text-muted"}`;
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Atualizações</h1>
        <p className="text-sm text-muted">O modelo lê as release notes entre a versão instalada e a nova. Ele só marca: quem decide é você.</p>
      </div>
      <nav className="flex gap-1 rounded-lg bg-surface-muted p-1">
        <Link href="/" className={cls(tab === "pendentes")}>Pendentes · {pending}</Link>
        <Link href="/historico" className={cls(tab === "historico")}>Histórico</Link>
        <Link href="/configuracoes" className={cls(tab === "configuracoes")}>Configurações</Link>
        <Link href="/logs" className={cls(tab === "logs")}>Logs</Link>
      </nav>
    </div>
  );
}
