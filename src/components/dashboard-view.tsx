"use client";

import { ArrowUpRight as ArrowUpRightIcon, ChartColumn as ChartBarIcon, ChartRing as ChartDonutIcon, ChartLine as ChartLineUpIcon, CheckmarkFilled as CheckCircleIcon, DocumentImport as FileArrowUpIcon, Meter as GaugeIcon, Information as InfoIcon, ListChecked as ListChecksIcon, Compare as ScalesIcon, CheckmarkOutline as SealCheckIcon, Dashboard as SquaresFourIcon, ChartStacked as StackIcon, Warning as WarningCircleIcon, WarningAlt as WarningIcon, Misuse as WarningOctagonIcon, type CarbonIconType as Icon } from "@carbon/icons-react";
import Link from "next/link";
import { useMemo, type ReactNode } from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, LabelList, Line, Pie, PieChart, PolarAngleAxis,
  RadialBar, RadialBarChart, Treemap, XAxis, YAxis,
} from "recharts";
import { formatMoney } from "@/components/common";
import { CheckReportCard } from "@/components/check-report-card";
import { HistoryCard } from "@/components/history-card";
import { buttonVariants } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { dashboardSeries } from "@/lib/dashboard-series";
import { settingsWarnings } from "@/lib/extra-checks";
import { sameAmount } from "@/lib/normalize";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { summarize } from "@/lib/summary";
import { cn } from "@/lib/utils";
import { usePettyCashStore } from "@/store/usePettyCashStore";

type Pastel = "mint" | "pink" | "butter" | "lilac" | "sky";
const BG: Record<Pastel, string> = {
  mint: "bg-[var(--mint)]", pink: "bg-[var(--pink)]", butter: "bg-[var(--butter)]", lilac: "bg-[var(--lilac)]", sky: "bg-[var(--sky)]",
};
const strong = (c: Pastel) => `var(--${c}-strong)`;
const COLORS: Pastel[] = ["mint", "butter", "pink", "lilac", "sky"];

const config = {
  amount: { label: "ยอดจ่าย (บาท)", color: "var(--mint-strong)" },
  rows: { label: "จำนวนรายการ", color: "var(--ink)" },
  total: { label: "ยอดสะสม (บาท)", color: "var(--lilac-strong)" },
  ok: { label: "ผ่าน", color: "var(--mint-strong)" },
  check: { label: "ต้องตรวจ", color: "var(--butter-strong)" },
  count: { label: "จำนวนรายการ", color: "var(--butter-strong)" },
} satisfies ChartConfig;

/** ย่อตัวเลขบนแกน: 12500 → 12.5k */
const short = (n: number) => (Math.abs(n) >= 1000 ? `${+(n / 1000).toFixed(1)}k` : String(n));
/** ย่อชื่อหมวดให้พอดีแกน (ชื่อเต็มอยู่ใน Tooltip) */
const shortLabel = (label: string) => label.replace(/^ใบ Voucher:/, "Voucher:");

const axis = { tickLine: false, axisLine: false, fontSize: 12 } as const;

/** ปุ่มลูกศรวงกลมมุมการ์ด */
function GoTo({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} aria-label={label} title={label}
      className="grid size-10 shrink-0 place-items-center rounded-full bg-card text-foreground transition-transform outline-none hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring">
      <ArrowUpRightIcon className="size-4" />
    </Link>
  );
}

function Kpi({ color, icon: KpiIcon, label, value, context, href }: { color: Pastel; icon: Icon; label: string; value: string; context: string; href: string }) {
  return (
    <div className={cn("rounded-3xl p-5", BG[color])}>
      <div className="flex items-center justify-between gap-2">
        <span className="grid size-10 place-items-center rounded-xl bg-card"><KpiIcon className="size-5" /></span>
        <GoTo href={href} label={`ดู${label}`} />
      </div>
      <p className="mt-4 text-sm font-medium">{label}</p>
      <p className="mt-1 text-3xl leading-10 font-semibold tabular-nums">{value}</p>
      <p className="text-xs opacity-75 tabular-nums">{context}</p>
    </div>
  );
}

