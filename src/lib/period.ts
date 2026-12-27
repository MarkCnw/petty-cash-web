/** งวด: สรุปตัวเลขตอนปิดงวด และดูว่าใบ Voucher ที่ค้างอยู่เป็นของงวดเก่าหรือไม่ */
import { normCode } from "./normalize";
import { summarize } from "./summary";
import type { PaymentRow, PeriodSummary, Settings, VoucherRow } from "./types";
import { validate } from "./validator";

export function periodSummary(
  payments: PaymentRow[],
  vouchers: VoucherRow[],
  settings: Settings,
  name: string,
  history: readonly PeriodSummary[] = [],
  closedAt = new Date(),
): PeriodSummary {
  const results = validate(payments, vouchers, settings, history);
  const claims = results.payments.flatMap((r, i): NonNullable<PeriodSummary["claims"]> => {
    const cost = payments[i].costAmount ?? 0;
    return cost < 0 && r.voucherMatch.startsWith("✓") ? [[r.w, r.x, -cost, payments[i].description.trim()]] : [];
  });
  const s = summarize(payments, results.payments, vouchers, results.vouchers);
  return {
    closedAt: closedAt.toISOString(),
    name,
    rows: s.okCount + s.checkCount,
    flagged: s.checkCount,
    vouchers: s.voucherCount,
    vouchersBad: s.voucherCount - s.voucherMatched,
    expenseTotal: s.expenseTotal,
    difference: s.difference,
    claims,
  };
}

/** เก็บรายการที่เบิกแล้วไว้เทียบแค่ 24 งวดล่าสุด (ตัวเลขสรุปอยู่ครบทุกงวด) */
const CLAIM_PERIODS = 24;
export const addPeriod = (history: readonly PeriodSummary[], period: PeriodSummary): PeriodSummary[] =>
  [...history, period].map((h, i, all) => (h.claims && i < all.length - CLAIM_PERIODS ? { ...h, claims: undefined } : h));

export interface ImportDiff {
  /** HAWB ที่มีในไฟล์เดิมแต่หายไปจากไฟล์ใหม่ */
  gone: string[];
  added: string[];
  changed: string[];
}

/** ไฟล์งวดเดิมที่ทีม Consol ส่งแก้มา ต่างจากไฟล์เดิมตรงไหน (คนละงวดกัน = null) */
export function importDiff(before: readonly PaymentRow[], after: readonly PaymentRow[]): ImportDiff | null {
  const index = (rows: readonly PaymentRow[]) => {
    const map = new Map<string, string>();
    for (const r of rows) {
      const w = normCode(r.hawbRaw);
      if (w) map.set(w, (map.get(w) ?? "") + JSON.stringify([normCode(r.jobRaw), r.costAmount, r.description.trim().toUpperCase(), r.consignee.trim().toUpperCase()]));
    }
    return map;
  };
  const old = index(before), now = index(after);
  const gone = [...old.keys()].filter((w) => !now.has(w));
  if (!old.size || gone.length * 2 > old.size) return null;
  return { gone, added: [...now.keys()].filter((w) => !old.has(w)), changed: [...now].filter(([w, row]) => old.has(w) && old.get(w) !== row).map(([w]) => w) };
}

/** จำนวนใบ Voucher ที่ HAWB ไม่อยู่ในแถวชุดใหม่ */
export function staleVoucherCount(rows: PaymentRow[], vouchers: VoucherRow[], settings: Settings): number {
  if (!vouchers.length) return 0;
  const results = validate(rows, vouchers, settings);
  const inFile = new Set(results.payments.map((p) => p.w).filter(Boolean));
  return results.vouchers.filter((v) => !inFile.has(v.expandedHawb)).length;
}

/** ส่วนใหญ่ของใบเดิมไม่อยู่ในไฟล์ใหม่ = น่าจะเป็นงวดใหม่ (ไฟล์งวดเดิมที่ Consol ส่งแก้มาจะไม่เข้าเงื่อนไข) */
export const looksLikeNewPeriod = (stale: number, total: number) => total > 0 && stale * 2 > total;
