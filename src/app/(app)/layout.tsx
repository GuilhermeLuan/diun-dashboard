import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { Logo } from "@/components/ui";
import { loadBoard } from "@/server/board";
import { sessionUser } from "@/server/session";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await sessionUser(await headers());
  if (!user) redirect("/login");
  const { header } = loadBoard(db());
  return (
    <div className="min-h-screen pb-12">
      <header className="flex items-center justify-between gap-4 border-b border-line bg-surface px-4 py-4 md:px-8">
        <div className="flex items-center gap-2.5">
          <Logo />
          <span className="text-base font-semibold">Diun Dashboard</span>
          <span className="font-mono text-xs text-muted">init01</span>
        </div>
        <div className="flex items-center gap-4">
          <span data-testid="header-line" className="hidden text-[13px] text-muted sm:inline">{header}</span>
          <span className="flex size-8 items-center justify-center rounded-full bg-info-bg text-[13px] font-semibold text-info">{user.email[0].toUpperCase()}</span>
        </div>
      </header>
      <p className="px-4 pt-3 text-xs text-muted sm:hidden">{header}</p>
      {children}
    </div>
  );
}
