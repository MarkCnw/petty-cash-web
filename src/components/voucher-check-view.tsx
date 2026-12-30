"use client";

import { createColumnHelper } from "@tanstack/react-table";
import { Building as Building2, Checkmark as Check, ListChecked as CheckCheck, TextNewLine as CornerDownLeft, Idea as Lightbulb, ListChecked as ListChecks, Subtract as Minus, Edit as Pencil, Add as Plus, Search, TrashCan as Trash2, WarningAlt as TriangleAlert, Close as X } from "@carbon/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Dash, EmptyState, formatMoney, PageHeader, Pill, Tags, TONES, toneOf, voucherTags, type Tone } from "@/components/common";
import { DataTable, type Align, type Features } from "@/components/data-table";
import { PaperConfirmDialog, type PaperAsk } from "@/components/paper-confirm-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { descriptionLabel, expectedByDescription, isSlipCheck, manySlips, SLIP_KINDS, SLIP_ORDER, slipCost, slipCount, slipLabel, slipsFor, slipText, slipTotal, type Slips } from "@/lib/charges";
import { parseAmount } from "@/lib/error-log";
import { settledByPaper } from "@/lib/extra-checks";
import { normCode, sameAmount } from "@/lib/normalize";
import type { PaperAlert, VoucherResult, VoucherRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { validate } from "@/lib/validator";
import { duplicateTitle, otherRowsText } from "@/lib/hawb-duplicates";
import { sheetRow } from "@/lib/sheet-row";
import { alertSummary, findElsewhere, maskDigits, maskHawb, matchPaperHawb, PAPER_DIGITS, similarCount } from "@/lib/paper-hawb";
import { pointText } from "@/lib/point-text";
import { groupPending, pendingVouchers, pointsToCheck, voucherFromPending, type PendingGroup, type PendingItem } from "@/lib/voucher-queue";
import { usePettyCashStore } from "@/store/usePettyCashStore";

/** ใบเสร็จที่เลือกในฟอร์ม: ชุดที่กดไว้ถ้ายังตรงกับช่องยอด ไม่งั้นแยกจากยอดที่พิมพ์ (แยกไม่ลงตัว = หมวดละใบ) */
function currentSlips(description: string, amount: number | null, picked: Slips | null): Slips {
  if (picked && amount !== null && slipLabel(picked) === description && sameAmount(slipTotal(picked), amount)) return picked;
  const fit = amount === null ? null : slipsFor(description, amount);
  if (fit) return fit;
  const labels = description.split("+");
  const one = (label: string) => (labels.includes(label) ? 1 : 0);
  return [one("Customs"), one("DG"), 0, one("OT")];
}
const PAGE = 12; // จำนวนกลุ่มบริษัทที่แสดงต่อครั้ง

/** คอลัมน์เดียวกันทั้งหัวตารางและทุกแถว ให้ตาไล่ตามแนวตั้งได้ */
const QUEUE_GRID = "grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-x-3 gap-y-2 sm:grid-cols-[2.25rem_minmax(0,1fr)_7.5rem_10rem]";

/** ข้อมูลทั้งหมดในฟอร์ม (ไว้เอากลับมาเมื่อถูกแทนที่ก่อนบันทึก) */
interface FormState { editingRow: VoucherRow | null; hawb: string; consignee: string; cost: string; desc: string; job: string }
const BLANK_FORM: FormState = { editingRow: null, hawb: "", consignee: "", cost: "", desc: "", job: "" };
const sameForm = (a: FormState, b: FormState) => a.hawb === b.hawb && a.consignee === b.consignee && a.cost === b.cost && a.desc === b.desc && a.job === b.job;
/** ฟอร์มที่กรอกค้างไว้ตอนเปลี่ยนไปหน้าอื่น กลับมาแล้วยังอยู่ */
let keptForm: { form: FormState; start: FormState } | null = null;

interface Candidate { w: string; consignee: string; amount: number; covered: boolean }
interface Entry { index: number; row: VoucherRow; result: VoucherResult }

const helper = createColumnHelper<Features, Entry>();
const ALIGN: Record<string, Align> = { no: "right", cost: "right", excel: "right", result: "center", del: "right" };
const amountOrDash = (n: number | null) => (n === null ? <Dash /> : formatMoney(n));

const OK_BUTTON =
  "border-emerald-300 bg-emerald-50 text-emerald-700 hover:border-emerald-400 hover:bg-emerald-100 hover:text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-400 dark:hover:border-emerald-500/60 dark:hover:bg-emerald-500/20 dark:hover:text-emerald-300";
const OK_SOLID = "bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500";

/** ดึงเลข HAWB จากคำแนะนำของระบบ ("อาจหมายถึง X" / "บริษัทนี้มี HAWB ที่ยังไม่มีใบ: X") */
const suggestedHawb = (suggestion: string) =>
  /^(?:อาจหมายถึง|บริษัทนี้มี HAWB ที่ยังไม่มีใบ:) (\S+)/.exec(suggestion)?.[1] ?? null;

function ProgressBar({ pct, className }: { pct: number; className?: string }) {
  return (
    <div className={cn("h-2 overflow-hidden rounded-full bg-muted", className)} role="progressbar" aria-label="ความคืบหน้าการตรวจ" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-emerald-500 transition-[width]" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** ความคืบหน้าการตรวจใบ */
function Guide({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  const left = total - done;
  const status = !total ? "ยังไม่มีไฟล์ Consol" : left > 0 ? `เหลือ ${left.toLocaleString()} HAWB • ${pct}%` : "ตรวจครบทุกใบแล้ว";
  return (
    <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border bg-card px-4 py-2.5">
      <span className="text-sm tabular-nums">ตรวจแล้ว <b>{done.toLocaleString()}</b> / {total.toLocaleString()} HAWB</span>
      <ProgressBar pct={pct} className="min-w-32 flex-1" />
      <span className="text-xs text-muted-foreground tabular-nums">{status}</span>
    </div>
  );
}

/** แท็ก Job # ของไฟล์ Consol (หลายค่า = แสดงค่าแรก +n) */
function JobTag({ jobs }: { jobs: string[] }) {
  if (!jobs.length) return <span className="text-xs text-faint">ไม่มี Job #</span>;
  return (
    <span title={`Job #: ${jobs.join(", ")}`} className="inline-flex items-center gap-1 rounded border border-border bg-muted px-1.5 text-xs leading-5 whitespace-nowrap text-muted-foreground tabular-nums">
      <span className="text-[10px] font-medium tracking-wide text-faint">JOB</span>
      {jobs[0]}{jobs.length > 1 && ` +${jobs.length - 1}`}
    </span>
  );
}

/**
 * ช่องพิมพ์เลข HAWB ตามใบกระดาษ (หนึ่งช่องต่อหนึ่งแผ่น) — พิมพ์แล้วระบบจึงเปิดเลขและให้กด "ตรง"
 * พิมพ์ครบแล้วไม่พบ = เลขบนใบกับในไฟล์ไม่ตรงกัน ให้เปิดฟอร์มบันทึกว่าไม่ตรง
 * ทางลัด (ไม่บังคับ): พิมพ์ยอดบนใบต่อในช่องเดียวกันแล้วกด Enter ถ้าตรงบันทึกเลย
 */
function PaperHawbInput({ label, items, elsewhere, onFound, onMissing, onAmountOk, onAmountWrong, onWarn }: {
  label: string; items: PendingItem[]; elsewhere: (typed: string) => string; onFound: (hawb: string) => void; onMissing: (typed: string) => void;
  onAmountOk: (item: PendingItem) => void; onAmountWrong: (item: PendingItem, paper: number) => void;
  onWarn: (kind: PaperAlert["kind"], typed: string, onPaper: boolean) => void;
}) {
  const [value, setValue] = useState("");
  /** แถวที่เพิ่งเปิดเลข ใช้รับยอดของแถวนั้น */
  const [lastHawb, setLastHawb] = useState("");
  const [wrongAmount, setWrongAmount] = useState<number | null>(null);
  const hawbs = items.map((i) => i.hawb);
  const last = items.find((i) => i.hawb === lastHawb);
  // มีจุด จุลภาค หรือ + = กำลังพิมพ์ยอด ไม่ใช่เลข HAWB
  const isAmount = (text: string) => /[.,+]/.test(text);
  const match = isAmount(value) ? null : matchPaperHawb(value, hawbs);
  const id = useId();
  const amountKey = (item: PendingItem, amount: number) => `${item.hawb} ${formatMoney(amount)}`;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-border px-3 py-2">
      <Label htmlFor={id} className="text-xs whitespace-nowrap text-muted-foreground">เลข HAWB บนใบ ({PAPER_DIGITS} หลัก)</Label>
      <Input id={id} value={value} inputMode="numeric" autoComplete="off" className="h-8 w-40 font-medium tracking-wide tabular-nums"
        aria-label={`พิมพ์เลข HAWB จากใบของ ${label}`} aria-invalid={match?.status === "none" || wrongAmount !== null || undefined}
        onChange={(e) => {
          const next = e.target.value;
          const result = isAmount(next) ? null : matchPaperHawb(next, hawbs);
          setWrongAmount(null);
          if (result?.status === "found") {
            onFound(result.hawb);
            setLastHawb(result.hawb);
            return setValue("");
          }
          setValue(next);
          const code = normCode(next);
          if (result?.status === "none" && /^(\d{6}|.{12,})$/.test(code)) onWarn("hawb", code, false);
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          const amount = parseAmount(value);
          if (!last || amount === null || amount <= 0 || /^\d{6,}$/.test(normCode(value))) return;
          if (Math.abs(amount - last.amount) < 0.005) {
            setValue("");
            setLastHawb("");
            return onAmountOk(last);
          }
          setWrongAmount(amount);
          onWarn("amount", amountKey(last, amount), false);
        }} />
      {last && wrongAmount === null && match?.status !== "none" && (
        <span className="text-xs text-muted-foreground">ดู Description ของ {last.hawb.slice(-PAPER_DIGITS)} แล้วพิมพ์ยอดบนใบ กด Enter = บันทึกเลย (ไม่บังคับ)</span>
      )}
      {last && wrongAmount !== null && (
        <>
          <span role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">ยอด {formatMoney(wrongAmount)} ไม่ตรงกับไฟล์ {formatMoney(last.amount)} — ดูใบอีกครั้ง</span>
          <Button type="button" size="xs" variant="outline" onClick={() => {
            onWarn("amount", amountKey(last, wrongAmount), true);
            onAmountWrong(last, wrongAmount); setLastHawb("");
            setValue("");
            setWrongAmount(null);
          }}><Pencil />ใบเขียนยอดนี้จริง</Button>
        </>
      )}
      {match?.status === "many" && <span className="text-xs text-amber-700 dark:text-amber-400">เลขท้ายนี้มีหลายรายการ พิมพ์เลขเต็ม</span>}
      {match?.status === "none" && (
        <>
          <span role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">ไม่มีเลขนี้ในแผ่นนี้ — ดูใบอีกครั้ง</span>
          {elsewhere(value) && <span className="text-xs font-medium text-amber-700 dark:text-amber-400">{elsewhere(value)}</span>}
          <Button type="button" size="xs" variant="outline" onClick={() => { onWarn("hawb", normCode(value), true); onMissing(value); setValue(""); }}><Pencil />ใบเขียนเลขนี้จริง</Button>
        </>
      )}
    </div>
  );
}

/** HAWB ขึ้นในไฟล์หลายแถว — บอกเลขแถวจริงในไฟล์ Excel */
function DuplicatePill({ hawb, rowNumbers }: { hawb: string; rowNumbers: number[] }) {
  return <Pill tone="bad" className="h-5" title={duplicateTitle(hawb, rowNumbers)}>ซ้ำในไฟล์ {otherRowsText(rowNumbers)}</Pill>;
}

/** เน้นเลข 6 หลักท้าย ให้เทียบกับใบกระดาษที่เขียนแค่ 6 หลัก (ยังไม่พิมพ์จากใบ = ปิดไว้) */
function HawbCode({ hawb, hidden }: { hawb: string; hidden: boolean }) {
  const shown = hidden ? maskHawb(hawb) : hawb;
  return (
    <span className="whitespace-nowrap tabular-nums">
      <span className="text-xs text-slate-500 dark:text-zinc-400">{shown.slice(0, -6)}</span>
      <span className="text-[15px] font-semibold tracking-wide text-slate-900 dark:text-zinc-50">{shown.slice(-6)}</span>
    </span>
  );
}

/** Description ในไฟล์ ไว้เทียบกับใบ — ว่างหรือไม่ใช่ 3 หมวดขึ้นสีเตือน */
function DescriptionText({ text }: { text: string }) {
  const known = descriptionLabel(text) !== null;
  return (
    <span title={known ? `Description ในไฟล์: ${text}` : text ? `${text} ไม่ใช่ Customs / OT / DG — เทียบกับใบ` : "ไฟล์ไม่ได้ระบุ Description — ดูจากใบ"}
      className={cn("block truncate text-[13px] leading-5 font-medium", known ? "text-slate-700 dark:text-zinc-200" : "text-amber-700 dark:text-amber-400")}>
      {!known && "⚠ "}{text || "ไม่ระบุ"}
    </span>
  );
}

/** แถวเทียบ: ที่กรอก (ใบ) กับ ในไฟล์ Excel */
function CompareRow({ label, typed, excel, result, keepTail = false }: { label: string; typed: ReactNode; excel: ReactNode; result: string; keepTail?: boolean }) {
  const tone: Tone | null = result && result !== "–" ? toneOf(result) : null;
  const Icon = tone === "ok" ? Check : tone ? TriangleAlert : null;
  // keepTail: ช่องแคบให้ตัดหัวแทน (…100003) เพราะเลขท้ายคือเลขที่ใช้เทียบ
  const cut = keepTail ? "[direction:rtl] text-left" : "";
  return (
    <tr className="border-t border-border/60" title={result || undefined}>
      <th scope="row" className="px-3 py-1.5 text-left text-xs font-normal text-muted-foreground">{label}</th>
      <td className={cn("truncate py-1.5 pr-2 font-medium tabular-nums", cut)} title={typeof typed === "string" ? typed : undefined}>{typed}</td>
      <td className={cn("truncate py-1.5 pr-2 text-muted-foreground tabular-nums", cut)} title={typeof excel === "string" ? excel : undefined}>{excel}</td>
      <td className="py-1.5 pr-3 text-right">
        {tone && Icon ? (
          <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 text-xs leading-5 whitespace-nowrap", TONES[tone])}>
            <Icon className="size-3" />{tone === "ok" ? "ตรง" : tone === "warn" ? "ดูอีกที" : "ไม่ตรง"}
          </span>
        ) : <Dash />}
      </td>
    </tr>
  );
}

export function VoucherCheckView() {
  const payments = usePettyCashStore((s) => s.payments);
  const paymentResults = usePettyCashStore((s) => s.results.payments);
  const vouchers = usePettyCashStore((s) => s.vouchers);
  const voucherResults = usePettyCashStore((s) => s.results.vouchers);
  const settings = usePettyCashStore((s) => s.settings);
  const addVoucher = usePettyCashStore((s) => s.addVoucher);
  const paperAlerts = usePettyCashStore((s) => s.paperAlerts);
  const notePaperAlert = usePettyCashStore((s) => s.notePaperAlert);
  const addVouchers = usePettyCashStore((s) => s.addVouchers);
  const removeVoucher = usePettyCashStore((s) => s.removeVoucher);
  const insertVoucher = usePettyCashStore((s) => s.insertVoucher);
  const updateVoucher = usePettyCashStore((s) => s.updateVoucher);
  const router = useRouter();

  /** ใบที่บันทึกแล้วซึ่งกำลังแก้ในฟอร์ม (เก็บตัวแถวไว้ ลำดับเลื่อนได้ก็ยังหาเจอ) */
  const [editingRow, setEditingRow] = useState<VoucherRow | null>(() => keptForm?.form.editingRow ?? null);
  // โหลดใหม่เพราะอีกแท็บบันทึก จะได้ object ชุดใหม่: ถ้าหาตัวเดิมไม่เจอให้เทียบด้วยค่า
  const exactIndex = editingRow ? vouchers.indexOf(editingRow) : -1;
  const editingIndex = !editingRow || exactIndex >= 0 ? exactIndex : vouchers.findIndex((v) => JSON.stringify(v) === JSON.stringify(editingRow));
  const [hawb, setHawb] = useState(() => keptForm?.form.hawb ?? "");
  const [consignee, setConsignee] = useState(() => keptForm?.form.consignee ?? "");
  const [cost, setCost] = useState(() => keptForm?.form.cost ?? "");
  /** หมวดตามใบ เช่น Customs+DG ("" = ยังไม่เลือก) */
  const [desc, setDesc] = useState(() => keptForm?.form.desc ?? "");
  const [descMissing, setDescMissing] = useState(false);
  /** ใบเสร็จที่กดเลือกล่าสุด (จำไว้เพราะยอดเดียวกันแบ่งใบได้หลายแบบ เช่น Customs 2 + OT 2 กับ Customs 3 + OT 1) */
  const [picked, setPicked] = useState<Slips | null>(null);
  const [job, setJob] = useState(() => keptForm?.form.job ?? "");
  /** ค่าตอนที่ฟอร์มถูกเติม: ต่างจากนี้ = มีการแก้ที่ยังไม่บันทึก */
  const [start, setStart] = useState<FormState>(() => keptForm?.start ?? BLANK_FORM);
  const [ask, setAsk] = useState<PaperAsk | null>(null);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [shown, setShown] = useState(PAGE);
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [query, setQuery] = useState("");
  const [queueQuery, setQueueQuery] = useState("");
  /** HAWB ที่พิมพ์เลขจากใบมาตรงแล้ว จึงเปิดเลขและกด "ตรง" ได้ */
  const [typedFromPaper, setTypedFromPaper] = useState<ReadonlySet<string>>(() => new Set());
  const seen = (hawb: string) => typedFromPaper.has(hawb);
  const touchCheck = usePettyCashStore((s) => s.touchCheck);
  const markSeen = (hawb: string) => { touchCheck(); setTypedFromPaper((old) => new Set(old).add(hawb)); };
  const hawbRef = useRef<HTMLInputElement>(null);
  const consigneeRef = useRef<HTMLInputElement>(null);
  const costRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const descRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const pending = useMemo(() => pendingVouchers(payments, paymentResults), [payments, paymentResults]);
  const groups = useMemo(() => groupPending(pending), [pending]);
  const similar = useMemo(() => new Map(groups.map((g) => [g.key, similarCount(g.items.map((i) => i.hawb))])), [groups]);
  // HAWB ทั้งหมดที่มีค่าใช้จ่าย (ต้องมีใบ Voucher) ใช้คิดความคืบหน้า
  const totalNeeded = useMemo(() => {
    const set = new Set<string>();
    paymentResults.forEach((r, i) => { if (r?.w && (payments[i]?.costAmount ?? 0) < 0) set.add(r.w); });
    return set.size;
  }, [payments, paymentResults]);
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
    // แนะนำเมื่อพิมพ์ครบ 6 ตัว ไม่ให้เลือกเลขใกล้เคียงแทนการอ่านใบ
    if (typed.length < PAPER_DIGITS || catalog.some((c) => c.w === typed)) return [];
    const score = (c: Candidate) => (c.w.endsWith(typed) ? 0 : 1) + (c.covered ? 2 : 0);
    return catalog.filter((c) => c.w.includes(typed)).sort((a, b) => score(a) - score(b)).slice(0, 8);
  }, [catalog, typed]);
  const showList = suggestOpen && suggestions.length > 0;

  // ผลเทียบสด ๆ ของใบที่กำลังกรอก (กฎเดียวกับตอนบันทึก)
  const draft = useDeferredValue<VoucherRow>({ hawbInput: hawb, consigneeInput: consignee, costAmountInput: parseAmount(cost), jobInput: job, descriptionInput: desc });
  // ตอนแก้ใบเดิม ไม่นับใบเดิมซ้ำ (ไม่งั้นจะขึ้นว่า HAWB ซ้ำกับตัวเอง)
  const preview = useMemo(() => {
    if (!draft.hawbInput.trim()) return null;
    const others = editingIndex >= 0 ? vouchers.filter((_, i) => i !== editingIndex) : vouchers;
    return validate(payments, [...others, draft], settings).vouchers.at(-1)!;
  }, [draft, payments, vouchers, settings, editingIndex]);
  const previewHawb = preview ? suggestedHawb(preview.suggestion) : null;

  // ---------- ข้อมูลในฟอร์มที่ยังไม่บันทึก ----------
  const form: FormState = { editingRow, hawb, consignee, cost, desc, job };
  const unsaved = !sameForm(form, start);
  const formNow = useRef({ form, start, unsaved });
  useEffect(() => { formNow.current = { form, start, unsaved }; });
  // ไปหน้าอื่นในเว็บ: เก็บไว้ให้ • ปิดหรือรีเฟรชแท็บ: เบราว์เซอร์ถามก่อน
  useEffect(() => {
    keptForm = null;
    return () => { if (formNow.current.unsaved) keptForm = { form: formNow.current.form, start: formNow.current.start }; };
  }, []);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const putForm = useCallback((next: FormState, from: FormState = next) => {
    setEditingRow(next.editingRow);
    setHawb(next.hawb); setConsignee(next.consignee); setCost(next.cost); setDesc(next.desc); setJob(next.job);
    setStart(from);
    setDescMissing(false); setSuggestOpen(false); setActive(-1);
  }, []);
  /** เติมฟอร์มด้วยข้อมูลใหม่ — ถ้ามีข้อมูลที่ยังไม่บันทึกค้างอยู่ กดเอากลับมาได้ */
  const replaceForm = useCallback((next: FormState) => {
    const old = formNow.current;
    putForm(next);
    if (!old.unsaved) return;
    toast.warning(`ข้อมูลที่แก้ไว้${old.form.hawb ? `ของ ${old.form.hawb} ` : ""}ยังไม่ได้บันทึก`, {
      duration: 10000,
      action: { label: "เอากลับมา", onClick: () => putForm(old.form, old.start) },
    });
  }, [putForm]);

  /** ✎ ที่ใบที่บันทึกแล้ว: ดึงขึ้นฟอร์ม แก้แล้วบันทึกทับใบเดิม */
  const startEdit = useCallback((row: VoucherRow) => {
    replaceForm({
      editingRow: row, hawb: row.hawbInput, consignee: row.consigneeInput,
      cost: row.costAmountInput === null ? "" : String(row.costAmountInput), desc: row.descriptionInput ?? "", job: row.jobInput,
    });
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      hawbRef.current?.focus();
    });
  }, [replaceForm]);

  /** กดใช้ HAWB ที่ระบบแนะนำ กับใบที่บันทึกแล้ว */
  function applySuggestion(entry: Entry, w: string) {
    const { index, row } = entry;
    updateVoucher(index, { hawbInput: w });
    toast.success(`เปลี่ยน HAWB เป็น ${w} แล้ว`, {
      description: `เดิม: ${row.hawbInput}`,
      action: { label: "เลิกทำ", onClick: () => updateVoucher(index, row) },
    });
  }

  function fill(item: PendingItem, focus: "submit" | "cost", paperAmount?: number) {
    const v = voucherFromPending(item);
    // ยังไม่ได้พิมพ์เลขจากใบ: เว้นช่อง HAWB ให้กรอกเอง ไม่ให้ลอกจากไฟล์
    const hawbValue = seen(item.hawb) ? v.hawbInput : "";
    replaceForm({
      editingRow: null, hawb: hawbValue, consignee: v.consigneeInput,
      cost: paperAmount !== undefined ? String(paperAmount) : v.costAmountInput === null ? "" : String(v.costAmountInput), desc: v.descriptionInput ?? "", job: v.jobInput,
    });
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      if (!hawbValue) hawbRef.current?.focus();
      else if (focus === "cost") costRef.current?.select();
      else submitRef.current?.focus();
    });
  }

  /** เลขบนใบไม่มีในแผ่น: เอาเลขที่พิมพ์ไปใส่ฟอร์ม ให้กรอกยอดและ Description ตามใบต่อ */
  function fillMissing(group: PendingGroup, hawbOnPaper: string) {
    replaceForm({ ...BLANK_FORM, hawb: hawbOnPaper, consignee: group.label });
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      costRef.current?.focus();
    });
  }

  /** นับคำเตือนของงวดนี้ — พิมพ์เลขของใบที่บันทึกไปแล้วซ้ำไม่นับ */
  function warn(company: string, kind: PaperAlert["kind"], typed: string, onPaper: boolean) {
    if (kind === "hawb" && voucherResults.some((v) => v.expandedHawb.endsWith(typed))) return;
    notePaperAlert({ kind, company, typed, onPaper });
  }
  const alerts = alertSummary(paperAlerts ?? []);

  const pointsOf = (item: PendingItem) => pointsToCheck(paymentResults, item.rows);
  const askItem = (item: PendingItem) => ({
    hawb: item.hawb,
    detail: [item.consignee || "ไม่ระบุบริษัท", item.description || "ไม่ระบุ Description", `${formatMoney(item.amount)} บาท`].join(" • "),
    points: pointsOf(item),
    fixFile: pointsOf(item).some((text) => !isSlipCheck(text) && !settledByPaper(text)),
  });
  const withPoints = (item: PendingItem): VoucherRow => {
    const confirmed = pointsOf(item);
    return { ...voucherFromPending(item), ...(confirmed.length ? { confirmed } : {}) };
  };

  /** กด ✓ ตรง: แถวที่ไฟล์มีจุดเตือนต้องดูจุดนั้นกับใบก่อน */
  function confirmItem(item: PendingItem) {
    if (!pointsOf(item).length) return confirmAsFile(item);
    setAsk({
      title: `${item.hawb} มีจุดที่ต้องดูกับใบก่อน`, items: [askItem(item)], confirmLabel: "ดูแล้ว ใบตรงตามนี้",
      onConfirm: () => confirmAsFile(item), onEdit: () => fill(item, "cost"),
    });
  }

  /** กด ตรงทั้งแผ่น: เช่นเดียวกัน หรือบันทึกเฉพาะ HAWB ที่ไม่มีจุดเตือนก่อน */
  function confirmSheet(group: PendingGroup) {
    const risky = group.items.filter((item) => pointsOf(item).length);
    if (!risky.length) return confirmGroup(group.label, group.items);
    const clean = group.items.filter((item) => !risky.includes(item));
    setAsk({
      title: `มี ${risky.length} จาก ${group.items.length} HAWB ที่ต้องดูกับใบก่อน`, items: risky.map(askItem),
      confirmLabel: `ดูครบแล้ว ตรงทั้งแผ่น (${group.items.length} HAWB)`, onConfirm: () => confirmGroup(group.label, group.items),
      clean: { count: clean.length, onConfirm: () => confirmGroup(group.label, clean) },
    });
  }

  function confirmAsFile(item: PendingItem) {
    const row = withPoints(item);
    addVoucher(row);
    toast.success(`บันทึก ${item.hawb} ตรงตามไฟล์`, {
      description: [item.consignee || "–", item.description, `${formatMoney(item.amount)} บาท`].filter(Boolean).join(" • "),
      action: { label: "เลิกทำ", onClick: () => { const i = usePettyCashStore.getState().vouchers.indexOf(row); if (i >= 0) removeVoucher(i); } },
    });
  }

  /** บันทึกหลาย HAWB ของใบแผ่นเดียวกัน (บริษัทเดียวกัน) ว่าตรงตามไฟล์ */
  function confirmGroup(label: string, items: PendingItem[]) {
    const rows = items.map(withPoints);
    addVouchers(rows);
    toast.success(`บันทึก ${label || "กลุ่มนี้"} ${rows.length} HAWB`, {
      description: `ยอดรวม ${formatMoney(items.reduce((t, item) => t + item.amount, 0))} บาท`,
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

  function clearForm() {
    putForm(BLANK_FORM);
    hawbRef.current?.focus();
  }

  function onHawbKey(e: KeyboardEvent<HTMLInputElement>) {
    if (!suggestions.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setSuggestOpen(true); setActive((a) => (a + 1) % suggestions.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSuggestOpen(true); setActive((a) => (a <= 0 ? suggestions.length - 1 : a - 1)); }
    else if (e.key === "Enter" && showList && active >= 0) { e.preventDefault(); pick(suggestions[active]); }
    else if (e.key === "Escape") { setSuggestOpen(false); setActive(-1); }
  }

  /** ใช้ใบเสร็จชุดนี้: เติม Description และยอดแยกตามหมวด เช่น 600+200 */
  function applySlips(next: Slips) {
    setPicked(next);
    setDesc(slipLabel(next));
    setCost(slipCost(next));
    setDescMissing(false);
  }
  /** กดปุ่มหมวด: เลือกใบเดียวก่อน หรือเอาออก (กด OT อีกยอด = เปลี่ยนยอด OT) */
  function toggleChip(i: number) {
    const on = currentSlips(desc, parseAmount(cost), picked);
    applySlips(on.map((n, k) => (k === i ? (n ? 0 : 1) : SLIP_KINDS[k].label === SLIP_KINDS[i].label ? 0 : n)) as unknown as Slips);
  }
  function onFormKey(e: KeyboardEvent<HTMLFormElement>) {
    const n = Number(e.key);
    if (e.altKey && n >= 1 && n <= SLIP_KINDS.length) {
      e.preventDefault();
      toggleChip(n - 1);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!hawb.trim()) { hawbRef.current?.focus(); return; }
    if (!consignee.trim()) {
      toast.error("ยังไม่ได้ใส่ชื่อบริษัทตามใบ");
      consigneeRef.current?.focus();
      return;
    }
    const amount = parseAmount(cost);
    if (cost.trim() && amount === null) {
      toast.error("ยอดเงินไม่ถูกต้อง", { description: "ใส่เป็นตัวเลข เช่น 200 หรือ 200+121" });
      costRef.current?.focus();
      return;
    }
    if (amount === null || amount <= 0) {
      toast.error("ยังไม่ได้ใส่ยอดเงินตามใบ");
      costRef.current?.focus();
      return;
    }
    const row: VoucherRow = { hawbInput: hawb.trim(), consigneeInput: consignee.trim(), costAmountInput: amount, jobInput: job.trim(), descriptionInput: desc };
    const checked = validate(payments, [row], settings).vouchers[0];
    if (checked.hawbResult.startsWith("⚠ เลขท้าย")) {
      toast.error("เลขท้ายนี้มีหลาย HAWB ในไฟล์", { description: checked.hawbResult.slice(2) });
      hawbRef.current?.focus();
      return;
    }
    // ใบรุ่นเก่าที่ไม่เคยมี Description แก้ช่องอื่นได้โดยไม่ต้องเลือก และยังไม่ถูกเทียบข้อนี้
    const legacy = editingIndex >= 0 && !vouchers[editingIndex].descriptionInput;
    if (!desc && legacy) delete row.descriptionInput;
    else if (!desc && !checked.hawbResult.startsWith("✗")) {
      setDescMissing(true);
      toast.error("ยังไม่ได้เลือก Description ตามใบ", { description: "กดเลือก Customs, DG หรือ OT ให้ตรงกับใบกระดาษ" });
      descRef.current?.querySelector("button")?.focus();
      return;
    }
    // ใบที่กำลังแก้หายไป = ข้อมูลถูกเปลี่ยนจากแท็บอื่น ห้ามบันทึกเป็นใบใหม่ (จะซ้ำ)
    if (editingRow && editingIndex < 0) {
      toast.error("ใบที่กำลังแก้ถูกเปลี่ยนจากแท็บอื่น", { description: "กดแก้ใบจากตารางด้านล่างอีกครั้ง" });
      clearForm();
      return;
    }
    // จุดเตือนของแถวในไฟล์ที่ข้อมูลในฟอร์มยังไม่ได้ตอบ: ดูกับใบก่อนบันทึก
    const inFile = paymentResults.flatMap((r, i) => (r.w === checked.expandedHawb ? [i] : []));
    const saved = editingIndex >= 0 && voucherResults[editingIndex].expandedHawb === checked.expandedHawb ? vouchers[editingIndex].confirmed ?? [] : [];
    const points = pointsToCheck(paymentResults, inFile).filter((text) => settledByPaper(text));
    const open = points.filter((text) => !saved.includes(text));
    const twice = editingIndex < 0 && voucherResults.some((v) => v.expandedHawb === checked.expandedHawb && v.expandedJob === checked.expandedJob);
    if (twice) open.push(`⚠ HAWB นี้บันทึกใบไว้แล้ว ถ้าจะแก้ใบเดิมให้กดดินสอในตาราง "ใบที่บันทึกแล้ว"`);
    const confirmed = [...new Set([...saved, ...points])];
    const save = () => saveForm(confirmed.length ? { ...row, confirmed } : row, checked);
    if (!open.length) return save();
    setAsk({
      title: `${checked.expandedHawb} มีจุดที่ต้องดูกับใบก่อน`,
      items: [{ hawb: checked.expandedHawb, detail: [consignee.trim(), desc, `${formatMoney(amount)} บาท`].filter(Boolean).join(" • "), points: open }],
      confirmLabel: twice ? "บันทึกเป็นอีกใบ" : "ดูแล้ว ใบเขียนตามนี้", onConfirm: save,
    });
  }

  function saveForm(row: VoucherRow, checked: VoucherResult) {
    if (editingIndex >= 0) {
      const index = editingIndex;
      const old = vouchers[index];
      // ใบเดิมไม่มีจุดที่ยืนยันแล้ว ต้องล้างค่าเก่าด้วย (updateVoucher รวมกับของเดิม)
      updateVoucher(index, { confirmed: undefined, ...row });
      toast.success(`แก้ใบ HAWB ${row.hawbInput} แล้ว`, { action: { label: "เลิกทำ", onClick: () => updateVoucher(index, { confirmed: undefined, ...old }) } });
    } else {
      addVoucher(row);
      const wrong = checked.descriptionResult.startsWith("✗");
      if (wrong || checked.summary.startsWith("✗")) {
        toast.warning(`บันทึก ${checked.expandedHawb} แล้ว แต่${wrong ? " Description ในไฟล์ผิด" : "ไฟล์ไม่ตรงกับใบ"}`, {
          description: wrong ? `แจ้งทีม Consol แก้จาก ${checked.excelDescription || "ว่าง"} เป็น ${desc}` : checked.summary.slice(2),
          action: { label: "เปิด Error Log", onClick: () => router.push("/error-log") },
        });
      } else toast.success(`บันทึก ${checked.expandedHawb} แล้ว`);
    }
    clearForm();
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
    helper.accessor((e) => e.row.descriptionInput ?? "", { id: "desc", header: "Description ในใบ", cell: (c) => <span className="font-medium whitespace-nowrap">{c.getValue() || <Dash />}</span> }),
    helper.accessor((e) => e.result.excelDescription, { id: "excelDesc", header: "Description ใน Excel", cell: (c) => (
      <span className={cn("whitespace-nowrap", c.row.original.result.descriptionResult.startsWith("✗") ? "font-medium text-rose-600 dark:text-rose-400" : "text-muted-foreground")}>{c.getValue() || <Dash />}</span>) }),
    helper.accessor((e) => e.row.costAmountInput, { id: "cost", header: "ยอดในใบ", sortFn: "basic", sortUndefined: "last", cell: (c) => <span className="font-medium tabular-nums">{amountOrDash(c.getValue())}</span> }),
    helper.accessor((e) => e.result.excelAmount, { id: "excel", header: "ยอดใน Excel", sortFn: "basic", sortUndefined: "last", cell: (c) => <span className="text-muted-foreground tabular-nums">{amountOrDash(c.getValue())}</span> }),
    helper.accessor((e) => e.row.jobInput, { id: "job", header: "Job # (ใบ)", cell: (c) => <span className="whitespace-nowrap text-muted-foreground tabular-nums">{c.getValue() || <Dash />}</span> }),
    helper.accessor((e) => e.result.summary, { id: "result", header: "ผลเทียบ", cell: (c) => (
      <div className="flex justify-center"><Tags tags={voucherTags(c.row.original.result)} ok="ตรง" /></div>) }),
    helper.display({ id: "del", header: "", cell: (c) => {
      const { index, row, result } = c.row.original;
      return (
        <div className="flex justify-end gap-0.5">
          <Button size="icon-sm" variant="ghost" title="แก้ใบนี้ในฟอร์ม" aria-label={`แก้ใบ HAWB ${result.expandedHawb}`} onClick={() => startEdit(row)}><Pencil /></Button>
          <Button size="icon-sm" variant="ghost" title="ลบใบนี้" aria-label={`ลบใบ HAWB ${result.expandedHawb}`} onClick={() => {
            setEditingRow((r) => (r === row ? null : r));
            removeVoucher(index);
            toast(`ลบใบ HAWB ${result.expandedHawb} แล้ว`, { action: { label: "เลิกทำ", onClick: () => insertVoucher(index, row) } });
          }}><Trash2 /></Button>
        </div>
      );
    } }),
  ], [removeVoucher, insertVoucher, startEdit]);

  const consigneeBad = preview?.consigneeResult.startsWith("✗");
  const costBad = preview?.costResult.startsWith("✗");
  const jobBad = preview?.jobResult.startsWith("✗");
  const typedAmount = parseAmount(cost);
  const summaryTone: Tone = preview ? toneOf(preview.summary) : "neutral";
  const formDirty = Boolean(hawb || consignee || cost || desc || job);
  const slips = currentSlips(desc, typedAmount, picked);
  // ยอดที่พิมพ์ประกอบจากใบเสร็จของหมวดที่เลือกไม่ลงตัว (ใบเองอาจเขียนผิด)
  const offRate = desc && typedAmount !== null && !slipsFor(desc, typedAmount) ? (expectedByDescription(desc)?.amounts ?? []).map(formatMoney).join(" หรือ ") : "";
  const visibleGroups = queueGroups.slice(0, shown);
  const remainingGroups = queueGroups.length - visibleGroups.length;

  return (
    <>
      <PageHeader title="Voucher Check" />
      {!payments.length && (
        <div className="mb-4 rounded-lg border border-l-4 border-border border-l-amber-500 bg-card px-4 py-3 text-sm">
          ยังไม่มีไฟล์ Consol — กรอกใบได้ แต่จะเทียบไม่ได้จนกว่าจะ<Link href="/payment-list" className="mx-1 text-brand underline-offset-4 hover:underline">นำเข้า Payment List</Link>
        </div>
      )}

      <Guide done={Math.max(0, totalNeeded - pending.length)} total={totalNeeded} />

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* ซ้าย: รายการรอตรวจ */}
        <Card className="gap-3 lg:col-span-7">
          <CardHeader className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <CardTitle className="text-base">ใบที่ต้องตรวจ</CardTitle>
              <CardDescription className="mt-1 text-xs tabular-nums">
                {pending.length.toLocaleString()} HAWB • {groups.length.toLocaleString()} แผ่น
              </CardDescription>
              <CardDescription className="mt-0.5 text-xs">พิมพ์เลข HAWB จากใบก่อน จึงกด ตรง ได้</CardDescription>
              {alerts && <CardDescription className="mt-0.5 text-xs font-medium tabular-nums">งวดนี้เว็บเตือน: {alerts}</CardDescription>}
            </div>
            <div className="relative w-56">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint" />
              <Input value={queueQuery} onChange={(e) => { setQueueQuery(e.target.value); setShown(PAGE); }} placeholder="ค้นหา HAWB / บริษัท" className="h-8 pl-8" aria-label="ค้นหาในรายการรอตรวจ" />
            </div>
          </CardHeader>
          <CardContent>
            {!payments.length ? <p className="py-6 text-center text-sm text-muted-foreground">ยังไม่มีไฟล์ Consol</p>
              : !groups.length ? <p className="py-6 text-center text-sm text-emerald-700 dark:text-emerald-400">ทุกรายการมีใบ Voucher แล้ว</p>
              : !queueGroups.length ? <p className="py-6 text-center text-sm text-muted-foreground">ไม่พบ &quot;{queueQuery}&quot; ในรายการรอตรวจ</p>
              : (
                <>
                  <div className="max-h-[calc(100vh-300px)] min-h-60 overflow-auto pr-1">
                    {/* หัวคอลัมน์ ติดด้านบนตอนเลื่อน */}
                    <div className={cn(QUEUE_GRID, "sticky top-0 z-10 border-b border-border bg-card px-3 pb-2 text-xs font-medium text-muted-foreground")}>
                      <span className="hidden sm:block">ลำดับ</span>
                      <span>HAWB / Job #</span>
                      <span className="text-right">Description / ยอด</span>
                      <span className="hidden text-center sm:block">ใบตรงไหม?</span>
                    </div>
                    <ul className="mt-3 space-y-3">
                      {visibleGroups.map((g) => (
                        <li key={g.key} className="overflow-hidden rounded-lg border border-border">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-muted/60 px-3 py-2">
                            <Building2 className="size-4 shrink-0 text-muted-foreground" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-semibold" title={g.label}>{g.label || "(ไม่ระบุบริษัท)"}</p>
                              <p className="text-xs text-muted-foreground tabular-nums">ใบ 1 แผ่น • {g.items.length} HAWB • รวม {formatMoney(g.total)} บาท</p>
                              {(similar.get(g.key) ?? 0) > 0 && <p className="text-xs font-medium text-amber-700 dark:text-amber-400">มีเลขคล้ายกัน {similar.get(g.key)} รายการในแผ่นนี้ อ่านช้า ๆ</p>}
                            </div>
                            {g.items.length > 1 && (
                              <Button size="sm" className={cn("shrink-0", OK_SOLID)} onClick={() => confirmSheet(g)}
                                disabled={!g.items.every((i) => seen(i.hawb))}
                                title="ใช้ได้เมื่อพิมพ์เลข HAWB จากใบครบทุกรายการ — บันทึกทั้งแผ่นทีเดียว"
                                aria-label={`${g.label} ตรงทั้งแผ่น ${g.items.length} HAWB บันทึกเลย`}>
                                <CheckCheck />ตรงทั้งแผ่น ({g.items.filter((i) => seen(i.hawb)).length}/{g.items.length})
                              </Button>
                            )}
                          </div>
                          <PaperHawbInput label={g.label} items={(groups.find((x) => x.key === g.key) ?? g).items}
                            elsewhere={(typed) => findElsewhere(typed, groups.filter((x) => x.key !== g.key), voucherResults.map((v) => v.expandedHawb))}
                            onFound={markSeen} onMissing={(v) => fillMissing(g, v)} onWarn={(kind, typed, onPaper) => warn(g.label, kind, typed, onPaper)}
                            onAmountOk={confirmItem} onAmountWrong={(item, paper) => fill(item, "cost", paper)} />
                          <ul className="divide-y divide-border/70">
                            {g.items.map((p) => {
                              const editing = typed === p.hawb;
                              const hidden = !seen(p.hawb);
                              const many = manySlips(p.description, p.amount);
                              const points = pointsOf(p).filter((text) => !isSlipCheck(text) && !text.startsWith("⚠ พบ HAWB ซ้ำ") && !text.startsWith("⚠ ไม่ได้ระบุ Description") && !text.startsWith("⚠ Description ไม่ใช่"));
                              return (
                                <li key={p.hawb} className={cn(QUEUE_GRID, "px-3 py-2 hover:bg-muted/40",
                                  editing && "border-l-[3px] border-l-blue-500 bg-blue-50 pl-[9px] hover:bg-blue-50 dark:bg-blue-500/10 dark:hover:bg-blue-500/10")}>
                                  <span className="hidden text-xs text-slate-500 tabular-nums sm:block dark:text-zinc-400">#{p.order}</span>
                                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                                    <HawbCode hawb={p.hawb} hidden={hidden} />
                                    {!hidden && <Pill tone="ok" className="h-5">เลขตรงกับใบ</Pill>}
                                    {!hidden && <JobTag jobs={p.jobs} />}
                                    {p.lines > 1 && <DuplicatePill hawb={hidden ? maskHawb(p.hawb) : p.hawb} rowNumbers={p.rows.map((i) => sheetRow(payments, i))} />}
                                    {editing && <span className="text-xs font-medium text-blue-700 dark:text-blue-400">กำลังแก้ในฟอร์ม →</span>}
                                    {points.map((text) => {
                                      const reason = pointText(text);
                                      return <span key={text} className="basis-full text-xs break-words text-amber-700 dark:text-amber-400">{hidden ? maskDigits(reason) : reason}</span>;
                                    })}
                                  </div>
                                  <div className="min-w-0 text-right">
                                    <DescriptionText text={p.description} />
                                    <span className="block font-semibold tabular-nums">{formatMoney(p.amount)}</span>
                                    {many && <span className="block text-xs whitespace-nowrap text-amber-700 tabular-nums dark:text-amber-400" title={`${slipText(many)} — นับใบเสร็จที่แนบให้ครบก่อนกดตรง`}>นับใบเสร็จ {slipCount(many)} ใบ</span>}
                                  </div>
                                  <div className="col-span-2 flex justify-end gap-1.5 sm:col-span-1">
                                    <Button size="sm" variant="outline" className={OK_BUTTON} onClick={() => confirmItem(p)} disabled={hidden}
                                      title={hidden ? "พิมพ์เลข HAWB จากใบก่อน" : "ใบตรงกับข้อมูลนี้ — บันทึกทันที"} aria-label={hidden ? `รายการลำดับ ${p.order} ตรง (พิมพ์เลข HAWB ก่อน)` : `HAWB ${p.hawb} ตรงตามไฟล์ บันทึกเลย`}><Check />ตรง</Button>
                                    <Button size="sm" variant="outline" onClick={() => fill(p, "cost")}
                                      title="ใบไม่ตรง — เปิดในฟอร์มด้านขวาเพื่อแก้ตามใบ" aria-label={`รายการลำดับ ${p.order} ไม่ตรง แก้ในฟอร์ม`}><Pencil />ไม่ตรง</Button>
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                    <span>แสดง {visibleGroups.length.toLocaleString()} จาก {queueGroups.length.toLocaleString()} แผ่น</span>
                    {remainingGroups > 0 && (
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setShown((n) => n + PAGE)}>
                          แสดงเพิ่มอีก {Math.min(PAGE, remainingGroups).toLocaleString()} แผ่น
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setShown(queueGroups.length)}>แสดงทั้งหมด ({queueGroups.length.toLocaleString()} แผ่น)</Button>
                      </div>
                    )}
                  </div>
                </>
              )}
          </CardContent>
        </Card>

        {/* ขวา: ฟอร์ม ตามติดตอนเลื่อน (สูงเกินจอให้เลื่อนในกล่อง) */}
        <div className="lg:sticky lg:top-[72px] lg:col-span-5 lg:max-h-[calc(100vh-88px)] lg:overflow-y-auto">
          <Card ref={formRef} className={cn("gap-4", editingIndex >= 0 && "ring-2 ring-blue-500/60")}>
            <CardHeader className="flex items-start justify-between gap-2">
              {editingIndex >= 0 ? (
                <div className="min-w-0">
                  <CardTitle className="flex items-center gap-2 text-base text-blue-700 dark:text-blue-400"><Pencil className="size-4" />กำลังแก้ใบที่บันทึกแล้ว #{editingIndex + 1}</CardTitle>
                </div>
              ) : (
                <div className="min-w-0">
                  <CardTitle className="text-base">กรอกใบ</CardTitle>
                </div>
              )}
              {(formDirty || editingIndex >= 0) && (
                <Button type="button" size="xs" variant="ghost" onClick={clearForm} className="shrink-0 text-muted-foreground">
                  <X />{editingIndex >= 0 ? "ยกเลิกการแก้" : "ล้างฟอร์ม"}
                </Button>
              )}
            </CardHeader>
            <CardContent>
              <form onSubmit={submit} onKeyDown={onFormKey} className="space-y-3.5" autoComplete="off">
                <div className="relative grid gap-1.5">
                  <Label htmlFor="v-hawb">HAWB</Label>
                  <Input id="v-hawb" ref={hawbRef} autoFocus value={hawb}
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

                <div className="grid gap-1.5">
                  <Label htmlFor="v-cons">Consignee</Label>
                  <Input id="v-cons" ref={consigneeRef} value={consignee} onChange={(e) => setConsignee(e.target.value)} list="v-companies" className="h-10" aria-invalid={consigneeBad || undefined} />
                  <datalist id="v-companies">{companies.map((c) => <option key={c} value={c} />)}</datalist>
                </div>

                <div className="grid gap-1.5" ref={descRef} role="group" aria-labelledby="v-desc-label">
                  <Label id="v-desc-label">Description</Label>
                  <div className={cn("flex flex-wrap gap-1.5 rounded-lg", descMissing && "ring-2 ring-rose-500/60 ring-offset-4 ring-offset-card")}>
                    {SLIP_KINDS.map((chip, i) => {
                      const on = slips[i] > 0;
                      return (
                        <button key={`${chip.label}-${chip.amount}`} type="button" aria-pressed={on}
                          title={`${chip.label} ${chip.amount} บาท (Alt+${i + 1})`}
                          onClick={() => toggleChip(i)}
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
                          className={cn("inline-flex h-9 items-center gap-1 rounded-full border px-3 text-sm font-medium tabular-nums transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60",
                            on ? "border-brand bg-brand text-white" : "border-border bg-muted hover:border-brand/50 hover:bg-brand/10")}>
                          {on && <Check className="size-3.5" />}{chip.label}<span className={cn("font-normal", on ? "text-white/85" : "text-muted-foreground")}>{chip.amount}</span>
                        </button>
                      );
                    })}
                  </div>
                  {desc && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm" role="group" aria-label="จำนวนใบเสร็จที่แนบ">
                      <span className="text-xs text-muted-foreground">ใบเสร็จที่แนบ</span>
                      {SLIP_ORDER.filter((i) => slips[i] > 0).map((i) => {
                        const name = `${SLIP_KINDS[i].label} ${SLIP_KINDS[i].amount}`;
                        const change = (by: number) => applySlips(slips.map((n, k) => (k === i ? n + by : n)) as unknown as Slips);
                        return (
                          <span key={name} className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
                            {name}
                            <Button type="button" size="icon-xs" variant="outline" aria-label={`ลดใบเสร็จ ${name}`} disabled={slips[i] <= 1} onClick={() => change(-1)}><Minus /></Button>
                            <b className="min-w-8 text-center" aria-live="polite">{slips[i]} ใบ</b>
                            <Button type="button" size="icon-xs" variant="outline" aria-label={`เพิ่มใบเสร็จ ${name}`} onClick={() => change(1)}><Plus /></Button>
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="v-cost">ยอดเงิน</Label>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input id="v-cost" ref={costRef} value={cost} onChange={(e) => setCost(e.target.value)} inputMode="decimal"
                      className="h-10 w-48 text-right font-medium tabular-nums" aria-invalid={costBad || undefined} aria-describedby="v-cost-total" />
                    {cost.includes("+") && (
                      <span id="v-cost-total" className="text-sm tabular-nums">
                        {typedAmount === null ? <span className="text-rose-600 dark:text-rose-400">ยอดไม่ถูกต้อง</span>
                          : <>รวม <b className="text-base">{formatMoney(typedAmount)}</b> บาท</>}
                      </span>
                    )}
                    {cost && (
                      <Button type="button" size="xs" variant="ghost" tabIndex={-1} className="text-muted-foreground"
                        onClick={() => { setCost(""); costRef.current?.focus(); }}><X />ล้างยอด</Button>
                    )}
                  </div>
                  {offRate && <p className="text-xs text-amber-700 dark:text-amber-400">⚠ {desc} ปกติ {offRate} บาท — ดูยอดในใบอีกครั้ง</p>}
                </div>

                <div className="grid gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="v-job" className="whitespace-nowrap">Job # <span className="font-normal text-faint">(ไม่บังคับ)</span></Label>
                    {!job.trim() && preview?.excelJob && (
                      <button type="button" tabIndex={-1} onClick={() => setJob(preview.excelJob)}
                        className="shrink-0 text-xs text-brand underline-offset-4 hover:underline">เติม {preview.excelJob} จากไฟล์</button>
                    )}
                  </div>
                  <Input id="v-job" value={job} onChange={(e) => setJob(e.target.value)}
                    className="h-10 tabular-nums" aria-invalid={jobBad || undefined} />
                  {job.trim() && preview?.expandedJob && preview.expandedJob !== job.trim().toUpperCase() && (
                    <p className="text-xs text-faint tabular-nums">ใช้เทียบเป็น <span className="font-medium text-foreground">{preview.expandedJob}</span></p>
                  )}
                </div>

                {/* ผลเทียบสด: ที่กรอก vs ไฟล์ Excel */}
                <div className={cn("overflow-hidden rounded-lg border border-border", !preview && "hidden")} aria-live="polite">
                  <div className={cn("flex items-center gap-2 border-b px-3 py-2 text-sm font-medium",
                    preview ? TONES[summaryTone] : "border-border bg-muted/40 font-normal text-muted-foreground")}>
                    {!preview ? null
                      : summaryTone === "ok" ? <><CheckCheck className="size-4 shrink-0" />{desc ? "ตรงกับไฟล์ทุกช่อง" : "ตรงกับไฟล์ — เหลือเลือก Description ตามใบ"}</>
                      : <><TriangleAlert className="size-4 shrink-0" /><span className="min-w-0 flex-1">{summaryTone === "bad" ? "มีช่องที่ไม่ตรงกับไฟล์ — เช็คใบอีกครั้ง" : "มีช่องที่ต้องดูอีกที"}</span><Tags tags={voucherTags(preview)} compact /></>}
                  </div>
                  {preview && (
                    <table className="w-full table-fixed text-xs">
                      <colgroup><col className="w-[5.75rem]" /><col /><col /><col className="w-[4.5rem]" /></colgroup>
                      <thead>
                        <tr className="bg-muted/40 text-[11px] text-muted-foreground">
                          <th className="px-3 py-1 text-left font-normal">ช่อง</th>
                          <th className="py-1 pr-2 text-left font-medium">ที่กรอก (ใบ)</th>
                          <th className="py-1 pr-2 text-left font-medium">ในไฟล์ Excel</th>
                          <th className="py-1 pr-3 text-right font-medium">ผล</th>
                        </tr>
                      </thead>
                      <tbody>
                        <CompareRow label="HAWB" typed={preview.expandedHawb}
                          excel={preview.hawbResult.startsWith("✗") ? <span className="text-rose-600 dark:text-rose-400">ไม่พบในไฟล์</span> : preview.expandedHawb}
                          result={preview.hawbResult} keepTail />
                        <CompareRow label="Consignee" typed={consignee.trim() || <Dash />} excel={preview.excelConsignee || <Dash />} result={preview.consigneeResult} />
                        <CompareRow label="Description" typed={desc || <span className="font-normal text-amber-700 dark:text-amber-400">ยังไม่เลือก</span>}
                          excel={preview.excelDescription || (preview.hawbResult.startsWith("✗") ? <Dash /> : "ว่าง")} result={preview.descriptionResult} />
                        <CompareRow label="ยอดเงิน" typed={typedAmount === null ? <Dash /> : formatMoney(typedAmount)}
                          excel={preview.excelAmount === null ? <Dash /> : formatMoney(preview.excelAmount)} result={preview.costResult} />
                        <CompareRow label="Job #" typed={preview.expandedJob || <Dash />} excel={preview.excelJob || <Dash />} result={preview.jobResult} keepTail />
                      </tbody>
                    </table>
                  )}
                  {preview?.descriptionResult.startsWith("✗") && (
                    <p className="border-t border-border/70 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                      เลข HAWB ถูกแต่ Description ในไฟล์ผิด: ถ้าใบเป็น <b className="text-foreground">{desc}</b> จริง กดบันทึกได้เลย แล้วแจ้งทีม Consol แก้ไฟล์จาก <b className="text-foreground">{preview.excelDescription || "ว่าง"}</b> เป็น <b className="text-foreground">{desc}</b> ที่หน้า Error Log
                    </p>
                  )}
                  {preview?.suggestion && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-3 py-1.5 text-xs text-blue-700 dark:text-blue-400">
                      <span className="flex items-center gap-1.5"><Lightbulb className="size-3.5" />{preview.suggestion}</span>
                      {previewHawb && (
                        <Button type="button" size="xs" variant="outline" onClick={() => { setHawb(previewHawb); hawbRef.current?.focus(); }}>
                          <Check />ใช้ {previewHawb}
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                <Button ref={submitRef} type="submit" className="h-10 w-full"><CornerDownLeft />{editingIndex >= 0 ? "บันทึกการแก้ไข" : "บันทึกใบนี้"}</Button>
              </form>
            </CardContent>
          </Card>
        </div>

      </div>

      <PaperConfirmDialog ask={ask} onClose={() => setAsk(null)} />

        {/* ล่าง: ใบที่บันทึกแล้ว (อยู่นอก grid ให้ฟอร์ม sticky ไม่เลื่อนลงมาทับ) */}
        <section className="mt-5 space-y-3" aria-label="ใบที่บันทึกแล้ว">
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
              rowClassName={(e) => (e.index === editingIndex ? "bg-blue-50 dark:bg-blue-500/10"
                : e.result.summary.startsWith("✓") ? undefined : "bg-rose-500/[0.04]")}
              empty="ไม่พบใบที่ตรงกับเงื่อนไข" />
          ) : (
            <EmptyState icon={<ListChecks />} title="ยังไม่ได้บันทึกใบ Voucher" />
          )}
          {visible.some((e) => e.result.suggestion) && (
            <div className="rounded-lg border border-border bg-card p-3 text-xs">
              <p className="mb-1.5 flex items-center gap-1.5 font-medium"><Lightbulb className="size-3.5 text-amber-600 dark:text-amber-400" />HAWB ที่น่าจะใช่</p>
              <ul className="divide-y divide-border/60">
                {visible.filter((e) => e.result.suggestion).slice(0, 5).map((e) => {
                  const w = suggestedHawb(e.result.suggestion);
                  return (
                    <li key={e.index} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
                      <span className="font-medium text-foreground tabular-nums">{e.result.expandedHawb}</span>
                      <span className="text-muted-foreground">→ {e.result.suggestion}</span>
                      {w && (
                        <Button size="xs" variant="outline" className={cn("ml-auto", OK_BUTTON)} onClick={() => applySuggestion(e, w)}
                          aria-label={`ใช้ HAWB ${w} แทน ${e.result.expandedHawb}`}><Check />ใช้ {w}</Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
    </>
  );
}
