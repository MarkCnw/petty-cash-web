"use client";

import { createColumnHelper } from "@tanstack/react-table";
import { Building2, Check, CheckCheck, CornerDownLeft, ListChecks, Pencil, Search, Trash2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Dash, EmptyState, formatMoney, PageHeader, Pill, Tags, TONES, toneOf, voucherTags, type Tone } from "@/components/common";
import { DataTable, type Align, type Features } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { parseAmount } from "@/lib/error-log";
import { normCode } from "@/lib/normalize";
import type { VoucherResult, VoucherRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { validate } from "@/lib/validator";
import { duplicateTitle } from "@/lib/hawb-duplicates";
import { groupPending, pendingVouchers, voucherFromPending, type PendingGroup, type PendingItem } from "@/lib/voucher-queue";
import { usePettyCashStore } from "@/store/usePettyCashStore";

const QUICK_AMOUNTS = [150, 200, 321, 400, 521];
const PAGE = 12; // จำนวนกลุ่มบริษัทที่แสดงต่อครั้ง

interface Candidate { w: string; consignee: string; amount: number; covered: boolean }
interface Entry { index: number; row: VoucherRow; result: VoucherResult }

const helper = createColumnHelper<Features, Entry>();
const ALIGN: Record<string, Align> = { no: "right", cost: "right", excel: "right", result: "center", del: "right" };
const amountOrDash = (n: number | null) => (n === null ? <Dash /> : formatMoney(n));

const OK_BUTTON =
  "border-emerald-300 bg-emerald-50 text-emerald-700 hover:border-emerald-400 hover:bg-emerald-100 hover:text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-400 dark:hover:border-emerald-500/60 dark:hover:bg-emerald-500/20 dark:hover:text-emerald-300";

/** แท็ก Job # ของไฟล์ Consol (หลายค่า = แสดงค่าแรก +n) */
function JobTag({ jobs }: { jobs: string[] }) {
  if (!jobs.length) return <span className="text-xs text-faint">ไม่มี Job #</span>;
  return (
    <span title={jobs.join(", ")} className="rounded border border-border bg-muted px-1.5 text-xs leading-5 whitespace-nowrap text-muted-foreground tabular-nums">
      {jobs[0]}{jobs.length > 1 && ` +${jobs.length - 1}`}
    </span>
  );
}

/** เน้นเลข 6 หลักท้าย ให้เทียบกับใบกระดาษที่เขียนแค่ 6 หลัก */
function HawbCode({ hawb }: { hawb: string }) {
  return (
    <span className="whitespace-nowrap tabular-nums">
      <span className="text-xs text-slate-500 dark:text-zinc-400">{hawb.slice(0, -6)}</span>
      <span className="text-[15px] font-semibold tracking-wide text-slate-900 dark:text-zinc-50">{hawb.slice(-6)}</span>
    </span>
  );
}

/** แถวหนึ่งในกล่องเทียบกับ Excel */
function CompareRow({ label, value, result }: { label: string; value: ReactNode; result: string }) {
  const tone: Tone | null = result && result !== "–" ? toneOf(result) : null;
  const Icon = tone === "ok" ? Check : tone ? TriangleAlert : null;
  return (
    <div className="flex items-center gap-2 py-1.5 text-sm" title={result || undefined}>
      <span className="w-20 shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 truncate font-medium tabular-nums">{value}</span>
      {tone && Icon && (
        <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full border px-2 text-xs leading-5", TONES[tone])}>
          <Icon className="size-3" />{tone === "ok" ? "ตรง" : tone === "warn" ? "ดูอีกที" : "ไม่ตรง"}
        </span>
      )}
    </div>
  );
}

export function VoucherCheckView() {
  const payments = usePettyCashStore((s) => s.payments);
  const paymentResults = usePettyCashStore((s) => s.results.payments);
  const vouchers = usePettyCashStore((s) => s.vouchers);
  const voucherResults = usePettyCashStore((s) => s.results.vouchers);
  const settings = usePettyCashStore((s) => s.settings);
  const addVoucher = usePettyCashStore((s) => s.addVoucher);
  const addVouchers = usePettyCashStore((s) => s.addVouchers);
  const removeVoucher = usePettyCashStore((s) => s.removeVoucher);
  const insertVoucher = usePettyCashStore((s) => s.insertVoucher);

  const [hawb, setHawb] = useState("");
  const [consignee, setConsignee] = useState("");
  const [cost, setCost] = useState("");
  const [job, setJob] = useState("");
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [shown, setShown] = useState(PAGE);
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [query, setQuery] = useState("");
  const [queueQuery, setQueueQuery] = useState("");
  const hawbRef = useRef<HTMLInputElement>(null);
  const consigneeRef = useRef<HTMLInputElement>(null);
  const costRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const pending = useMemo(() => pendingVouchers(payments, paymentResults), [payments, paymentResults]);
  const groups = useMemo(() => groupPending(pending), [pending]);
  // ค้นหาด่วนในรายการรอตรวจ: เลข HAWB หรือชื่อบริษัท
  const queueGroups = useMemo(() => {
    const q = normCode(queueQuery);
    const text = queueQuery.trim().toUpperCase();
    if (!q) return groups;
    return groups.flatMap((g) => {
      if (g.label.toUpperCase().includes(text)) return [g];
      const items = g.items.filter((i) => i.hawb.includes(q));
      return items.length ? [{ ...g, items, total: items.reduce((t, i) => t + i.amount, 0) }] : [];
    });
  }, [groups, queueQuery]);
  const catalog = useMemo(() => {
    const map = new Map<string, Candidate>();
    payments.forEach((row, i) => {
      const r = paymentResults[i];
      if (!r?.w) return;
      const c = map.get(r.w) ?? { w: r.w, consignee: row.consignee, amount: 0, covered: false };
      c.amount -= row.costAmount ?? 0;
      c.covered ||= r.voucherMatch.startsWith("✓");
      map.set(r.w, c);
    });
    return [...map.values()];
  }, [payments, paymentResults]);
  const companies = useMemo(() => [...new Set(payments.map((p) => p.consignee).filter(Boolean))].sort(), [payments]);

  const typed = normCode(hawb);
  const suggestions = useMemo(() => {
    if (typed.length < 3 || catalog.some((c) => c.w === typed)) return [];
    const score = (c: Candidate) => (c.w.endsWith(typed) ? 0 : 1) + (c.covered ? 2 : 0);
    return catalog.filter((c) => c.w.includes(typed)).sort((a, b) => score(a) - score(b)).slice(0, 8);
  }, [catalog, typed]);
  const showList = suggestOpen && suggestions.length > 0;

  // ผลเทียบสด ๆ ของใบที่กำลังกรอก (กฎเดียวกับตอนบันทึก)
  const draft = useDeferredValue<VoucherRow>({ hawbInput: hawb, consigneeInput: consignee, costAmountInput: parseAmount(cost), jobInput: job });
  const preview = useMemo(
    () => (draft.hawbInput.trim() ? validate(payments, [...vouchers, draft], settings).vouchers.at(-1)! : null),
    [draft, payments, vouchers, settings],
  );

  function fill(item: PendingItem, focus: "submit" | "cost") {
    const v = voucherFromPending(item);
    setHawb(v.hawbInput); setConsignee(v.consigneeInput);
    setCost(v.costAmountInput === null ? "" : String(v.costAmountInput)); setJob(v.jobInput);
    setSuggestOpen(false); setActive(-1);
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      if (focus === "cost") costRef.current?.select();
      else submitRef.current?.focus();
    });
  }

  function confirmAsFile(item: PendingItem) {
    const row = voucherFromPending(item);
    addVoucher(row);
    toast.success(`บันทึก ${item.hawb} ตรงตามไฟล์`, {
      description: `${item.consignee || "–"} • ${formatMoney(item.amount)} บาท`,
      action: { label: "เลิกทำ", onClick: () => { const i = usePettyCashStore.getState().vouchers.indexOf(row); if (i >= 0) removeVoucher(i); } },
    });
  }

  /** คลิกเดียว: ทุก HAWB ในใบ (บริษัทเดียวกัน) ตรงตามไฟล์ */
  function confirmGroup(group: PendingGroup) {
    const rows = group.items.map((item) => voucherFromPending(item));
    addVouchers(rows);
    toast.success(`บันทึก ${group.label || "กลุ่มนี้"} ทั้งชุด ${rows.length} ใบ`, {
      description: `ยอดรวม ${formatMoney(group.total)} บาท`,
      action: { label: "เลิกทำ", onClick: () => {
        const list = usePettyCashStore.getState().vouchers;
        rows.map((r) => list.indexOf(r)).filter((i) => i >= 0).sort((a, b) => b - a).forEach((i) => removeVoucher(i));
      } },
    });
  }

  function pick(c: Candidate) {
    setHawb(c.w); setSuggestOpen(false); setActive(-1);
    consigneeRef.current?.focus();
  }

  function onHawbKey(e: KeyboardEvent<HTMLInputElement>) {
    if (!suggestions.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setSuggestOpen(true); setActive((a) => (a + 1) % suggestions.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSuggestOpen(true); setActive((a) => (a <= 0 ? suggestions.length - 1 : a - 1)); }
    else if (e.key === "Enter" && showList && active >= 0) { e.preventDefault(); pick(suggestions[active]); }
    else if (e.key === "Escape") { setSuggestOpen(false); setActive(-1); }
  }

  function onFormKey(e: KeyboardEvent<HTMLFormElement>) {
    const n = Number(e.key);
    if (e.altKey && n >= 1 && n <= QUICK_AMOUNTS.length) {
      e.preventDefault();
      setCost(String(QUICK_AMOUNTS[n - 1]));
      costRef.current?.focus();
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!hawb.trim()) { hawbRef.current?.focus(); return; }
    const amount = parseAmount(cost);
    if (cost.trim() && amount === null) {
      toast.error("ยอดเงินไม่ถูกต้อง", { description: "ใส่เป็นตัวเลข เช่น 200 หรือ 200+121" });
      costRef.current?.focus();
      return;
    }
    addVoucher({ hawbInput: hawb.trim(), consigneeInput: consignee.trim(), costAmountInput: amount, jobInput: job.trim() });
    setHawb(""); setConsignee(""); setCost(""); setJob(""); setActive(-1);
    hawbRef.current?.focus();
  }

  const entries = useMemo<Entry[]>(() => vouchers.map((row, index) => ({ index, row, result: voucherResults[index] })).reverse(), [vouchers, voucherResults]);
  const problemCount = entries.filter((e) => !e.result.summary.startsWith("✓")).length;
  const visible = useMemo(() => {
    const q = normCode(query);
    return entries.filter((e) => (!onlyIssues || !e.result.summary.startsWith("✓")) &&
      (!q || e.result.expandedHawb.includes(q) || normCode(e.row.consigneeInput).includes(q)));
  }, [entries, onlyIssues, query]);
  const voucherTotal = vouchers.reduce((s, v) => s + (v.costAmountInput ?? 0), 0);

  const columns = useMemo(() => [
    helper.accessor((e) => e.index + 1, { id: "no", header: "#", cell: (c) => <span className="text-muted-foreground tabular-nums">{c.getValue()}</span> }),
    helper.accessor((e) => e.result.expandedHawb, { id: "hawb", header: "HAWB", cell: (c) => <span className="font-medium whitespace-nowrap tabular-nums">{c.getValue()}</span> }),
    helper.accessor((e) => e.row.consigneeInput, { id: "cons", header: "Consignee ในใบ", cell: (c) => <span className="block max-w-[200px] truncate" title={c.getValue()}>{c.getValue() || <Dash />}</span> }),
    helper.accessor((e) => e.result.excelConsignee, { id: "excelCons", header: "Consignee ใน Excel", cell: (c) => <span className="block max-w-[200px] truncate text-muted-foreground" title={c.getValue()}>{c.getValue() || <Dash />}</span> }),
    helper.accessor((e) => e.row.costAmountInput, { id: "cost", header: "ยอดในใบ", sortFn: "basic", sortUndefined: "last", cell: (c) => <span className="font-medium tabular-nums">{amountOrDash(c.getValue())}</span> }),
    helper.accessor((e) => e.result.excelAmount, { id: "excel", header: "ยอดใน Excel", sortFn: "basic", sortUndefined: "last", cell: (c) => <span className="text-muted-foreground tabular-nums">{amountOrDash(c.getValue())}</span> }),
    helper.accessor((e) => e.row.jobInput, { id: "job", header: "Job # (ใบ)", cell: (c) => <span className="whitespace-nowrap text-muted-foreground tabular-nums">{c.getValue() || <Dash />}</span> }),
    helper.accessor((e) => e.result.summary, { id: "result", header: "ผลเทียบ", cell: (c) => (
      <div className="flex justify-center"><Tags tags={voucherTags(c.row.original.result)} ok="ตรง" /></div>) }),
    helper.display({ id: "del", header: "", cell: (c) => {
      const { index, row, result } = c.row.original;
      return <Button size="icon-sm" variant="ghost" aria-label={`ลบใบ HAWB ${result.expandedHawb}`} onClick={() => {
        removeVoucher(index);
        toast(`ลบใบ HAWB ${result.expandedHawb} แล้ว`, { action: { label: "เลิกทำ", onClick: () => insertVoucher(index, row) } });
      }}><Trash2 /></Button>;
    } }),
  ], [removeVoucher, insertVoucher]);

  const consigneeBad = preview?.consigneeResult.startsWith("✗");
  const costBad = preview?.costResult.startsWith("✗");
  const jobBad = preview?.jobResult.startsWith("✗");

  const visibleGroups = queueGroups.slice(0, shown);
  const remainingGroups = queueGroups.length - visibleGroups.length;

  return (
    <>
      <PageHeader title="Voucher Check" description="หยิบใบ Expenses Voucher ตามลำดับไฟล์ Consol • 1 กลุ่ม = ใบ 1 แผ่น • ตรงทั้งแผ่นกด ✓ ตรงทั้งชุด" />
      {!payments.length && (
        <div className="mb-4 rounded-lg border border-l-4 border-border border-l-amber-500 bg-card px-4 py-3 text-sm">
          ยังไม่มีไฟล์ Consol — กรอกใบได้ แต่จะเทียบไม่ได้จนกว่าจะ<Link href="/payment-list" className="mx-1 text-brand underline-offset-4 hover:underline">นำเข้า Payment List</Link>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* ซ้าย: รายการรอตรวจ */}
        <Card className="gap-4 lg:col-span-7">
          <CardHeader className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2 text-sm"><ListChecks className="size-4 text-brand" />รายการรอตรวจ — จัดกลุ่มตามบริษัท (เรียงตามไฟล์ Consol)</CardTitle>
              <CardDescription className="mt-1 text-xs tabular-nums">
                เหลือ {pending.length.toLocaleString()} HAWB ใน {groups.length.toLocaleString()} บริษัท • บางใบไม่ตรงกด ✎ ที่ใบนั้น
              </CardDescription>
            </div>
            <div className="relative w-52">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint" />
              <Input value={queueQuery} onChange={(e) => { setQueueQuery(e.target.value); setShown(PAGE); }} placeholder="ค้นหา HAWB / บริษัท" className="h-8 pl-8" aria-label="ค้นหาในรายการรอตรวจ" />
            </div>
          </CardHeader>
          <CardContent>
            {!payments.length ? <p className="py-6 text-center text-sm text-muted-foreground">นำเข้าไฟล์ Consol ก่อน แล้วรายการจะขึ้นที่นี่</p>
              : !groups.length ? <p className="py-6 text-center text-sm text-emerald-700 dark:text-emerald-400">✓ ทุกรายการค่าใช้จ่ายมีใบ Voucher แล้ว</p>
              : !queueGroups.length ? <p className="py-6 text-center text-sm text-muted-foreground">ไม่พบ &quot;{queueQuery}&quot; ในรายการรอตรวจ</p>
              : (
                <>
                  <ul className="max-h-[calc(100vh-300px)] min-h-60 space-y-2.5 overflow-auto pr-1">
                    {visibleGroups.map((g) => (
                      <li key={g.key} className="overflow-hidden rounded-lg border border-border">
                        <div className="flex items-center gap-2 border-b border-border bg-muted/60 px-3 py-2">
                          <Building2 className="size-4 shrink-0 text-muted-foreground" />
                          <span className="min-w-0 truncate font-semibold" title={g.label}>{g.label || "(ไม่ระบุบริษัท)"}</span>
                          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{g.items.length} ใบ • {formatMoney(g.total)} บาท</span>
                          <Button size="xs" variant="outline" className={cn("ml-auto shrink-0", OK_BUTTON)} onClick={() => confirmGroup(g)}
                            aria-label={`${g.label} ตรงทั้งชุด ${g.items.length} ใบ บันทึกเลย`}>
                            <CheckCheck />ตรงทั้งชุด ({g.items.length} ใบ)
                          </Button>
                        </div>
                        <ul className="divide-y divide-border/70">
                          {g.items.map((p) => (
                            <li key={p.hawb} className="flex items-center justify-between gap-3 px-3 py-1.5 hover:bg-muted/40">
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="w-7 shrink-0 text-xs text-slate-500 tabular-nums dark:text-zinc-400">#{p.order}</span>
                                <HawbCode hawb={p.hawb} />
                                <JobTag jobs={p.jobs} />
                                {p.lines > 1 && <Pill tone="bad" className="h-5" title={duplicateTitle(p.hawb, p.rows)}>⚠ HAWB ซ้ำ {p.lines} แถว</Pill>}
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                <span className="min-w-[76px] text-right font-semibold tabular-nums">{formatMoney(p.amount)}</span>
                                <Button size="xs" variant="outline" className={OK_BUTTON} onClick={() => confirmAsFile(p)} aria-label={`HAWB ${p.hawb} ตรงตามไฟล์ บันทึกเลย`}><Check />ตรง</Button>
                                <Button size="xs" variant="outline" onClick={() => fill(p, "cost")} aria-label={`HAWB ${p.hawb} ไม่ตรง แก้ในฟอร์ม`}><Pencil />ไม่ตรง</Button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                    <span>แสดง {visibleGroups.length.toLocaleString()} จาก {queueGroups.length.toLocaleString()} บริษัท</span>
                    {remainingGroups > 0 && (
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setShown((n) => n + PAGE)}>
                          แสดงเพิ่มอีก {Math.min(PAGE, remainingGroups).toLocaleString()} บริษัท
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setShown(queueGroups.length)}>แสดงทั้งหมด ({queueGroups.length.toLocaleString()} บริษัท)</Button>
                      </div>
                    )}
                  </div>
                </>
              )}
          </CardContent>
        </Card>

        {/* ขวา: ฟอร์ม ตามติดตอนเลื่อน */}
        <div className="lg:sticky lg:top-[116px] lg:col-span-5">
          <Card ref={formRef} className="gap-4">
            <CardHeader>
              <CardTitle className="text-sm">กรอก / แก้ไขใบ Voucher</CardTitle>
              <CardDescription className="text-xs">
                <kbd className="rounded border border-border bg-muted px-1">Tab</kbd> ข้ามช่อง • <kbd className="rounded border border-border bg-muted px-1">Enter</kbd> บันทึกแล้วกลับช่อง HAWB • <kbd className="rounded border border-border bg-muted px-1">Alt</kbd>+1–5 ยอดด่วน
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={submit} onKeyDown={onFormKey} className="space-y-3" autoComplete="off">
                <Select value={null} onValueChange={(v) => { const item = pending.find((p) => p.hawb === v); if (item) fill(item, "submit"); }} disabled={!pending.length}>
                  <SelectTrigger className="h-9 w-full" aria-label="เลือกจากไฟล์ Consol">
                    <SelectValue placeholder={pending.length ? `เลือกจากไฟล์ Consol (${pending.length.toLocaleString()} รายการ) — กรอก HAWB, ชื่อ, ยอดให้` : payments.length ? "ทุกรายการมีใบ Voucher แล้ว" : "ยังไม่มีไฟล์ Consol"} />
                  </SelectTrigger>
                  <SelectContent className="max-h-80">
                    {pending.map((p) => (
                      <SelectItem key={p.hawb} value={p.hawb}>
                        <span className="w-9 text-muted-foreground tabular-nums">#{p.order}</span>
                        <span className="font-medium tabular-nums">{p.hawb}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">{p.jobs[0] ?? "ไม่มี Job #"}</span>
                        <span className="max-w-32 truncate text-muted-foreground">{p.consignee || "–"}</span>
                        <span className="ml-auto pl-3 tabular-nums">{formatMoney(p.amount)}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <div className="relative grid gap-1.5">
                  <Label htmlFor="v-hawb">HAWB <span className="font-normal text-faint">(พิมพ์เองได้ หรือ 6 หลักท้าย)</span></Label>
                  <Input id="v-hawb" ref={hawbRef} autoFocus value={hawb} placeholder="เช่น 075877 หรือ BKKA26075877"
                    className="h-10 text-base font-medium tabular-nums"
                    role="combobox" aria-expanded={showList} aria-controls={listId} aria-autocomplete="list"
                    aria-invalid={preview?.hawbResult.startsWith("✗") || undefined}
                    aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
                    onChange={(e) => { setHawb(e.target.value); setSuggestOpen(true); setActive(-1); }}
                    onKeyDown={onHawbKey} onBlur={() => setTimeout(() => setSuggestOpen(false), 120)} />
                  {showList && (
                    <ul id={listId} role="listbox" className="absolute top-full z-20 mt-1 w-full overflow-hidden rounded-lg border border-border bg-popover shadow-lg">
                      {suggestions.map((c, i) => (
                        <li key={c.w} id={`${listId}-${i}`} role="option" aria-selected={i === active}
                          onMouseDown={(e) => { e.preventDefault(); pick(c); }} onMouseEnter={() => setActive(i)}
                          className={cn("flex cursor-pointer items-center gap-3 px-3 py-2 text-sm", i === active && "bg-muted")}>
                          <span className="font-medium tabular-nums">{c.w}</span>
                          <span className="flex-1 truncate text-muted-foreground">{c.consignee}</span>
                          <span className="tabular-nums">{formatMoney(c.amount)}</span>
                          {c.covered && <Pill tone="neutral">มีใบแล้ว</Pill>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* กล่องเดียว: เทียบกับไฟล์ Excel แบบสด */}
                <div className="rounded-lg border border-border bg-muted/40 px-3 py-1.5" aria-live="polite">
                  <div className="flex items-center justify-between gap-2 border-b border-border/70 py-1.5">
                    <span className="text-xs font-medium text-muted-foreground">เทียบกับไฟล์ Excel</span>
                    {preview ? (preview.summary.startsWith("✓") ? <Pill tone="ok">✓ ตรงทั้งหมด</Pill> : <Tags tags={voucherTags(preview)} compact />)
                      : <span className="text-xs text-faint">พิมพ์หรือเลือก HAWB</span>}
                  </div>
                  <CompareRow label="HAWB" value={preview?.expandedHawb || "—"} result={preview?.hawbResult ?? ""} />
                  <CompareRow label="Consignee" value={preview?.excelConsignee || "—"} result={preview?.consigneeResult ?? ""} />
                  <CompareRow label="ยอดรวม" value={preview && preview.excelAmount !== null ? `${formatMoney(preview.excelAmount)} บาท` : "—"} result={preview?.costResult ?? ""} />
                  <CompareRow label="Job #" value={preview?.excelJob || "—"} result={preview?.jobResult ?? ""} />
                  {preview?.suggestion && <p className="border-t border-border/70 py-1.5 text-xs text-blue-700 dark:text-blue-400">💡 {preview.suggestion}</p>}
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="v-cons">Consignee</Label>
                  <Input id="v-cons" ref={consigneeRef} value={consignee} onChange={(e) => setConsignee(e.target.value)} list="v-companies" className="h-10" aria-invalid={consigneeBad || undefined} />
                  <datalist id="v-companies">{companies.map((c) => <option key={c} value={c} />)}</datalist>
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="v-cost">Cost Amount <span className="font-normal text-faint">(ค่าบวก)</span></Label>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input id="v-cost" ref={costRef} value={cost} onChange={(e) => setCost(e.target.value)} inputMode="decimal" placeholder="200 หรือ 200+121"
                      className="h-10 w-36 text-right font-medium tabular-nums" aria-invalid={costBad || undefined} />
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="ยอดมาตรฐาน">
                      {QUICK_AMOUNTS.map((a, i) => (
                        <button key={a} type="button" tabIndex={-1} title={`Alt+${i + 1}`} aria-pressed={parseAmount(cost) === a}
                          onClick={() => { setCost(String(a)); costRef.current?.focus(); }}
                          className={cn("h-7 rounded-full border px-2.5 text-xs font-medium tabular-nums transition-colors",
                            parseAmount(cost) === a ? "border-brand bg-brand text-white" : "border-border bg-muted text-muted-foreground hover:border-brand/50 hover:text-foreground")}>
                          {a}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="v-job">Job # (จากใบ) <span className="font-normal text-faint">— ไม่บังคับ</span></Label>
                    {!job.trim() && preview?.excelJob && (
                      <button type="button" tabIndex={-1} onClick={() => setJob(preview.excelJob)}
                        className="text-xs text-brand underline-offset-4 hover:underline">เติม {preview.excelJob} จากไฟล์</button>
                    )}
                  </div>
                  <Input id="v-job" value={job} onChange={(e) => setJob(e.target.value)} placeholder="ใบไม่มี Job Number ให้เว้นว่าง"
                    className="h-10 tabular-nums" aria-invalid={jobBad || undefined} aria-describedby="v-job-hint" />
                  <p id="v-job-hint" className="text-xs text-faint tabular-nums">
                    {job.trim() && preview?.expandedJob && preview.expandedJob !== job.trim().toUpperCase()
                      ? <>ใช้เทียบเป็น <span className="font-medium text-foreground">{preview.expandedJob}</span></>
                      : "พิมพ์ 6 หลัก → SBKKA + 6 หลัก • พิมพ์เต็ม (SBKKA… / B0… / SBKK…) ใช้ตามที่พิมพ์"}
                  </p>
                </div>

                <Button ref={submitRef} type="submit" className="h-10 w-full"><CornerDownLeft />บันทึกใบ (Enter)</Button>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* ล่าง: ใบที่บันทึกแล้ว */}
        <section className="space-y-3 lg:col-span-12" aria-label="ใบที่บันทึกแล้ว">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold">ใบที่บันทึกแล้ว <span className="font-normal text-muted-foreground tabular-nums">{vouchers.length.toLocaleString()}</span></h2>
            <span className="text-xs text-muted-foreground tabular-nums">ยอดรวม {formatMoney(voucherTotal)} บาท</span>
            <div className="ml-auto flex items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหา HAWB / Consignee" className="h-8 w-52 pl-8" aria-label="ค้นหาใบ" />
              </div>
              <div role="radiogroup" aria-label="กรองผลเทียบ" className="inline-flex rounded-lg border border-border bg-muted p-0.5">
                {([[false, "ทั้งหมด", vouchers.length], [true, "ไม่ตรง", problemCount]] as const).map(([key, label, n]) => (
                  <button key={label} type="button" role="radio" aria-checked={onlyIssues === key} onClick={() => setOnlyIssues(key)}
                    className={cn("flex h-7 items-center gap-1 rounded-md px-2.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60",
                      onlyIssues === key ? "bg-card font-medium shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                    {label}<span className="text-muted-foreground tabular-nums">{n}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
          {vouchers.length ? (
            <DataTable columns={columns} data={visible} align={ALIGN} maxHeight="max-h-[480px]"
              rowClassName={(e) => (e.result.summary.startsWith("✓") ? undefined : "bg-rose-500/[0.04]")}
              empty="ไม่พบใบที่ตรงกับเงื่อนไข" />
          ) : (
            <EmptyState icon={<ListChecks />} title="ยังไม่ได้บันทึกใบ Voucher">คลิก ✓ ตรง ที่รายการรอตรวจด้านซ้าย หรือกรอกข้อมูลที่ฟอร์มด้านขวาแล้วกด Enter</EmptyState>
          )}
          {visible.some((e) => e.result.suggestion) && (
            <div className="space-y-1 rounded-lg border border-border bg-card p-3 text-xs">
              <p className="font-medium">💡 คำแนะนำ HAWB ที่น่าจะใช่</p>
              {visible.filter((e) => e.result.suggestion).slice(0, 5).map((e) => (
                <p key={e.index} className="text-muted-foreground"><span className="font-medium text-foreground tabular-nums">{e.result.expandedHawb}</span> → {e.result.suggestion}</p>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
