"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [["/", "Pendentes"], ["/historico", "Histórico"], ["/logs", "Logs"], ["/configuracoes", "Configurações"]] as const;

export function Nav({ pending }: { pending: number }) {
  const path = usePathname();
  return (
    <nav className="order-last flex h-[43px] w-full gap-5 overflow-x-auto md:order-none md:h-[55px] md:w-auto md:flex-1 md:gap-6">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className={`flex shrink-0 items-center gap-2 border-b-2 text-sm font-medium ${path === href ? "border-ink text-ink" : "border-transparent text-muted"}`}>
          {label}
          {href === "/" && <span aria-hidden className="hidden rounded-[10px] bg-selected px-2 py-px text-[13px] leading-[18px] text-ink md:inline">{pending}</span>}
        </Link>
      ))}
    </nav>
  );
}
