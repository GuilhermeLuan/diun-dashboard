import { backupView } from "@/lib/backups";
import { db } from "@/lib/db";
import { settingsView } from "@/lib/llm";
import { BackupSettings } from "@/components/backup-settings";
import { LlmSettings } from "@/components/llm-settings";
import { PageHeader } from "@/components/ui";

export default function SettingsPage() {
  return (
    <main className="mx-auto flex max-w-[1232px] flex-col gap-6 px-4 py-6 md:gap-8 md:py-12">
      <PageHeader title="Configurações" />
      <div className="flex flex-col gap-4 lg:flex-row lg:gap-12">
        <div className="flex flex-col gap-1 lg:w-[352px] lg:shrink-0">
          <h2 className="text-[15px] leading-5 font-semibold">Modelo de análise</h2>
          <p className="text-[13px] leading-[18px] text-muted">Lê as release notes entre a versão instalada e a nova. As credenciais ficam no .env.</p>
        </div>
        <LlmSettings initial={settingsView(db())} />
      </div>
      <div className="flex flex-col gap-4 lg:flex-row lg:gap-12">
        <div className="flex flex-col gap-1 lg:w-[352px] lg:shrink-0">
          <h2 className="text-[15px] leading-5 font-semibold">Backups</h2>
          <p className="text-[13px] leading-[18px] text-muted">Feitos antes de cada atualização. Ficam os 2 mais recentes de cada container, sem prazo para expirar.</p>
        </div>
        <BackupSettings initial={backupView(db())} />
      </div>
    </main>
  );
}
