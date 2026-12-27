import { describe, expect, it } from "vitest";
import { autoIssue, waitDays } from "@/lib/error-log";
import { ERROR_TYPES } from "@/lib/settings";
import { summarize } from "@/lib/summary";
import { good, pay, run, voucher } from "./helpers";

const check = (rows: ReturnType<typeof good>[], v: ReturnType<typeof voucher>) => run(rows, [v]).vouchers[0];

describe("Voucher Check", () => {
  it("ขยาย 6 หลักจาก Payment List ก่อน แล้วจึงเติม prefix", () => {
    const rows = [pay("BKKA25000001", "SBKKA000001", -200)];
    expect(check(rows, voucher("000001")).expandedHawb).toBe("BKKA25000001");
    expect(check(rows, voucher("000002")).expandedHawb).toBe("BKKA26000002");
    expect(check(rows, voucher("000001", "", null, "000001")).expandedJob).toBe("SBKKA000001");
  });
  it("รวมยอดหลายบรรทัดของ HAWB เดียว", () => {
    const rows = [good("000001", -200), good("000001", -321)];
    const r = check(rows, voucher("000001", "Alpha", 521));
    expect([r.excelAmount, r.costResult, r.summary]).toEqual([521, "✓", "✓ ตรงทั้งหมด"]);
  });
  it("ยอดขาด / เกิน", () => {
    expect(check([good("000001")], voucher("000001", "", 250)).costResult).toBe("✗ Cost Amount ไม่ตรงกัน (Excel ขาด 50.00)");
    expect(check([good("000001")], voucher("000001", "", 150)).costResult).toBe("✗ Cost Amount ไม่ตรงกัน (Excel เกิน 50.00)");
  });
  it("Consignee ตรง / ใกล้เคียง / ไม่ตรง", () => {
    expect(check([good("000001")], voucher("000001", "alpha ltd.")).consigneeResult).toBe("✓");
    expect(check([good("000001")], voucher("000001", "ALP")).consigneeResult).toBe("⚠ Consignee ใกล้เคียง ดูอีกที");
    expect(check([good("000001")], voucher("000001", "BETA")).consigneeResult).toBe("✗ Consignee ไม่ตรงกัน (ใบ BETA / Excel ALPHA CO.,LTD.)");
  });
  it("กรอกซ้ำ", () => {
    const r = run([good("000001")], [voucher("000001"), voucher("BKKA26000001")]).vouchers;
    expect(r.map((v) => v.hawbResult)).toEqual(["⚠ พบ HAWB ซ้ำ", "⚠ พบ HAWB ซ้ำ"]);
  });
  it("Job # ไม่ตรง / ไม่พบ / เป็นของ HAWB อื่น", () => {
    expect(check([good("000001")], voucher("000001", "", null, "000009")).jobResult).toBe("✗ Job # ไม่ตรงกัน (Excel: SBKKA000001)");
    expect(check([good("000001")], voucher("000002", "", null, "000001")).jobResult).toBe("⚠ HAWB ไม่ตรงกัน (Job # นี้ใน Excel เป็น HAWB BKKA26000001)");
    expect(check([good("000001")], voucher("000002", "", null, "000009")).jobResult).toBe("✗ ไม่พบ Job # ใน Excel");
  });
  it("แนะนำ HAWB จากบริษัทและยอดก่อน แล้วจากบริษัทอย่างเดียว", () => {
    const rows = [good("000001", -200), good("000002", -321)];
    expect(check(rows, voucher("999999", "ALPHA", 321)).suggestion).toBe("อาจหมายถึง BKKA26000002");
    expect(check(rows, voucher("999999", "ALPHA", 800)).suggestion).toBe("บริษัทนี้มี HAWB ที่ยังไม่มีใบ: BKKA26000001 (+1)");
    expect(check(rows, voucher("999999", "BETA")).suggestion).toBe("ไม่พบรายการใกล้เคียงใน Excel");
    expect(check(rows, voucher("999999")).suggestion).toBe("กรอก CONSIGNEE เพื่อค้นหา");
  });
});

describe("สรุปผล", () => {
  const summary = (rows: ReturnType<typeof good>[], v: ReturnType<typeof voucher>[]) => {
    const r = run(rows, v);
    return summarize(rows, r.payments, v, r.vouchers);
  };
  it("ผ่านทั้งชุด", () => {
    const s = summary([good("000001")], [voucher("000001", "ALPHA", 200)]);
    expect([s.state, s.coverage, s.difference]).toEqual(["pass", 1, 0]);
  });
  it("มี 13 หมวดกราฟ และ 11 ประเภทใน Error Log", () => {
    const s = summary([good("000001", -999)], [voucher("999999", "X", 1)]);
    expect(s.categories).toHaveLength(13);
    expect(ERROR_TYPES).toHaveLength(11);
    expect(s.topIssues.map((c) => c.count)).toEqual([...s.categories.map((c) => c.count)].sort((a, b) => b - a));
    expect(s.state).toBe("check");
  });
  it("ยังไม่มีข้อมูล", () => {
    expect(summary([], []).state).toBe("empty");
  });
});

describe("Error Log", () => {
  it("จำนวนวันที่รอ", () => {
    expect(waitDays("2026-12-01", "2026-12-04")).toBe(3);
    expect(waitDays("2026-12-01", "")).toBeNull();
  });
  it("ดึงปัญหาอัตโนมัติ", () => {
    const { payments } = run([good("000001", -999)], [voucher("000001")]);
    expect(autoIssue("bkka26-000001", payments)).toBe("⚠ ยอดไม่ตรงประเภท (Customs ควรเป็น 200.00)");
    expect(autoIssue("nope", payments)).toBe("ไม่พบ HAWB นี้ใน Payment List");
  });
});
