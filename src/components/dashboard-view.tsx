"use client";

import { CircleCheck, FileUp, Info, OctagonAlert, TriangleAlert } from "lucide-react";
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
const BANNER: Record<BannerKind, { icon: typeof Info; bar: string; icon_: string }> = {
  info: { icon: Info, bar: "border-l-blue-500", icon_: "text-blue-600 dark:text-blue-400" },
  ok: { icon: CircleCheck, bar: "border-l-emerald-500", icon_: "text-emerald-600 dark:text-emerald-400" },
  warn: { icon: TriangleAlert, bar: "border-l-amber-500", icon_: "text-amber-600 dark:text-amber-400" },
  bad: { icon: OctagonAlert, bar: "border-l-rose-500", icon_: "text-rose-600 dark:text-rose-400" },
};
const BANNER_BUTTON =
  "border border-slate-200 bg-white text-slate-700 shadow-xs hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:border-zinc-600 dark:hover:bg-zinc-700 dark:hover:text-zinc-50";

/** ย่อชื่อหมวดให้พอดีแกน (ชื่อเต็มอยู่ใน Tooltip) */
const shortLabel = (label: string) => label.replace(/^ใบ Voucher:/, "Voucher:");

const ACCENT: Record<Tone, string> = {
  info: "bg-blue-500", ok: "bg-emerald-500", warn: "bg-amber-500", bad: "bg-rose-500", neutral: "bg-zinc-400",
};

