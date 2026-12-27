"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { DataSafety } from "@/components/data-safety";
import { ImportProvider } from "@/components/import-provider";
import { NAV } from "@/components/nav-items";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";
import { usePettyCashStore } from "@/store/usePettyCashStore";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const hydrated = usePettyCashStore((s) => s.hydrated);
  const fileName = usePettyCashStore((s) => s.source?.fileName);
  const toCheck = usePettyCashStore((s) => s.results.payments.filter((r) => r.status === "ตรวจ").length);
  const logged = usePettyCashStore((s) => s.errorLog.length);
  const badges: Record<string, number> = { "/payment-list": toCheck, "/error-log": logged };

  return (
    <ImportProvider>
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-border bg-background">
        <div className="mx-auto flex h-14 max-w-[1680px] items-center gap-6 px-4 md:px-6">
          <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Image src="/brand/avatar.jpg" alt="" width={32} height={32} priority className="size-8 rounded-full object-cover ring-1 ring-border" />
            <span className="text-[15px] font-semibold whitespace-nowrap">Petty Cash Checker</span>
          </Link>

          <nav aria-label="เมนูหลัก" className="-mb-px flex h-full min-w-0 flex-1 gap-1 overflow-x-auto">
            {NAV.map(({ href, label }) => {
              const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
              const n = hydrated ? badges[href] ?? 0 : 0;
              return (
                <Link key={href} href={href} aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-full shrink-0 items-center gap-1.5 border-b-2 px-2.5 text-sm transition-colors outline-none focus-visible:bg-muted",
                    active ? "border-foreground font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                  )}>
                  {label}
                  {n > 0 && (
                    <span className={cn("min-w-5 rounded-full px-1.5 text-center text-xs leading-5 font-medium tabular-nums",
                      href === "/payment-list" ? "bg-amber-500/15 text-amber-800 dark:text-amber-300" : "bg-muted text-muted-foreground")}>
                      {n.toLocaleString()}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-3">
            {hydrated && fileName && (
              <span title={fileName} className="hidden max-w-64 truncate text-xs text-muted-foreground xl:block">{fileName}</span>
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1680px] flex-1 px-4 py-6 md:px-6">
        {hydrated && <DataSafety />}
        {hydrated ? children : (
          <div className="animate-pulse space-y-4" aria-busy="true" aria-label="กำลังโหลดข้อมูลที่บันทึกไว้">
            <div className="h-7 w-64 rounded-md bg-muted" />
            <div className="h-80 rounded-xl bg-card" />
          </div>
        )}
      </main>
    </div>
    </ImportProvider>
  );
}
