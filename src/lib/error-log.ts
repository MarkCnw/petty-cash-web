import { normCode } from "./normalize";
import type { PaymentResult, PaymentRow, VoucherResult, VoucherRow } from "./types";

/** คอลัมน์ H: จำนวนวันที่รอ (รับวันที่รูปแบบ YYYY-MM-DD) */
export function waitDays(notifiedDate: string, resolvedDate: string): number | null {
  if (!notifiedDate || !resolvedDate) return null;
  const days = (Date.parse(resolvedDate) - Date.parse(notifiedDate)) / 86_400_000;
  return Number.isFinite(days) ? Math.round(days) : null;
}

/** คอลัมน์ K: ปัญหาที่ระบบพบของ HAWB นี้ */
export function autoIssue(hawb: string, results: PaymentResult[]): string {
  if (!hawb.trim()) return "";
  const rows = results.filter((r) => r.w === normCode(hawb));
  if (!rows.length) return "ไม่พบ HAWB นี้ใน Payment List";
  return rows.find((r) => r.issueText)?.issueText ?? "ไม่พบปัญหาแล้ว (ผ่าน)";
}

/** ประเภทใน Error Log ที่ตรงกับปัญหาแรกของแถว */
export function errorTypeFor(result: PaymentResult): string {
  const flagged = (text: string) => text.startsWith("✗") || text.startsWith("⚠");
  if (flagged(result.hawbFormat)) return "HAWB ผิด";
  if (flagged(result.jobFormat) || flagged(result.hawbJobMatch) || flagged(result.conflictCheck)) return "Job # ผิด";
  if (flagged(result.duplicateCheck)) return "HAWB ซ้ำ";
  if (flagged(result.amountCheck) || flagged(result.balanceCheck)) return "ยอดเงินผิด";
  if (flagged(result.voucherMatch)) return "ไม่มีใบ Voucher";
  return "อื่นๆ";
}

const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * ข้อความแจ้งทีม Consol
 * บรรทัดหลักตามคอลัมน์ "(บรรทัดอีเมล)" ในแม่แบบ: Payment List!AG และ Voucher Check!U
 * แล้วต่อด้วยปัญหาอื่นใน Payment List ที่สูตรอีเมลเดิมไม่ได้รวมไว้
 */
export function consolEmail(
  payments: PaymentRow[],
  results: PaymentResult[],
  vouchers: VoucherRow[],
  voucherResults: VoucherResult[],
): string {
  const main: string[] = [];
  const seen = new Set<string>();
  results.forEach((r, i) => {
    const row = payments[i];
    if (!row.hawbRaw) return;
    const who = `HAWB ${row.hawbRaw}${row.consignee.trim() ? ` (${row.consignee})` : ""}`;
    if (r.duplicateCheck.startsWith("⚠")) {
      if (seen.has(r.w)) return;
      seen.add(r.w);
      main.push(`${who} : ${r.duplicateCheck.slice(2)} ในไฟล์ Excel${r.voucherMatch.startsWith("✗") ? " และไม่พบใบ Expenses Voucher" : ""}`);
    } else if (r.voucherMatch.startsWith("✗"))
      main.push(`HAWB ${row.hawbRaw}${row.consignee.trim() ? ` (${row.consignee})` : ""} ยอด ${money(-(row.costAmount ?? 0))} : มีในไฟล์ Excel แต่ไม่พบใบ Expenses Voucher`);
  });
  voucherResults.forEach((v, i) => {
    if (!v.summary.startsWith("✗") && !v.summary.startsWith("⚠")) return;
    const c = vouchers[i].consigneeInput.trim();
    main.push(`HAWB ${v.expandedHawb}${c ? ` (${c})` : ""} : ${v.summary.slice(2)}${v.suggestion.startsWith("อาจหมายถึง") ? ` → ${v.suggestion}` : ""}`);
  });

  const other: string[] = [];
  const otherSeen = new Set<string>();
  results.forEach((r, i) => {
    if (r.status !== "ตรวจ") return;
    const rest = r.issueText.split(" • ").filter((t) => !t.startsWith("✗ ไม่พบ HAWB ในเอกสารอีกชุด") && !t.startsWith("⚠ พบ HAWB ซ้ำ"));
    const key = `${r.w}|${rest.join()}`;
    if (!rest.length || otherSeen.has(key)) return;
    otherSeen.add(key);
    other.push(`แถว ${i + 5} HAWB ${payments[i].hawbRaw || "(ว่าง)"} : ${rest.map((t) => t.slice(2)).join(", ")}`);
  });

  if (!main.length && !other.length) return "";
  const list = (lines: string[]) => lines.map((l, n) => `${n + 1}. ${l}`).join("\n");
  return [
    "เรียนทีม Consol",
    "",
    "รบกวนตรวจสอบและแก้ไขรายการ Petty Cash ดังนี้",
    ...(main.length ? ["", list(main)] : []),
    ...(other.length ? ["", "รูปแบบข้อมูลที่ควรตรวจเพิ่ม", list(other)] : []),
    "",
    "ขอบคุณค่ะ",
  ].join("\n");
}

/** ยอดเงินที่กรอก: รับ 1,200.50 และแบบบวก 200+121 (ตามช่อง T ในชีตตั้งค่า) */
export function parseAmount(text: string): number | null {
  const parts = text.replace(/[,\s฿]/g, "").split("+");
  if (parts.length === 1 && parts[0] === "") return null;
  const values = parts.map(Number);
  return parts.every((p) => p !== "") && values.every(Number.isFinite) ? values.reduce((a, b) => a + b, 0) : null;
}
