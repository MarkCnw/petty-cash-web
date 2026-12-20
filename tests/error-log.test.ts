import { describe, expect, it } from "vitest";
import { consolEmail, errorTypeFor, parseAmount } from "@/lib/error-log";
import { good, pay, run, voucher } from "./helpers";

describe("Error Log helpers", () => {
  it("เลือกประเภทจากปัญหาแรก", () => {
    const { payments } = run([pay("BKKA2600001", "SBKKA000001", -200), good("000002", -999), good("000003"), good("000003")], [voucher("000002"), voucher("000003")]);
    expect(payments.map(errorTypeFor)).toEqual(["HAWB ผิด", "ยอดเงินผิด", "HAWB ซ้ำ", "HAWB ซ้ำ"]);
  });
  it("ข้อความอีเมลตามคอลัมน์บรรทัดอีเมลในแม่แบบ", () => {
    const rows = [good("000001"), good("000001"), good("000002", -321), pay("BKKA26000003", "SBKKA000009", -200)];
    const vouchers = [voucher("000003"), voucher("999999", "ALPHA", 321)];
    const r = run(rows, vouchers);
    expect(consolEmail(rows, r.payments, vouchers, r.vouchers)).toBe([
      "เรียนทีม Consol", "", "รบกวนตรวจสอบและแก้ไขรายการ Petty Cash ดังนี้", "",
      "1. HAWB BKKA26000001 (ALPHA CO.,LTD.) : พบ HAWB ซ้ำ 2 แถว ในไฟล์ Excel และไม่พบใบ Expenses Voucher",
      "2. HAWB BKKA26000002 (ALPHA CO.,LTD.) ยอด 321.00 : มีในไฟล์ Excel แต่ไม่พบใบ Expenses Voucher",
      "3. HAWB BKKA26999999 (ALPHA) : ไม่พบ HAWB ในเอกสารอีกชุด → อาจหมายถึง BKKA26000002",
      "", "รูปแบบข้อมูลที่ควรตรวจเพิ่ม",
      "1. แถว 8 HAWB BKKA26000003 : HAWB ไม่ตรงกับ Job # …000003 ≠ …000009",
      "", "ขอบคุณค่ะ",
    ].join("\n"));
  });
  it("ไม่มีปัญหา = ข้อความว่าง", () => {
    const rows = [good("000001")], vouchers = [voucher("000001", "ALPHA", 200)];
    const r = run(rows, vouchers);
    expect(consolEmail(rows, r.payments, vouchers, r.vouchers)).toBe("");
  });
  it("อ่านยอดเงินที่กรอก", () => {
    expect([parseAmount("1,200.50"), parseAmount("200+121"), parseAmount(""), parseAmount("2x"), parseAmount("200+")]).toEqual([1200.5, 321, null, null, null]);
  });
});
