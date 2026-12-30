"use client";

import { useState, type ReactNode } from "react";
import { isSlipCheck } from "@/lib/charges";
import { isFlag } from "@/lib/normalize";
import { pointText } from "@/lib/point-text";

import type { PaymentResult, VoucherResult } from "@/lib/types";
import { cn } from "@/lib/utils";

export const formatMoney = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export type Tone = "ok" | "warn" | "bad" | "info" | "neutral";

/** Soft Tinted Pill — Light ใช้พื้น -50 / Dark ใช้พื้นโปร่ง /15 */
export const TONES: Record<Tone, string> = {
  ok: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400",
  warn: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-400",
  bad: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-400",
  info: "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-400",
  neutral: "border-slate-200 bg-slate-100 text-slate-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
};
/** สีตัวเลขเน้น ใช้ได้ทั้งสองธีม */
export const TEXT_TONES: Record<Tone, string> = {
  ok: "text-emerald-600 dark:text-emerald-400",
  warn: "text-amber-600 dark:text-amber-400",
  bad: "text-rose-600 dark:text-rose-400",
  info: "text-blue-600 dark:text-blue-400",
  neutral: "text-foreground",
};

/** โทนตามสัญลักษณ์นำหน้าผลตรวจ ✓ / ⚠ / ✗ */
export function toneOf(text: string): Tone {
  if (text.startsWith("✓") || text === "OK") return "ok";
  if (text.startsWith("⚠") || text === "ตรวจ") return "warn";
  if (text.startsWith("✗")) return "bad";
  return "neutral";
}

export function Pill({ tone, children, className, title }: { tone: Tone; children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex h-6 items-center gap-1 rounded-full border px-2 text-xs font-medium whitespace-nowrap", TONES[tone], className)}>
      {children}
    </span>
  );
}

/** ผลตรวจเต็มข้อความ */
export function ResultBadge({ text }: { text: string }) {
  if (!text) return null;
  return <Pill tone={toneOf(text)} className="h-auto min-h-6 py-0.5 whitespace-normal">{text}</Pill>;
}

// ---------- สาเหตุแบบสั้น (Tag) — ข้อความเต็มอยู่ใน title ----------

const AMOUNT_LABELS: [string, string][] = [
  ["ไม่มีทั้ง HAWB", "ไม่มี HAWB และยอด"], ["ไม่มียอดเงิน", "ไม่มียอดเงิน"], ["อ่านไม่ได้", "ยอดอ่านไม่ได้"],
  ["เป็น 0", "ยอดเป็น 0"], ["เป็นบวก", "ยอดเป็นบวก"], ["Net Paid", "Net Paid ไม่ตรง"],
];
const PAYMENT_LABELS: [keyof PaymentResult, (text: string) => string][] = [
  ["hawbFormat", (t) => (t.includes("ไม่มี HAWB") ? "ไม่มี HAWB" : t.includes("MAWB พิมพ์ผิด") ? "MAWB ต่างจากปกติ" : "HAWB ต่างจากปกติ")],
  ["jobFormat", (t) => (t.includes("ไม่มี Job") ? "ไม่มี Job #" : "Job # ต่างจากปกติ")],
  ["hawbJobMatch", (t) => (t.includes("ไม่ใช่ SBKKA") ? "Job # ไม่ใช่ SBKKA" : t.includes("เป็น SBKKA") ? "Job # เป็น SBKKA" : "HAWB ≠ Job #")],
  ["conflictCheck", () => "Job/HAWB ขัดแย้ง"],
  ["duplicateCheck", (t) => (t.includes("เบิกไปแล้ว") ? "เบิกซ้ำ" : t.includes("เคยเบิก") ? "เคยเบิกแล้ว" : "ลงซ้ำ")],
  ["descriptionCheck", (t) => (t.includes("ไม่ได้ระบุ") ? "ไม่มี Description" : "Description ต่างจากปกติ")],
  ["amountCheck", (t) => AMOUNT_LABELS.find(([part]) => t.includes(part))?.[1] ?? (isSlipCheck(t) ? `นับใบเสร็จ ${/\d+ ใบ/.exec(t)?.[0] ?? ""}` : t.includes("ไม่ตรงประเภท") ? "ยอดต่างจากอัตรา" : "ยอดต่างจากปกติ")],
  ["voucherMatch", () => "ไม่พบใบ Voucher"],
  ["balanceCheck", () => "ยอดคงเหลือไม่ต่อเนื่อง"],
  ["rowCheck", (t) => (t.includes("ชื่อบริษัท") ? "ไม่มีชื่อบริษัท" : t.includes("ไม่มีวันที่") ? "ไม่มีวันที่" : "วันที่ต่างจากปกติ")],
  ["paperCheck", () => "ใบไม่ตรงกับไฟล์"],
];

