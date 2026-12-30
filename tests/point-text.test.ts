import { describe, expect, it } from "vitest";
import { paymentTags } from "@/components/common";
import { pointText } from "@/lib/point-text";
import type { PaymentResult } from "@/lib/types";

describe("คำเตือนในหน้า Voucher Check", () => {
  it.each([
    ["⚠ ยอดไม่ตรงประเภท (Customs ควรเป็น 200.00)", "ยอดต่างจากอัตรา Customs ปกติ (200.00)"],
    ["⚠ ยอดไม่ตรงประเภท (Customs+OT ควรเป็น 400.00 หรือ 350.00)", "ยอดต่างจากอัตรา Customs+OT ปกติ (400.00 หรือ 350.00)"],
    ["⚠ ไม่มี Job #", "ไฟล์ไม่ได้กรอก Job #"],
    ["✗ HAWB ไม่ตรงกับ Job # …075001 ≠ …075002", "ในไฟล์ เลขท้าย HAWB (…075001) กับ Job # (…075002) ไม่ตรงกัน"],
    ["✗ HAWB ต้องขึ้นต้นด้วย BKKA260", "ตัวขึ้นต้นของ HAWB ในไฟล์ต่างจากปกติ (BKKA260)"],
    ["⚠ HAWB ขึ้นต้นไม่ตรงแบบที่รู้จัก", "ตัวขึ้นต้นของ HAWB ในไฟล์ต่างจากที่ใช้อยู่"],
    ["⚠ HAWB เป็นตัวเลขล้วน 8 หลัก (MAWB ต้องมี 11 หลัก)", "HAWB ในไฟล์มีแต่ตัวเลข 8 หลัก (MAWB ปกติมี 11 หลัก)"],
  ])("%s", (from, to) => expect(pointText(from)).toBe(to));

  it("ไม่มีคำสั่งแบบ ต้อง", () => {
    for (const text of ["⚠ Description ไม่ใช่ Customs / OT / DG (ในไฟล์: PPL)", "⚠ BKKA แต่ Job # ไม่ใช่ SBKKA", "⚠ เลข MAWB พิมพ์ผิด (1234567890_ ต้องลงท้ายด้วย 5)", "⚠ ยอดเงินเป็นบวกทั้งที่มี HAWB (รายจ่ายต้องติดลบ)"]) {
      expect(pointText(text)).not.toContain("ต้อง");
    }
  });
  it("ข้อความที่ไม่มีในรายการ ตัดแค่เครื่องหมายข้างหน้า", () => {
    expect(pointText("⚠ นับใบเสร็จให้ครบ 2 ใบ (Customs 200×2)")).toBe("นับใบเสร็จให้ครบ 2 ใบ (Customs 200×2)");
  });
});

describe("ป้ายสาเหตุในหน้า Payment List", () => {
  it("ใช้คำว่าต่างจากปกติ ไม่ใช้ ผิด หรือ ไม่รู้จัก", () => {
    const tags = paymentTags({
      hawbFormat: "✗ HAWB ต้องขึ้นต้นด้วย BKKA260", jobFormat: "⚠ Job # รูปแบบไม่รู้จัก", hawbJobMatch: "✓", conflictCheck: "✓", duplicateCheck: "✓",
      descriptionCheck: "⚠ Description ไม่ใช่ Customs / OT / DG (ในไฟล์: PPL)", amountCheck: "⚠ ยอดไม่ตรงประเภท (Customs ควรเป็น 200.00)",
      voucherMatch: "✓", balanceCheck: "✗ ไม่ต่อเนื่อง (ควรเป็น 500.00)", rowCheck: "", paperCheck: "",
    } as PaymentResult);
    expect(tags.map((t) => t.label)).toEqual(["HAWB ต่างจากปกติ", "Job # ต่างจากปกติ", "Description ต่างจากปกติ", "ยอดต่างจากอัตรา", "ยอดคงเหลือไม่ต่อเนื่อง"]);
    for (const tag of tags) expect(tag.text).not.toMatch(/ต้อง|ควรเป็น|ไม่รู้จัก|✗|⚠/);
  });
});