function Kpi({ label, value, context, tone }: { label: string; value: string; context: string; tone: Tone }) {
  return (
    <Card className="relative gap-0 overflow-hidden py-0">
      <span className={cn("absolute inset-x-0 top-0 h-1", ACCENT[tone])} aria-hidden />
      <CardContent className="space-y-1 p-4 pt-5">
        <p className="text-[13px] text-muted-foreground">{label}</p>
        <p className={cn("text-[28px] leading-9 font-bold tracking-tight tabular-nums", TEXT_TONES[tone === "info" ? "neutral" : tone])}>{value}</p>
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
  const s = useMemo(() => summarize(payments, results.payments, vouchers, results.vouchers), [payments, vouchers, results]);

  const checked = s.okCount + s.checkCount;
  const diffOk = sameAmount(s.difference, 0);
  const hasErrors = results.payments.some((r) => r.issueText.includes("✗")) || results.vouchers.some((v) => v.summary.startsWith("✗"));
  // ปิดกฎตรวจบางข้อไว้: ยังบอกว่าพร้อมส่งไม่ได้
  const switchedOff = settingsWarnings(settings, DEFAULT_SETTINGS);
  const partial = s.state === "pass" && switchedOff.length > 0;
  const kind: BannerKind = s.state === "empty" ? "info" : s.state === "pass" ? (partial ? "warn" : "ok") : hasErrors || !diffOk ? "bad" : "warn";
  const banner = BANNER[kind];
  const pct = (n: number) => (checked ? Math.round((n / checked) * 100) : 0);
  const coveragePct = Math.round(s.coverage * 100);
  const covered = Math.round(s.coverage * s.expenseCount);
  const voucherPending = s.voucherCount - s.voucherMatched;
  // จำนวน HAWB รายจ่ายในไฟล์ (ตัวหารตอนยังไม่ได้กรอกใบ)
  const expenseHawbs = new Set(results.payments.filter((r, i) => r.w && (payments[i]?.costAmount ?? 0) < 0).map((r) => r.w)).size;

  return (
    <div className="space-y-5">
      <div role="status" className={cn("flex flex-wrap items-center gap-3 rounded-lg border border-l-4 border-border bg-card px-4 py-3", banner.bar)}>
        <banner.icon className={cn("size-5 shrink-0", banner.icon_)} />
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            {kind === "info" && "รออัปโหลดไฟล์ Consol"}
            {kind === "ok" && "ตรวจผ่านครบ 100% — ยอดตรงกันสมบูรณ์ พร้อมส่งการเงิน"}
            {partial && "ผ่านทุกข้อที่เปิดตรวจ แต่มีข้อที่ปิดไว้"}
            {!partial && (kind === "warn" || kind === "bad") && <>ยังมีรายการต้องแก้ <span className="tabular-nums">{s.pendingCount.toLocaleString()}</span> รายการ</>}
          </p>
          <p className="text-sm text-muted-foreground">
            {kind === "info" && "นำเข้าไฟล์ที่หน้า Payment List เพื่อเริ่มตรวจ ระบบตรวจทุกแถวตามสูตรในแม่แบบ Excel"}
            {kind === "ok" && `${source?.fileName ?? ""}${source?.filter ? ` • ${source.filter}` : ""} • ${checked.toLocaleString()} รายการ`}
            {partial && `${switchedOff.join(" • ")} — เปิดคืนที่หน้า Settings ก่อนส่งการเงิน`}
            {!partial && (kind === "warn" || kind === "bad") && <span className="tabular-nums">Payment List {s.checkCount.toLocaleString()} แถว • ใบ Voucher ไม่ตรง {voucherPending.toLocaleString()} ใบ • ผลต่าง {formatMoney(s.difference)} บาท</span>}
          </p>
        </div>
        {kind === "info" && <Link href="/payment-list" className={buttonVariants()}><FileUp />อัปโหลดไฟล์</Link>}
        {(kind === "warn" || kind === "bad") && (
          <div className="flex gap-2">
            {s.checkCount > 0 && <Link href="/payment-list" className={cn(buttonVariants({ variant: "outline", size: "sm" }), BANNER_BUTTON)}>ดู Payment List</Link>}
            {s.expenseCount > s.voucherCount && <Link href="/voucher-check" className={cn(buttonVariants({ variant: "outline", size: "sm" }), BANNER_BUTTON)}>กรอกใบ Voucher</Link>}
          </div>
        )}
      </div>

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
            <div>
              <p className="text-sm font-medium">ความคืบหน้าการกระทบยอด</p>
              <p className="text-xs text-muted-foreground">รายการค่าใช้จ่ายที่มีใบ Expenses Voucher รองรับแล้ว</p>
            </div>
            <p className="text-sm text-muted-foreground tabular-nums">
              <span className="text-2xl font-bold text-foreground">{coveragePct}%</span> • {covered.toLocaleString()} จาก {s.expenseCount.toLocaleString()} รายการ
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
            <CardTitle className="text-sm">สถานะรายการใน Payment List</CardTitle>
            <CardDescription>ผ่านทุกข้อ เทียบกับรายการที่ต้องตรวจ</CardDescription>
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
                  <div><p className="text-3xl font-bold tabular-nums">{pct(s.okCount)}%</p><p className="text-xs text-muted-foreground">ผ่าน</p></div>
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
            <CardTitle className="text-sm">ปัญหาที่พบ แยกตามประเภท</CardTitle>
            <CardDescription>{s.categories.length} หมวดตรวจสอบ เรียงจากมากไปน้อย • <span className="text-amber-600 dark:text-amber-400">■</span> Payment List <span className="text-rose-600 dark:text-rose-400">■</span> ใบ Voucher</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={issueConfig} className="aspect-auto h-[420px] w-full">
              <BarChart data={s.topIssues.map((c) => ({ ...c, short: shortLabel(c.label) }))} layout="vertical" margin={{ left: 0, right: 40, top: 0, bottom: 0 }} barCategoryGap={7}>
                <XAxis type="number" hide allowDecimals={false} />
                <YAxis type="category" dataKey="short" width={200} tickLine={false} axisLine={false} interval={0}
                  tick={({ x, y, payload }) => (
                    // บรรทัดเดียวเสมอ (ค่าเริ่มต้นของ Recharts ตัดบรรทัดเมื่อยาว)
                    <text x={Number(x) - 4} y={Number(y)} dominantBaseline="central" textAnchor="end" fontSize={12} fill="var(--muted-foreground)">{String(payload.value)}</text>
                  )} />
                <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent hideIndicator labelFormatter={(_, payload) => payload?.[0]?.payload?.label} />} />
                <Bar dataKey="count" radius={4} minPointSize={2} background={{ fill: "var(--muted)", radius: 4 }}>
                  {s.topIssues.map((c) => (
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
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">กระทบยอด: ไฟล์ Excel เทียบใบ Expenses Voucher</CardTitle>
          <CardDescription>ข้อมูลจากหน้า Voucher Check</CardDescription>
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
              <p className={cn("mt-1 text-xl font-bold tabular-nums", tone === "muted" ? "text-slate-600 dark:text-zinc-300" : TEXT_TONES[tone])}>{value}</p>
              <p className="text-xs text-muted-foreground tabular-nums">{sub}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <HistoryCard current={{ rows: checked, flagged: s.checkCount }} />
    </div>
  );
}
