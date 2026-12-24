import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import logo from "@/components/icons/logo.svg";
import { Nav } from "@/components/nav";
import { Icon } from "@/components/ui";
import { loadBoard } from "@/server/board";
import { sessionUser } from "@/server/session";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await sessionUser(await headers());
  if (!user) redirect("/login");
  const { header, summary } = loadBoard(db());
  return (
    <div className="min-h-screen">
      <header className="flex flex-wrap items-center gap-x-8 border-b border-line bg-surface px-4 md:px-8">
        <div className="flex h-14 flex-1 md:h-[55px] items-center gap-2 md:flex-none">
          <Icon icon={logo} />
          <span className="text-[15px] font-semibold">Diun Dashboard</span>
        </div>
        <Nav pending={summary.pending} />
        <span data-testid="header-line" className="hidden text-[13px] text-muted lg:inline">{header}</span>
        <span className="flex size-8 items-center justify-center rounded-full bg-selected text-[13px] font-medium">{user.email[0].toUpperCase()}</span>
      </header>
      {children}
    </div>
  );
}
