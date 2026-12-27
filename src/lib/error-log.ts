import { isSlipCheck } from "./charges";
import { normCode } from "./normalize";
import { sheetRow } from "./sheet-row";
import type { PaymentResult, PaymentRow, VoucherResult, VoucherRow } from "./types";
import { isPaperCheck } from "./validator";

/** คอลัมน์ H: จำนวนวันที่รอ (รับวันที่รูปแบบ YYYY-MM-DD) */
export function waitDays(notifiedDate: string, resolvedDate: string): number | null {
  if (!notifiedDate || !resolvedDate) return null;
  const days = (Date.parse(resolvedDate) - Date.parse(notifiedDate)) / 86_400_000;
  return Number.isFinite(days) ? Math.round(days) : null;
}

/** ปัญหาของแถวในไฟล์เอง ไม่รวมผลเทียบใบ (ผลเทียบใบใช้ข้อความจากฝั่ง Voucher ซึ่งละเอียดกว่า) */
const fileIssues = (r: PaymentResult) => r.issueText.split(" • ").filter((text) => text && !isPaperCheck(text));

/** คอลัมน์ K: ปัญหาที่ระบบพบของ HAWB นี้ (ส่งผลเทียบใบมาด้วย = ยังไม่ผ่านจนกว่าไฟล์จะตรงกับใบ) */
export function autoIssue(hawb: string, results: PaymentResult[], vouchers: VoucherResult[] = []): string {
  if (!hawb.trim()) return "";
  const rows = results.filter((r) => r.w === normCode(hawb));
  if (!rows.length) return "ไม่พบ HAWB นี้ใน Payment List";
  const voucher = vouchers.find((v) => v.expandedHawb === normCode(hawb) && !v.summary.startsWith("✓"));
  return rows.map((r) => fileIssues(r).join(" • ")).find(Boolean) ?? voucher?.summary ?? "ไม่พบปัญหาแล้ว (ผ่าน)";
}

const flagged = (text: string) => text.startsWith("✗") || text.startsWith("⚠");

/** เหลือแค่งานของผู้ตรวจเอง (นับใบเสร็จ กรอกช่องที่ขาด พิมพ์เลขเต็ม) ไม่ใช่เรื่องที่ต้องแจ้งทีม Consol */
export const checkerOnly = (issueText: string) =>
  issueText !== "" && issueText.split(" • ").every((text) => isSlipCheck(text) || /^⚠ (ใบกระดาษ: )?(ยังไม่ได้กรอก|เลขท้าย)/.test(text));

/** ประเภทใน Error Log ที่ตรงกับปัญหาแรกของแถว */
export function errorTypeFor(result: PaymentResult): string {
  if (flagged(result.hawbFormat)) return "HAWB ผิด";
  if (flagged(result.jobFormat) || flagged(result.hawbJobMatch) || flagged(result.conflictCheck)) return "Job # ผิด";
  if (flagged(result.duplicateCheck)) return "HAWB ซ้ำ";
  if (flagged(result.descriptionCheck)) return "Description ผิด";
  // "นับใบเสร็จ" เป็นงานของผู้ตรวจ ยังไม่ใช่ยอดผิด ปัญหาอื่นจึงมาก่อน
  if ((flagged(result.amountCheck) && !isSlipCheck(result.amountCheck)) || flagged(result.balanceCheck)) return "ยอดเงินผิด";
  if (flagged(result.voucherMatch)) return "ไม่มีใบ Voucher";
  if (result.rowCheck.includes("ชื่อบริษัท")) return "ชื่อบริษัทไม่ตรง";
  if (flagged(result.rowCheck)) return "อื่นๆ";
  return flagged(result.amountCheck) ? "ยอดเงินผิด" : "อื่นๆ";
}

/** ประเภทใน Error Log ของใบที่ไม่ตรงกับไฟล์ — Description มาก่อนยอด เพราะหมวดผิดมักทำให้ยอดผิดตาม */
export function voucherErrorTypeFor(result: VoucherResult): string {
  if (result.hawbResult.startsWith("✗")) return "มีใบ Voucher แต่ไม่ลงใน Excel";
  if (flagged(result.hawbResult)) return "HAWB ซ้ำ";
  if (flagged(result.descriptionResult)) return "Description ผิด";
  if (flagged(result.costResult)) return "ยอดเงินผิด";
  if (flagged(result.consigneeResult)) return "ชื่อบริษัทไม่ตรง";
  if (flagged(result.jobResult)) return "Job # ผิด";
  return "อื่นๆ";
}

