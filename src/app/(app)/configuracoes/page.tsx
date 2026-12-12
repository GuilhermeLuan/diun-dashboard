import { db } from "@/lib/db";
import { settingsView } from "@/lib/llm";
import { LlmSettings } from "@/components/llm-settings";
import { PageTitle } from "@/components/page-title";
import { loadBoard } from "@/server/board";

export default function SettingsPage() {
  const { summary } = loadBoard(db(), new Date());
  return (
    <main className="mx-auto flex max-w-[1120px] flex-col gap-6 px-4 pt-8 md:px-0">
      <PageTitle tab="configuracoes" pending={summary.pending} />
      <LlmSettings initial={settingsView(db())} />
    </main>
  );
}
