/** เทียบกับค่าที่ Microsoft Excel คำนวณจากสูตรในแม่แบบจริง (สร้างด้วย scripts/make_golden.py) */
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { summarize } from "@/lib/summary";
import type { PaymentRow, VoucherRow } from "@/lib/types";
import { validate } from "@/lib/validator";
import mixed from "./fixtures/excel-golden.json";
import tidy from "./fixtures/excel-golden-tidy.json";

function differences(expected: Record<string, unknown>[], actual: object[]) {
  return expected.flatMap((row, i) =>
    Object.entries(row)
      .filter(([key, value]) => (actual[i] as Record<string, unknown>)[key] !== value)
      .map(([key, value]) => `แถว ${i + 5} ${key}: Excel=${JSON.stringify(value)} โค้ด=${JSON.stringify((actual[i] as Record<string, unknown>)[key])}`),
  );
}

describe.each([["ข้อมูลผิดปนกัน", mixed], ["ข้อมูลถูกเป็นส่วนใหญ่", tidy]])("ตรงกับ Excel: %s", (_, golden) => {
  const payments = golden.payments as PaymentRow[];
  const vouchers = golden.vouchers as VoucherRow[];
  const result = validate(payments, vouchers, { ...DEFAULT_SETTINGS, companyAliases: golden.aliases, descriptionRates: false, hawbLeadingZero: false, extraChecks: false });

  it("Payment List ทุกช่อง", () => {
    expect(differences(golden.expected.payments, result.payments)).toEqual([]);
  });
  it("Voucher Check ทุกช่อง", () => {
    expect(differences(golden.expected.vouchers, result.vouchers)).toEqual([]);
  });
  it("สรุปผล", () => {
    const s = summarize(payments, result.payments, vouchers, result.vouchers);
    const c = s.categories.map((x) => x.count);
    expect({
      B4: s.expenseCount, B5: s.expenseTotal, B6: s.okCount, B7: s.checkCount,
      B8: c[0], B9: c[1], B10: c[2], B11: c[3], B12: c[4], B13: c[5], B14: c[6],
      B24: s.voucherCount, B25: s.voucherTotal, B26: s.voucherMatched,
      B27: c[7], B28: c[8], B29: c[9], B30: c[10], B32: s.difference,
    }).toEqual(golden.expected.summary);
  });
});
