"use client";

import { CircleCheck, FileUp, Info, OctagonAlert, TriangleAlert } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useMemo } from "react";
import { Bar, BarChart, Cell, LabelList, Pie, PieChart, XAxis, YAxis } from "recharts";
import { formatMoney, TEXT_TONES, type Tone } from "@/components/common";
import { HistoryCard } from "@/components/history-card";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { settingsWarnings } from "@/lib/extra-checks";
import { sameAmount } from "@/lib/normalize";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { summarize } from "@/lib/summary";
import { cn } from "@/lib/utils";
import { usePettyCashStore } from "@/store/usePettyCashStore";

const statusConfig = {
  ok: { label: "ผ่านทุกข้อ (OK)", color: "var(--chart-ok)" },
  check: { label: "ต้องตรวจ", color: "var(--chart-check)" },
} satisfies ChartConfig;
const issueConfig = { count: { label: "จำนวนรายการ", color: "var(--chart-check)" } } satisfies ChartConfig;

type BannerKind = "info" | "ok" | "warn" | "bad";
const BANNER: Record<BannerKind, { icon: typeof Info; box: string; icon_: string }> = {
  info: { icon: Info, box: "border-border bg-card", icon_: "text-muted-foreground" },
  ok: { icon: CircleCheck, box: "border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10", icon_: "text-emerald-600 dark:text-emerald-400" },
  warn: { icon: TriangleAlert, box: "border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10", icon_: "text-amber-600 dark:text-amber-400" },
  bad: { icon: OctagonAlert, box: "border-rose-200 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/10", icon_: "text-rose-600 dark:text-rose-400" },
};
const BANNER_BUTTON =
  "border border-slate-200 bg-white text-slate-700 shadow-xs hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:border-zinc-600 dark:hover:bg-zinc-700 dark:hover:text-zinc-50";

/** ย่อชื่อหมวดให้พอดีแกน (ชื่อเต็มอยู่ใน Tooltip) */
const shortLabel = (label: string) => label.replace(/^ใบ Voucher:/, "Voucher:");

function Kpi({ label, value, context, tone }: { label: string; value: string; context: string; tone: Tone }) {
  return (
    <Card className="gap-0 py-0">
      <CardContent className="space-y-1 p-4">
        <p className="text-[13px] text-muted-foreground">{label}</p>
        <p className={cn("text-[26px] leading-9 font-semibold tabular-nums", TEXT_TONES[tone === "info" ? "neutral" : tone])}>{value}</p>
        <p className="text-xs text-muted-foreground tabular-nums">{context}</p>
      </CardContent>
    </Card>
  );
}