/** ประเภท + รายละเอียดที่เติมให้ใน Error Log จากผลตรวจของ HAWB นี้ (row = แถวที่กดส่ง ไม่ระบุ = แถวแรกที่มีปัญหา) */
export function autoErrorLog(
  hawb: string, payments: PaymentResult[], vouchers: VoucherResult[],
  row = payments.find((r) => r.w === hawb && r.status === "ตรวจ"),
): { errorType: string; detail: string } {
  const issues = row ? fileIssues(row) : [];
  const voucher = vouchers.find((v) => v.expandedHawb === hawb && !v.summary.startsWith("✓") && !checkerOnly(v.summary));
  // ใบกระดาษเป็นหลัก: ถ้าใบบอกค่าที่ถูกแล้ว ให้ขึ้นก่อน แล้วต่อด้วยเรื่องยอดที่ไฟล์เตือน (Description ผิดมักทำให้ยอดผิดตาม)
  const aboutAmount = (text: string) => isSlipCheck(text) || text.startsWith("⚠ ยอดไม่ตรงประเภท");
  if (row && voucher && (flagged(voucher.descriptionResult) || issues.every(aboutAmount)))
    return { errorType: voucherErrorTypeFor(voucher), detail: [voucher.summary, ...issues.filter((text) => !isSlipCheck(text))].join(" • ") };
  if (row) return { errorType: errorTypeFor(row), detail: issues.join(" • ") || row.issueText };
  if (voucher) return { errorType: voucherErrorTypeFor(voucher), detail: voucher.summary };
  return { errorType: payments.some((r) => r.w === hawb) ? "อื่นๆ" : "", detail: "" };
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
    if (r.duplicateCheck.startsWith("⚠ พบ HAWB ซ้ำ")) {
      if (seen.has(r.w)) return;
      seen.add(r.w);
      main.push(`${who} : ${r.duplicateCheck.slice(2)} ในไฟล์ Excel${r.voucherMatch.startsWith("✗") ? " และไม่พบใบ Expenses Voucher" : ""}`);
    } else if (r.voucherMatch.startsWith("✗"))
      main.push(`HAWB ${row.hawbRaw}${row.consignee.trim() ? ` (${row.consignee})` : ""} ยอด ${money(-(row.costAmount ?? 0))} : มีในไฟล์ Excel แต่ไม่พบใบ Expenses Voucher`);
  });
  voucherResults.forEach((v, i) => {
    // ช่องที่ผู้ตรวจยังไม่ได้กรอก และเลขท้ายที่ยังไม่ชัด เป็นงานของผู้ตรวจ ไม่ใช่ของทีม Consol
    const own = new Set([v.missingResult, v.hawbResult.startsWith("⚠ เลขท้าย") ? v.hawbResult : ""].map((text) => text.slice(2)));
    const issues = flagged(v.summary) ? v.summary.slice(2).split(" • ").filter((text) => !own.has(text)) : [];
    if (!issues.length) return;
    const c = vouchers[i].consigneeInput.trim();
    main.push(`HAWB ${v.expandedHawb}${c ? ` (${c})` : ""} : ${issues.join(" • ")}${v.suggestion.startsWith("อาจหมายถึง") ? ` → ${v.suggestion}` : ""}`);
  });

  const other: string[] = [];
  const otherSeen = new Set<string>();
  results.forEach((r, i) => {
    if (r.status !== "ตรวจ") return;
    const rest = r.issueText.split(" • ").filter((t) => !t.startsWith("✗ ไม่พบ HAWB ในเอกสารอีกชุด") && !t.startsWith("⚠ พบ HAWB ซ้ำ") && !isSlipCheck(t) && !isPaperCheck(t));
    const key = `${r.w}|${rest.join()}`;
    if (!rest.length || otherSeen.has(key)) return;
    otherSeen.add(key);
    other.push(`แถว ${sheetRow(payments, i)} HAWB ${payments[i].hawbRaw || "(ว่าง)"} : ${rest.map((t) => t.slice(2)).join(", ")}`);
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