export interface IssueTag {
  label: string;
  text: string;
  tone: Tone;
  /** งานที่ยังทำไม่เสร็จ ไม่ใช่ความผิดของไฟล์: ขึ้นท้ายสุด ไม่บังปัญหาจริง */
  todo?: boolean;
}

export function paymentTags(result: PaymentResult): IssueTag[] {
  return PAYMENT_LABELS.flatMap(([key, label]) => {
    const text = String(result[key]);
    return isFlag(text) ? [{ label: label(text), text: pointText(text), tone: toneOf(text), todo: key === "voucherMatch" }] : [];
  });
}

export function voucherTags(result: VoucherResult): IssueTag[] {
  const tags: IssueTag[] = [];
  const add = (text: string, label: string) => { if (isFlag(text)) tags.push({ label, text, tone: toneOf(text) }); };
  add(result.hawbResult, result.hawbResult.includes("เลขท้าย") ? "เลขท้ายซ้ำกัน" : result.hawbResult.includes("ซ้ำ") ? "กรอกซ้ำ" : "ไม่พบ HAWB");
  add(result.consigneeResult, result.consigneeResult.includes("ใกล้เคียง") ? "ชื่อใกล้เคียง" : result.consigneeResult.includes("Excel ไม่มี") ? "Excel ไม่มีชื่อบริษัท" : "ชื่อไม่ตรง");
  add(result.descriptionResult, "Description ไม่ตรง");
  const diff = /(ขาด|เกิน) ([\d,.]+)/.exec(result.costResult);
  add(result.costResult, diff ? `ยอด${diff[1]} ${diff[2]}` : "ยอดไม่ตรง");
  add(result.jobResult, result.jobResult.includes("HAWB ไม่ตรง") ? "Job เป็นของ HAWB อื่น" : "Job # ไม่ตรง");
  add(result.missingResult, "กรอกไม่ครบ");
  return tags;
}

/** compact: แสดงป้ายหลัก 1 อัน + "+N" — กด "+N" เพื่อกางสาเหตุทั้งหมดพร้อมข้อความเต็ม */
export function Tags({ tags, ok = "ผ่าน", compact = false }: { tags: IssueTag[]; ok?: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!tags.length) return <Pill tone="ok">✓ {ok}</Pill>;
  // ป้ายผิด (✗) ขึ้นก่อนป้ายเตือน (⚠) ส่วน "ไม่พบใบ Voucher" อยู่ท้าย เพราะขึ้นทุกแถวจนกว่าจะตรวจใบ
  const rank = (t: IssueTag) => (t.todo ? 2 : t.tone === "bad" ? 0 : 1);
  const sorted = [...tags].sort((a, b) => rank(a) - rank(b));
  if (compact && open) {
    return (
      <div className="grid gap-1 py-1">
        {sorted.map((t) => (
          <div key={t.label} className="flex max-w-80 items-start gap-1.5">
            <Pill tone={t.tone} className="shrink-0">{t.label}</Pill>
            <span className="pt-0.5 text-xs leading-5 whitespace-normal text-muted-foreground">{t.text}</span>
          </div>
        ))}
        <button type="button" onClick={() => setOpen(false)} aria-expanded
          className="w-fit rounded text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring">ย่อ</button>
      </div>
    );
  }
  const shown = compact ? sorted.slice(0, 1) : sorted;
  const rest = sorted.length - shown.length;
  return (
    <div className="flex flex-wrap items-center gap-1">
      {shown.map((t) => <Pill key={t.label} tone={t.tone} title={t.text}>{t.label}</Pill>)}
      {rest > 0 && (
        <button type="button" onClick={() => setOpen(true)} aria-expanded={false} aria-label={`ดูสาเหตุทั้งหมด ${sorted.length} ข้อ`}
          title={sorted.slice(1).map((t) => `• ${t.label}: ${t.text}`).join("\n")}
          className={cn("inline-flex h-6 items-center rounded-full border px-2 text-xs font-medium transition-colors hover:border-foreground/30 focus-visible:outline-2 focus-visible:outline-ring", TONES.neutral)}>
          +{rest}
        </button>
      )}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-xl font-semibold">{title}</h1>
        {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center">
      <div className="grid size-11 place-items-center rounded-full bg-muted text-muted-foreground [&_svg]:size-5">{icon}</div>
      <p className="font-medium">{title}</p>
      {children && <div className="max-w-md text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}

/** ช่องว่างในตาราง */
export const Dash = () => <span className="text-faint">–</span>;

export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