export function DashboardView() {
  const payments = usePettyCashStore((s) => s.payments);
  const vouchers = usePettyCashStore((s) => s.vouchers);
  const results = usePettyCashStore((s) => s.results);
  const source = usePettyCashStore((s) => s.source);
  const settings = usePettyCashStore((s) => s.settings);
  const hasHistory = usePettyCashStore((s) => s.history.length > 0);
  const s = useMemo(() => summarize(payments, results.payments, vouchers, results.vouchers), [payments, vouchers, results]);

  const checked = s.okCount + s.checkCount;
  const diffOk = sameAmount(s.difference, 0);
  const hasErrors = results.payments.some((r) => r.issueText.includes("✗")) || results.vouchers.some((v) => v.summary.startsWith("✗"));
  // ปิดกฎตรวจบางข้อไว้: ยังบอกว่าพร้อมส่งไม่ได้
  const switchedOff = settingsWarnings(settings, DEFAULT_SETTINGS);
  const partial = s.state === "pass" && switchedOff.length > 0;
  const kind: BannerKind = s.state === "empty" ? "info" : s.state === "pass" ? (partial ? "warn" : "ok") : hasErrors || !diffOk ? "bad" : "warn";
  const banner = BANNER[kind];
  // แสดงเฉพาะหมวดที่มีปัญหาจริง
  const issues = s.topIssues.filter((c) => c.count > 0);
  const pct = (n: number) => (checked ? Math.round((n / checked) * 100) : 0);
  const coveragePct = Math.round(s.coverage * 100);
  const covered = Math.round(s.coverage * s.expenseCount);
  const voucherPending = s.voucherCount - s.voucherMatched;
  // จำนวน HAWB รายจ่ายในไฟล์ (ตัวหารตอนยังไม่ได้กรอกใบ)
  const expenseHawbs = new Set(results.payments.filter((r, i) => r.w && (payments[i]?.costAmount ?? 0) < 0).map((r) => r.w)).size;

  return (
    <div className="space-y-5">
      {kind === "info" ? (
        <div role="status" className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-4">
          <Image src="/brand/portrait.jpg" alt="" width={56} height={56} className="size-14 rounded-full object-cover object-top" />
          <p className="min-w-0 flex-1 font-medium">ยังไม่มีไฟล์ Consol</p>
          <Link href="/payment-list" className={buttonVariants()}><FileUp />นำเข้าไฟล์</Link>
        </div>
      ) : (
        <div role="status" className={cn("flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3", banner.box)}>
          <banner.icon className={cn("size-5 shrink-0", banner.icon_)} />
          <div className="min-w-0 flex-1">
            <p className="font-medium">
              {kind === "ok" && (partial ? "ผ่านทุกข้อที่เปิดตรวจ แต่มีข้อที่ปิดไว้" : "ตรวจผ่านครบ ยอดตรงกัน พร้อมส่งการเงิน")}
              {!partial && (kind === "warn" || kind === "bad") && <>ยังมีรายการต้องแก้ <span className="tabular-nums">{s.pendingCount.toLocaleString()}</span> รายการ</>}
              {partial && kind !== "ok" && "ผ่านทุกข้อที่เปิดตรวจ แต่มีข้อที่ปิดไว้"}
            </p>
            <p className="text-sm text-muted-foreground">
              {kind === "ok" && !partial && `${source?.fileName ?? ""}${source?.filter ? ` • ${source.filter}` : ""} • ${checked.toLocaleString()} รายการ`}
              {partial && switchedOff.join(" • ")}
              {!partial && (kind === "warn" || kind === "bad") && <span className="tabular-nums">Payment List {s.checkCount.toLocaleString()} แถว • ใบ Voucher ไม่ตรง {voucherPending.toLocaleString()} ใบ • ผลต่าง {formatMoney(s.difference)} บาท</span>}
            </p>
          </div>
          {(kind === "warn" || kind === "bad") && (
            <div className="flex gap-2">
              {s.checkCount > 0 && <Link href="/payment-list" className={cn(buttonVariants({ variant: "outline", size: "sm" }), BANNER_BUTTON)}>ดู Payment List</Link>}
              {s.expenseCount > s.voucherCount && <Link href="/voucher-check" className={cn(buttonVariants({ variant: "outline", size: "sm" }), BANNER_BUTTON)}>กรอกใบ Voucher</Link>}
            </div>
          )}
        </div>
      )}

      {s.state !== "empty" && (<>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi tone="info" label="รายการที่ตรวจทั้งหมด" value={checked.toLocaleString()} context={`ยอดรวม ${formatMoney(s.expenseTotal)} บาท`} />
        <Kpi tone="ok" label="ผ่านครบทุกข้อ (OK)" value={s.okCount.toLocaleString()} context={checked ? `${pct(s.okCount)}% ของทั้งหมด` : "ยังไม่มีข้อมูล"} />
        <Kpi tone={s.checkCount ? "warn" : "ok"} label="ต้องตรวจสอบ / แก้ไข" value={s.checkCount.toLocaleString()}
          context={!checked ? "ยังไม่มีข้อมูล" : s.checkCount ? `${pct(s.checkCount)}% ต้องแก้หรือยืนยัน` : "ไม่มีรายการค้าง"} />
        <Kpi tone={diffOk ? "ok" : "bad"} label="ผลต่าง ไฟล์ − ใบ Voucher" value={formatMoney(s.difference)}
          context={!s.expenseCount ? "ยังไม่มีข้อมูล" : diffOk ? "ยอดตรงกันสมบูรณ์" : "บาท • ต้องเป็น 0"} />
      </div>

      <Card className="gap-0 py-0">
        <CardContent className="space-y-2.5 px-5 py-3.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-medium">มีใบ Voucher รองรับแล้ว</p>
            <p className="text-sm text-muted-foreground tabular-nums">
              <span className="text-xl font-semibold text-foreground">{coveragePct}%</span> • {covered.toLocaleString()} จาก {s.expenseCount.toLocaleString()} รายการ
            </p>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={coveragePct} aria-label="มีใบ Voucher รองรับแล้ว">
            <div className={cn("h-full rounded-full transition-[width] duration-700", coveragePct === 100 ? "bg-emerald-500" : "bg-brand")} style={{ width: `${coveragePct}%` }} />
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">สถานะ Payment List</CardTitle>
          </CardHeader>
          <CardContent>
            {checked ? (
              <div className="relative mx-auto aspect-square max-h-60">
                <ChartContainer config={statusConfig} className="aspect-square max-h-60">
                  <PieChart>
                    <ChartTooltip content={<ChartTooltipContent nameKey="key" hideLabel />} />
                    <Pie data={[{ key: "ok", value: s.okCount, fill: "var(--color-ok)" }, { key: "check", value: s.checkCount, fill: "var(--color-check)" }]}
                      dataKey="value" nameKey="key" innerRadius="68%" outerRadius="92%" paddingAngle={s.okCount && s.checkCount ? 2 : 0} cornerRadius={4} stroke="var(--card)" strokeWidth={2} />
                  </PieChart>
                </ChartContainer>
                <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                  <div><p className="text-3xl font-semibold tabular-nums">{pct(s.okCount)}%</p><p className="text-xs text-muted-foreground">ผ่าน</p></div>
                </div>
              </div>
            ) : <p className="grid h-60 place-items-center text-sm text-muted-foreground">ยังไม่มีข้อมูล</p>}
            <ul className="mt-4 grid gap-2 text-sm">
              {([["ok", s.okCount], ["check", s.checkCount]] as const).map(([key, n]) => (
                <li key={key} className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: statusConfig[key].color }} />
                  <span className="flex-1 text-muted-foreground">{statusConfig[key].label}</span>
                  <span className="font-medium tabular-nums">{n.toLocaleString()}</span>
                  <span className="w-12 text-right text-muted-foreground tabular-nums">{pct(n)}%</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">ปัญหาที่พบ</CardTitle>
            <CardDescription className="flex items-center gap-3 text-xs">
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-[var(--chart-check)]" />Payment List</span>
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-[var(--chart-bad)]" />ใบ Voucher</span>
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!issues.length ? <p className="grid h-40 place-items-center text-sm text-muted-foreground">ไม่พบปัญหา</p> : (
            <ChartContainer config={issueConfig} className="aspect-auto w-full" style={{ height: Math.max(120, issues.length * 34) }}>
              <BarChart data={issues.map((c) => ({ ...c, short: shortLabel(c.label) }))} layout="vertical" margin={{ left: 0, right: 40, top: 0, bottom: 0 }} barCategoryGap={7}>
                <XAxis type="number" hide allowDecimals={false} />
                <YAxis type="category" dataKey="short" width={200} tickLine={false} axisLine={false} interval={0}
                  tick={({ x, y, payload }) => (
                    // บรรทัดเดียวเสมอ (ค่าเริ่มต้นของ Recharts ตัดบรรทัดเมื่อยาว)
                    <text x={Number(x) - 4} y={Number(y)} dominantBaseline="central" textAnchor="end" fontSize={12} fill="var(--muted-foreground)">{String(payload.value)}</text>
                  )} />
                <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent hideIndicator labelFormatter={(_, payload) => payload?.[0]?.payload?.label} />} />
                <Bar dataKey="count" radius={4} minPointSize={2} background={{ fill: "var(--muted)", radius: 4 }}>
                  {issues.map((c) => (
                    <Cell key={c.label} fill={c.count ? (c.label.startsWith("ใบ Voucher") ? "var(--chart-bad)" : "var(--chart-check)") : "transparent"} />
                  ))}
                  <LabelList dataKey="count" content={({ x, y, width, height, value }) => (
                    <text x={Number(x) + Number(width) + 6} y={Number(y) + Number(height) / 2} dominantBaseline="central" fontSize={12}
                      fontWeight={value ? 600 : 400} fill={value ? "var(--foreground)" : "var(--faint)"} style={{ fontVariantNumeric: "tabular-nums" }}>
                      {String(value ?? 0)}
                    </text>
                  )} />
                </Bar>
              </BarChart>
            </ChartContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">กระทบยอด ไฟล์ Excel กับใบ Voucher</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-px overflow-hidden rounded-lg border border-border bg-border p-0 sm:grid-cols-2 lg:grid-cols-4 mx-6">
          {([
            ["ยอดรวมในไฟล์ Excel", formatMoney(s.expenseTotal), `${s.expenseCount.toLocaleString()} รายการค่าใช้จ่าย`, "neutral"],
            ["ยอดรวมตามใบ Voucher", formatMoney(s.voucherTotal), `${s.voucherCount.toLocaleString()} HAWB ที่กรอกแล้ว`, "neutral"],
            ["ผลต่าง (ต้องเป็น 0)", formatMoney(s.difference), diffOk ? "ยอดตรงกัน" : "ยอดไม่ตรง — ตรวจใบที่ขาด/เกิน", diffOk ? "ok" : "bad"],
            !s.voucherCount
              ? ["HAWB ตรงครบทุกข้อ", `0 / ${expenseHawbs.toLocaleString()}`, "ยังไม่ได้กรอกใบ Voucher", "muted"]
              : ["HAWB ตรงครบทุกข้อ", `${s.voucherMatched.toLocaleString()} / ${s.voucherCount.toLocaleString()}`, voucherPending ? `${voucherPending.toLocaleString()} ใบต้องตรวจ` : "ทุกใบตรง", voucherPending ? "warn" : "ok"],
          ] as [string, string, string, Tone | "muted"][]).map(([label, value, sub, tone]) => (
            <div key={label} className={cn("bg-card p-4", tone === "bad" && "bg-rose-50 dark:bg-rose-500/10")}>
              <p className="text-[13px] text-muted-foreground">{label}</p>
              <p className={cn("mt-1 text-xl font-semibold tabular-nums", tone === "muted" ? "text-slate-600 dark:text-zinc-300" : TEXT_TONES[tone])}>{value}</p>
              <p className="text-xs text-muted-foreground tabular-nums">{sub}</p>
            </div>
          ))}
        </CardContent>
      </Card>
      </>)}

      {(s.state !== "empty" || hasHistory) && <HistoryCard current={{ rows: checked, flagged: s.checkCount }} />}
    </div>
  );
}
