import type { ReactNode } from "react";
import { isFlag } from "@/lib/normalize";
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

const PAYMENT_LABELS: [keyof PaymentResult, (text: string) => string][] = [
  ["hawbFormat", (t) => (t.includes("ไม่มี HAWB") ? "ไม่มี HAWB" : "HAWB ผิด")],
  ["jobFormat", (t) => (t.includes("ไม่มี Job") ? "ไม่มี Job #" : t.includes("ไม่รู้จัก") ? "Job # รูปแบบไม่รู้จัก" : "Job # ผิด")],
  ["hawbJobMatch", (t) => (t.includes("ไม่ใช่ SBKKA") ? "Job # ไม่ใช่ SBKKA" : "HAWB ≠ Job #")],
  ["conflictCheck", () => "Job/HAWB ขัดแย้ง"],
  ["duplicateCheck", () => "ลงซ้ำ"],
  ["amountCheck", () => "ยอดไม่มาตรฐาน"],
  ["voucherMatch", () => "ไม่พบใบ Voucher"],
  ["balanceCheck", () => "ยอดคงเหลือไม่ต่อเนื่อง"],
];

export interface IssueTag {
  label: string;
  text: string;
  tone: Tone;
}

export function paymentTags(result: PaymentResult): IssueTag[] {
  return PAYMENT_LABELS.flatMap(([key, label]) => {
    const text = String(result[key]);
    return isFlag(text) ? [{ label: label(text), text, tone: toneOf(text) }] : [];
  });
}

export function voucherTags(result: VoucherResult): IssueTag[] {
  const tags: IssueTag[] = [];
  const add = (text: string, label: string) => { if (isFlag(text)) tags.push({ label, text, tone: toneOf(text) }); };
  add(result.hawbResult, result.hawbResult.includes("ซ้ำ") ? "กรอกซ้ำ" : "ไม่พบ HAWB");
  add(result.consigneeResult, result.consigneeResult.includes("ใกล้เคียง") ? "ชื่อใกล้เคียง" : "ชื่อไม่ตรง");
  const diff = /(ขาด|เกิน) ([\d,.]+)/.exec(result.costResult);
  add(result.costResult, diff ? `ยอด${diff[1]} ${diff[2]}` : "ยอดไม่ตรง");
  add(result.jobResult, result.jobResult.includes("HAWB ไม่ตรง") ? "Job เป็นของ HAWB อื่น" : "Job # ไม่ตรง");
  return tags;
}

/** compact: แสดงป้ายหลัก 1 อัน + "+N" (ชี้เพื่อดูสาเหตุทั้งหมด) */
export function Tags({ tags, ok = "ผ่าน", compact = false }: { tags: IssueTag[]; ok?: string; compact?: boolean }) {
  if (!tags.length) return <Pill tone="ok">✓ {ok}</Pill>;
  // ป้ายผิด (✗) ขึ้นก่อนป้ายเตือน (⚠)
  const sorted = [...tags].sort((a, b) => Number(b.tone === "bad") - Number(a.tone === "bad"));
  const shown = compact ? sorted.slice(0, 1) : sorted;
  const rest = sorted.length - shown.length;
  return (
    <div className="flex flex-wrap items-center gap-1">
      {shown.map((t) => <Pill key={t.label} tone={t.tone} title={t.text}>{t.label}</Pill>)}
      {rest > 0 && (
        <Pill tone="neutral" className="cursor-help" title={sorted.slice(1).map((t) => `• ${t.label}: ${t.text}`).join("\n")}>
          +{rest}
        </Pill>
      )}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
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
