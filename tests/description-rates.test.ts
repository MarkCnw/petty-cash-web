import { describe, expect, it } from "vitest";
import { expectedByDescription } from "@/lib/charges";
import { good, pay, run } from "./helpers";

const amount = (description: string, cost: number, descriptionRates?: boolean) =>
  run([good("075001", cost, { description })], [], descriptionRates === undefined ? {} : { descriptionRates }).payments[0].amountCheck;

describe("ยอดตาม Description", () => {
  it("Customs = 200, DG = 321, Customs+DG = 521", () => {
    expect(amount("Customs", -200)).toBe("✓");
    expect(amount("DG", -321)).toBe("✓");
    expect(amount("Customs+DG", -521)).toBe("✓");
    expect(amount(" customs + dg ", -521)).toBe("✓");
    expect(amount("DG+Customs", -521)).toBe("✓");
  });

  it("OT เป็นได้ทั้ง 200 และ 150 รวมกับหมวดอื่นตามไฟล์จริง", () => {
    expect(amount("Customs+OT", -400)).toBe("✓");
    expect(amount("Customs+OT", -350)).toBe("✓");
    expect(amount("Customs+OT+DG", -721)).toBe("✓");
    expect(amount("Customs+OT+DG", -671)).toBe("✓");
    expect(expectedByDescription("customs+ot+dg")).toEqual({ label: "Customs+OT+DG", amounts: [721, 671] });
  });

  it("ยอดไม่ตรงประเภทขึ้นเตือนพร้อมยอดที่ควรเป็น", () => {
    expect(amount("Customs", -521)).toBe("⚠ ยอดไม่ตรงประเภท (Customs ควรเป็น 200.00)");
    expect(amount("Customs+DG", -200)).toBe("⚠ ยอดไม่ตรงประเภท (Customs+DG ควรเป็น 521.00)");
    expect(amount("Customs+OT", -275)).toBe("⚠ ยอดไม่ตรงประเภท (Customs+OT ควรเป็น 400.00 หรือ 350.00)");
    expect(amount("Customs+DG", -400)).toBe("⚠ ยอดไม่ตรงประเภท (Customs+DG ควรเป็น 521.00)");
    expect(run([good("075001", -321, { description: "Customs" })]).payments[0].status).toBe("ตรวจ");
  });

  it("หมวดที่ไม่รู้จักหรือซ้ำ ตรวจตามอัตรามาตรฐาน", () => {
    expect(amount("Freight", -400)).toBe("✓");
    expect(amount("Customs+Freight", -275)).toBe("⚠ ยอดไม่มาตรฐาน");
    expect(expectedByDescription("Customs+Customs")).toBeNull();
    expect(expectedByDescription("")).toBeNull();
  });

  it("ปิดกฎแล้วกลับไปใช้อัตรามาตรฐานแบบสูตร Excel", () => {
    expect(amount("Customs", -321, false)).toBe("✓");
  });

  it("รายการรับเงินไม่ตรวจยอด", () => {
    expect(run([pay("", "", 20000)]).payments[0]).toMatchObject({ amountCheck: "– รายการรับเงิน", status: "OK" });
  });
});