function Panel({ title, icon: PanelIcon, className, extra, children }: { title: string; icon: Icon; className?: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className={cn("min-w-0 rounded-3xl bg-card p-5", className)}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold"><PanelIcon className="size-5" />{title}</h2>
        {extra}
      </div>
      {children}
    </section>
  );
}

const Legend = ({ items }: { items: [string, string][] }) => (
  <ul className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
    {items.map(([label, color]) => <li key={label} className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: color }} />{label}</li>)}
  </ul>
);

const NoData = ({ children = "ยังไม่มีข้อมูล" }: { children?: string }) => (
  <p className="grid h-56 place-items-center text-sm text-muted-foreground">{children}</p>
);

/** ช่องของ Treemap: สีพาสเทลวนตามลำดับ เขียนชื่อเมื่อช่องกว้างพอ */
function Tile({ x = 0, y = 0, width = 0, height = 0, index = 0, name = "" }: { x?: number; y?: number; width?: number; height?: number; index?: number; name?: string }) {
  const fit = Math.floor((width - 20) / 7);
  return (
    <g>
      <rect x={x + 2} y={y + 2} width={Math.max(0, width - 4)} height={Math.max(0, height - 4)} rx={12} fill={`var(--${COLORS[index % COLORS.length]})`} />
      {fit >= 4 && height >= 32 && (
        <text x={x + 12} y={y + 23} fontSize={12} fill="var(--foreground)">{name.length > fit ? `${name.slice(0, fit - 1)}…` : name}</text>
      )}
    </g>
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
  const series = useMemo(() => dashboardSeries(payments, results.payments), [payments, results]);

  const checked = s.okCount + s.checkCount;
  const diffOk = sameAmount(s.difference, 0);
  const hasErrors = results.payments.some((r) => r.issueText.includes("✗")) || results.vouchers.some((v) => v.summary.startsWith("✗"));
  // ปิดกฎตรวจบางข้อไว้: ยังบอกว่าพร้อมส่งไม่ได้
  const switchedOff = settingsWarnings(settings, DEFAULT_SETTINGS);
  const partial = s.state === "pass" && switchedOff.length > 0;
  const ready = s.state === "pass" && !partial;
  const bad = !ready && !partial && (hasErrors || !diffOk);
  const BannerIcon = ready ? CheckCircleIcon : bad ? WarningOctagonIcon : WarningIcon;
  // แสดงเฉพาะหมวดที่มีปัญหาจริง
  const issues = s.topIssues.filter((c) => c.count > 0);
  const pct = (n: number) => (checked ? Math.round((n / checked) * 100) : 0);
  const coveragePct = Math.round(s.coverage * 100);
  const covered = Math.round(s.coverage * s.expenseCount);
  const voucherPending = s.voucherCount - s.voucherMatched;
  // จำนวน HAWB รายจ่ายในไฟล์ (ตัวหารตอนยังไม่ได้กรอกใบ)
  const expenseHawbs = new Set(results.payments.filter((r, i) => r.w && (payments[i]?.costAmount ?? 0) < 0).map((r) => r.w)).size;
  const spent = series.byCategory.reduce((t, c) => t + c.amount, 0);
  const empty = s.state === "empty";

  return (
    <div className="space-y-4">
      <div className="pb-1">
        <h1 className="text-3xl font-semibold">ภาพรวมงวดนี้</h1>
        {source && <p className="mt-1 text-sm text-muted-foreground">{source.fileName}{source.filter ? ` • ${source.filter}` : ""}</p>}
      </div>

      {empty ? (
        <div role="status" className={cn("flex flex-wrap items-center gap-4 rounded-3xl p-6", BG.mint)}>
          <span className="grid size-14 place-items-center rounded-2xl bg-card"><InfoIcon className="size-7" /></span>
          <p className="min-w-0 flex-1 text-lg font-semibold">ยังไม่มีไฟล์ Consol</p>
          <Link href="/payment-list" className={cn(buttonVariants(), "h-11 rounded-full px-5")}><FileArrowUpIcon />นำเข้าไฟล์</Link>
        </div>
      ) : (<>
        <div role="status" className={cn("flex flex-wrap items-center gap-4 rounded-3xl px-5 py-4", BG[ready ? "mint" : bad ? "pink" : "butter"])}>
          <span className="grid size-10 place-items-center rounded-xl bg-card"><BannerIcon className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold">
              {ready ? "ตรวจผ่านครบ ยอดตรงกัน พร้อมส่งการเงิน"
                : partial ? "ผ่านทุกข้อที่เปิดตรวจ แต่มีข้อที่ปิดไว้"
                : <>ยังมีรายการต้องแก้ <span className="tabular-nums">{s.pendingCount.toLocaleString()}</span> รายการ</>}
            </p>
            <p className="text-sm opacity-75 tabular-nums">
              {ready ? `${checked.toLocaleString()} รายการ`
                : partial ? switchedOff.join(" • ")
                : `Payment List ${s.checkCount.toLocaleString()} แถว • ใบ Voucher ไม่ตรง ${voucherPending.toLocaleString()} ใบ • ผลต่าง ${formatMoney(s.difference)} บาท`}
            </p>
          </div>
          {!ready && !partial && (
            <div className="flex flex-wrap gap-2">
              {s.checkCount > 0 && <Link href="/payment-list" className={cn(buttonVariants({ size: "sm" }), "h-9 rounded-full px-4")}>ดู Payment List</Link>}
              {s.expenseCount > s.voucherCount && <Link href="/voucher-check" className={cn(buttonVariants({ size: "sm" }), "h-9 rounded-full px-4")}>กรอกใบ Voucher</Link>}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi color="sky" icon={ListChecksIcon} href="/payment-list" label="รายการที่ตรวจ" value={checked.toLocaleString()} context={`ยอดรวม ${formatMoney(s.expenseTotal)} บาท`} />
          <Kpi color="mint" icon={SealCheckIcon} href="/payment-list" label="ผ่านครบทุกข้อ" value={s.okCount.toLocaleString()} context={`${pct(s.okCount)}% ของทั้งหมด`} />
          <Kpi color="butter" icon={WarningCircleIcon} href="/payment-list" label="ต้องตรวจ / แก้ไข" value={s.checkCount.toLocaleString()}
            context={s.checkCount ? `${pct(s.checkCount)}% ต้องแก้หรือยืนยัน` : "ไม่มีรายการค้าง"} />
          <Kpi color={diffOk ? "lilac" : "pink"} icon={ScalesIcon} href="/voucher-check" label="ผลต่าง ไฟล์ − ใบ Voucher" value={formatMoney(s.difference)}
            context={diffOk ? "ยอดตรงกัน" : "บาท • ต้องเป็น 0"} />
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {/* สองแกน: แท่ง = ยอดเงิน (ซ้าย), เส้น = จำนวนรายการ (ขวา) */}
          <Panel title="ยอดจ่ายและจำนวนรายการรายวัน" icon={ChartBarIcon} className="lg:col-span-2"
            extra={<Legend items={[["ยอดจ่าย (บาท)", "var(--mint-strong)"], ["จำนวนรายการ", "var(--ink)"]]} />}>
            {!series.byDate.length ? <NoData>ไฟล์ไม่มีวันที่</NoData> : (
              <ChartContainer config={config} className="aspect-auto h-64 w-full">
                <ComposedChart data={series.byDate} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 4" />
                  <XAxis dataKey="label" {...axis} />
                  <YAxis yAxisId="amount" width={44} tickFormatter={short} {...axis} />
                  <YAxis yAxisId="rows" orientation="right" width={32} allowDecimals={false} {...axis} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar yAxisId="amount" dataKey="amount" fill="var(--color-amount)" radius={10} maxBarSize={36} />
                  <Line yAxisId="rows" dataKey="rows" type="monotone" stroke="var(--color-rows)" strokeWidth={2.5} dot={{ r: 4, fill: "var(--card)", strokeWidth: 2 }} />
                </ComposedChart>
              </ChartContainer>
            )}
          </Panel>

          <Panel title="ความคืบหน้า" icon={GaugeIcon}>
            <div className="relative mx-auto h-48 max-w-48">
              <ChartContainer config={config} className="aspect-square h-48 w-full">
                <RadialBarChart data={[{ value: coveragePct, fill: "var(--lilac-strong)" }, { value: pct(s.okCount), fill: "var(--mint-strong)" }]}
                  startAngle={90} endAngle={-270} innerRadius="58%" outerRadius="100%" barSize={14}>
                  <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
                  <RadialBar dataKey="value" background={{ fill: "var(--muted)" }} cornerRadius={8} />
                </RadialBarChart>
              </ChartContainer>
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                <div><p className="text-2xl font-semibold tabular-nums">{pct(s.okCount)}%</p><p className="text-xs text-muted-foreground">ผ่าน</p></div>
              </div>
            </div>
            <dl className="mt-4 space-y-2 text-sm tabular-nums">
              {([["แถวที่ผ่านทุกข้อ", "var(--mint-strong)", `${s.okCount.toLocaleString()} / ${checked.toLocaleString()}`], ["มีใบ Voucher รองรับ", "var(--lilac-strong)", `${covered.toLocaleString()} / ${s.expenseCount.toLocaleString()}`]] as const).map(([label, color, value]) => (
                <div key={label} className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: color }} />
                  <dt className="flex-1 text-muted-foreground">{label}</dt><dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          </Panel>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Panel title="ปัญหาที่พบ" icon={WarningIcon} className="lg:col-span-2"
            extra={<Legend items={[["Payment List", "var(--butter-strong)"], ["ใบ Voucher", "var(--pink-strong)"]]} />}>
            {!issues.length ? <NoData>ไม่พบปัญหา</NoData> : (
              <ChartContainer config={config} className="aspect-auto w-full" style={{ height: Math.max(224, issues.length * 36) }}>
                <BarChart data={issues.map((c) => ({ ...c, short: shortLabel(c.label) }))} layout="vertical" margin={{ left: 0, right: 40, top: 0, bottom: 0 }} barCategoryGap={7}>
                  <XAxis type="number" hide allowDecimals={false} />
                  <YAxis type="category" dataKey="short" width={200} interval={0} tickLine={false} axisLine={false}
                    tick={({ x, y, payload }) => (
                      // บรรทัดเดียวเสมอ (ค่าเริ่มต้นของ Recharts ตัดบรรทัดเมื่อยาว)
                      <text x={Number(x) - 4} y={Number(y)} dominantBaseline="central" textAnchor="end" fontSize={12} fill="var(--muted-foreground)">{String(payload.value)}</text>
                    )} />
                  <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent hideIndicator labelFormatter={(_, payload) => payload?.[0]?.payload?.label} />} />
                  <Bar dataKey="count" radius={8} maxBarSize={22} background={{ fill: "var(--muted)", radius: 8 }}>
                    {issues.map((c) => <Cell key={c.label} fill={c.label.startsWith("ใบ Voucher") ? "var(--pink-strong)" : "var(--butter-strong)"} />)}
                    <LabelList dataKey="count" position="right" fontSize={12} fontWeight={600} fill="var(--foreground)" />
                  </Bar>
                </BarChart>
              </ChartContainer>
            )}
          </Panel>

          <Panel title="ยอดจ่ายตามหมวด" icon={ChartDonutIcon}>
            {!spent ? <NoData /> : (<>
              <ChartContainer config={config} className="mx-auto aspect-square h-48">
                <PieChart>
                  <ChartTooltip content={<ChartTooltipContent nameKey="label" hideLabel />} />
                  <Pie data={series.byCategory} dataKey="amount" nameKey="label" innerRadius="55%" outerRadius="95%" paddingAngle={series.byCategory.length > 1 ? 3 : 0} cornerRadius={8} stroke="none">
                    {series.byCategory.map((c, i) => <Cell key={c.label} fill={strong(COLORS[i % COLORS.length])} />)}
                  </Pie>
                </PieChart>
              </ChartContainer>
              <ul className="mt-4 space-y-2 text-sm tabular-nums">
                {series.byCategory.map((c, i) => (
                  <li key={c.label} className="flex items-center gap-2">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: strong(COLORS[i % COLORS.length]) }} />
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">{c.label}</span>
                    <span className="font-medium">{formatMoney(c.amount)}</span>
                    <span className="w-10 text-right text-muted-foreground">{Math.round((c.amount / spent) * 100)}%</span>
                  </li>
                ))}
              </ul>
            </>)}
          </Panel>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Panel title="ยอดสะสม" icon={ChartLineUpIcon}>
            {!series.byDate.length ? <NoData>ไฟล์ไม่มีวันที่</NoData> : (
              <ChartContainer config={config} className="aspect-auto h-56 w-full">
                <AreaChart data={series.byDate} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 4" />
                  <XAxis dataKey="label" {...axis} />
                  <YAxis width={44} tickFormatter={short} {...axis} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Area dataKey="total" type="monotone" stroke="var(--color-total)" strokeWidth={2.5} fill="var(--lilac)" fillOpacity={1} />
                </AreaChart>
              </ChartContainer>
            )}
          </Panel>

          <Panel title="ผลตรวจรายวัน" icon={StackIcon} extra={<Legend items={[["ผ่าน", "var(--mint-strong)"], ["ต้องตรวจ", "var(--butter-strong)"]]} />}>
            {!series.byDate.length ? <NoData>ไฟล์ไม่มีวันที่</NoData> : (
              <ChartContainer config={config} className="aspect-auto h-56 w-full">
                <BarChart data={series.byDate} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 4" />
                  <XAxis dataKey="label" {...axis} />
                  <YAxis width={28} allowDecimals={false} {...axis} />
                  <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent />} />
                  <Bar dataKey="ok" stackId="day" fill="var(--color-ok)" maxBarSize={36} />
                  <Bar dataKey="check" stackId="day" fill="var(--color-check)" radius={[8, 8, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ChartContainer>
            )}
          </Panel>

          <Panel title="บริษัทที่ยอดจ่ายสูง" icon={SquaresFourIcon}>
            {!series.byConsignee.length ? <NoData /> : (
              <ChartContainer config={config} className="aspect-auto h-56 w-full">
                <Treemap data={series.byConsignee.map((c) => ({ name: c.label, amount: c.amount }))} dataKey="amount" nameKey="name" content={<Tile />} isAnimationActive={false}>
                  <ChartTooltip content={<ChartTooltipContent nameKey="name" hideLabel />} />
                </Treemap>
              </ChartContainer>
            )}
          </Panel>
        </div>

        <Panel title="กระทบยอด ไฟล์ Excel กับใบ Voucher" icon={ScalesIcon}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {([
              ["sky", "ยอดรวมในไฟล์ Excel", formatMoney(s.expenseTotal), `${s.expenseCount.toLocaleString()} รายการค่าใช้จ่าย`],
              ["lilac", "ยอดรวมตามใบ Voucher", formatMoney(s.voucherTotal), `${s.voucherCount.toLocaleString()} HAWB ที่กรอกแล้ว`],
              [diffOk ? "mint" : "pink", "ผลต่าง (ต้องเป็น 0)", formatMoney(s.difference), diffOk ? "ยอดตรงกัน" : "ยอดไม่ตรง ตรวจใบที่ขาด/เกิน"],
              !s.voucherCount
                ? ["butter", "HAWB ตรงครบทุกข้อ", `0 / ${expenseHawbs.toLocaleString()}`, "ยังไม่ได้กรอกใบ Voucher"]
                : [voucherPending ? "butter" : "mint", "HAWB ตรงครบทุกข้อ", `${s.voucherMatched.toLocaleString()} / ${s.voucherCount.toLocaleString()}`, voucherPending ? `${voucherPending.toLocaleString()} ใบต้องตรวจ` : "ทุกใบตรง"],
            ] as [Pastel, string, string, string][]).map(([color, label, value, sub]) => (
              <div key={label} className={cn("rounded-2xl p-4", BG[color])}>
                <p className="text-sm">{label}</p>
                <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
                <p className="text-xs opacity-75 tabular-nums">{sub}</p>
              </div>
            ))}
          </div>
        </Panel>

        <CheckReportCard />
      </>)}

      {(!empty || hasHistory) && <HistoryCard current={{ rows: checked, flagged: s.checkCount }} />}
    </div>
  );
}
