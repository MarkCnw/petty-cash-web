/** ตัวเลขชีต "สรุปผล" และ Dashboard */
import { isFlag, sameAmount } from "./normalize";
import type { PaymentResult, PaymentRow, VoucherResult, VoucherRow } from "./types";

export interface Category {
  label: string;
  count: number;
}

export function summarize(
  payments: PaymentRow[],
  results: PaymentResult[],
  vouchers: VoucherRow[],
  voucherResults: VoucherResult[],
) {
  const count = (pick: (r: PaymentResult) => string) => results.filter((r) => isFlag(pick(r))).length;
  const vcount = (pick: (r: VoucherResult) => string) => voucherResults.filter((r) => pick(r).startsWith("✗")).length;

  const costs = payments.map((p) => p.costAmount ?? 0).filter((c) => c < 0);
  const expenseCount = costs.length;
  const expenseTotal = -costs.reduce((a, b) => a + b, 0) + 0;
  const okCount = results.filter((r) => r.status === "OK").length;
  const checkCount = results.filter((r) => r.status === "ตรวจ").length;
  const voucherCount = voucherResults.filter((r) => r.expandedHawb).length;
  const voucherTotal = vouchers.reduce((sum, v) => sum + (v.costAmountInput ?? 0), 0);
  const voucherMatched = voucherResults.filter((r) => r.summary.startsWith("✓")).length;
  const difference = expenseTotal - voucherTotal;
  const covered = results.filter((r) => r.voucherMatch.startsWith("✓")).length;

  // 11 หมวดแรก ลำดับเดียวกับ Dashboard!S46:S56 แล้วต่อด้วยหมวด Description ที่เพิ่มจากงานจริง
  const categories: Category[] = [
    { label: "HAWB ผิดรูปแบบ / ไม่มี", count: count((r) => r.hawbFormat) },
    { label: "Job # ผิดรูปแบบ / ไม่มี", count: count((r) => r.jobFormat) },
    { label: "HAWB ไม่ตรงกับ Job #", count: count((r) => r.hawbJobMatch) },
    { label: "Job # / HAWB ขัดแย้ง", count: count((r) => r.conflictCheck) },
    { label: "ลงรายการซ้ำ", count: count((r) => r.duplicateCheck) },
    { label: "ยอดไม่มาตรฐาน", count: count((r) => r.amountCheck) },
    { label: "ไม่พบใบ Voucher", count: count((r) => r.voucherMatch) },
    { label: "ใบ Voucher: ไม่พบ HAWB ใน Excel", count: vcount((r) => r.hawbResult) },
    { label: "ใบ Voucher: ชื่อบริษัทไม่ตรง", count: vcount((r) => r.consigneeResult) },
    { label: "ใบ Voucher: ยอดเงินไม่ตรง", count: vcount((r) => r.costResult) },
    { label: "ใบ Voucher: Job # ไม่ตรง", count: vcount((r) => r.jobResult) },
    { label: "Description ผิด / ไม่มี", count: count((r) => r.descriptionCheck) },
    { label: "ใบ Voucher: Description ไม่ตรง", count: vcount((r) => r.descriptionResult) },
  ];
  // หมวดของกฎเพิ่ม: แสดงเฉพาะเมื่อพบ
  const rowIssues = count((r) => r.rowCheck);
  if (rowIssues) categories.push({ label: "ชื่อบริษัท / วันที่ในแถว", count: rowIssues });
  // ใบที่ไม่ตรงซึ่งแถวในไฟล์ถูกนับเป็น "ต้องตรวจ" แล้ว ไม่นับซ้ำ
  const flaggedHawbs = new Set(results.filter((r) => r.status === "ตรวจ").map((r) => r.w));
  const voucherOnly = voucherResults.filter((v) => v.expandedHawb && !v.summary.startsWith("✓") && !flaggedHawbs.has(v.expandedHawb)).length;

  const state: "empty" | "pass" | "check" =
    expenseCount === 0 && checkCount === 0
      ? "empty"
      : checkCount === 0 && voucherCount > 0 && voucherCount === voucherMatched && sameAmount(difference, 0)
        ? "pass"
        : "check";

  return {
    expenseCount, expenseTotal, okCount, checkCount, voucherCount, voucherTotal, voucherMatched, difference,
    coverage: expenseCount === 0 ? 0 : Math.min(1, covered / expenseCount),
    state,
    pendingCount: checkCount + voucherOnly,
    categories,
    // เรียงมากไปน้อย จำนวนเท่ากันคงลำดับเดิม (sort ของ JS เสถียร)
    topIssues: [...categories].sort((a, b) => b.count - a.count),
  };
}
