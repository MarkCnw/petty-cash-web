import { DEFAULT_SETTINGS } from "@/lib/settings";
import type { PaymentRow, Settings, VoucherRow } from "@/lib/types";
import { validate } from "@/lib/validator";

/** Description ที่เข้ากับยอด (แถวตัวอย่างที่ไม่ได้ทดสอบ Description ต้องไม่ติดกฎหมวด) */
const FITTING: Record<string, string> = { 150: "OT", 321: "DG", 350: "Customs+OT", 400: "Customs+OT", 521: "Customs+DG" };

export function pay(hawbRaw: string, jobRaw: string, costAmount: number | null, extra: Partial<PaymentRow> = {}): PaymentRow {
  return {
    date: "01/12/2026", payTo: "", description: FITTING[-(costAmount ?? 0)] ?? "Customs", consignee: "ALPHA CO.,LTD.", hawbRaw, jobRaw,
    flightNo: "", consolNo: "", costAmount, inputVat: null, wht: null, netPaid: costAmount, ...extra,
  };
}

export const voucher = (
  hawbInput: string, consigneeInput = "", costAmountInput: number | null = null, jobInput = "",
): VoucherRow => ({ hawbInput, consigneeInput, costAmountInput, jobInput });

/** แถวที่ถูกต้องทุกข้อ */
export const good = (n: string, cost = -200, extra: Partial<PaymentRow> = {}) =>
  pay("BKKA26" + n, "SBKKA" + n, cost, extra);

export const run = (payments: PaymentRow[], vouchers: VoucherRow[] = [], settings: Partial<Settings> = {}) =>
  validate(payments, vouchers, { ...DEFAULT_SETTINGS, ...settings });
