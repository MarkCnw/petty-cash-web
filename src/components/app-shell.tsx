"use client";

import { ClipboardCheck, FileSpreadsheet, LayoutDashboard, Lock, NotebookPen, ReceiptText, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ExportButton } from "@/components/export-button";
import { ImportProvider } from "@/components/import-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";
import { usePettyCashStore } from "@/store/usePettyCashStore";

const TABS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/payment-list", label: "Payment List", icon: FileSpreadsheet },
  { href: "/voucher-check", label: "Voucher Check", icon: ClipboardCheck },
  { href: "/error-log", label: "Error Log", icon: NotebookPen },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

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
      <header className="sticky top-0 z-30 h-[60px] border-b border-border bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex h-full max-w-[1680px] items-center gap-3 px-4 md:px-6">
          <Link href="/" className="flex items-center gap-2.5 rounded-md outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60">
            <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground"><ReceiptText className="size-4" /></span>
            <span className="text-[15px] font-semibold tracking-tight whitespace-nowrap">Petty Cash Checker</span>
          </Link>
          {hydrated && fileName && (
            <span title={fileName} className="hidden max-w-72 items-center gap-1.5 truncate rounded-md border border-border bg-muted px-2 py-1 text-xs text-muted-foreground sm:inline-flex">
              <FileSpreadsheet className="size-3.5 shrink-0" /><span className="truncate">{fileName}</span>
            </span>
          )}
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden items-center gap-1 text-xs text-slate-600 lg:inline-flex dark:text-zinc-300"><Lock className="size-3" />ข้อมูลอยู่ในเครื่องนี้เท่านั้น</span>
            <ThemeToggle />
            <ExportButton />
          </div>
        </div>
      </header>

      <nav aria-label="เมนูหลัก" className="sticky top-[60px] z-20 border-b border-border bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex max-w-[1680px] gap-1 overflow-x-auto px-4 md:px-6">
          {TABS.map(({ href, label, icon: Icon }) => {
            const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
            const n = hydrated ? badges[href] ?? 0 : 0;
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-11 shrink-0 items-center gap-2 rounded-t-md px-3 text-sm transition-colors outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 focus-visible:ring-inset",
                  active ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                )}>
                <Icon className={cn("size-4", active && "text-brand")} />
                {label}
                {n > 0 && (
                  <span className={cn("min-w-5 rounded-full px-1.5 text-center text-xs leading-5 font-semibold tabular-nums",
                    href === "/payment-list" ? "bg-amber-500/15 text-amber-700 dark:text-amber-400" : "bg-muted text-muted-foreground")}>
                    {n.toLocaleString()}
                  </span>
                )}
                {active && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand" />}
              </Link>
            );
          })}
        </div>
      </nav>

      <main className="mx-auto w-full max-w-[1680px] flex-1 px-4 py-6 md:px-6">
        {hydrated ? children : (
          <div className="animate-pulse space-y-4" aria-busy="true" aria-label="กำลังโหลดข้อมูลที่บันทึกไว้">
            <div className="h-7 w-64 rounded-md bg-muted" />
            <div className="grid gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-28 rounded-xl bg-card" />)}</div>
            <div className="h-80 rounded-xl bg-card" />
          </div>
        )}
      </main>
    </div>
    </ImportProvider>
  );
}
