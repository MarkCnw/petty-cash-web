import { describe, expect, it } from "vitest";
import { duplicateDiffText, duplicateInfo, otherRowsText } from "@/lib/hawb-duplicates";
import { pay } from "./helpers";

describe("อธิบายแถวที่ HAWB ซ้ำ", () => {
  // เคสจากไฟล์จริง: MAWB เดียวกัน 2 แถว คนละ Job #
  const payments = [
    pay("S2600000021", "B01000021", -200, { description: "Customs", consignee: "EPSILON" }),
    pay("217-90000002", "SBKKA000201", -200, { description: "Customs", consignee: "OMICRON" }),
    pay("217-90000002", "SBKKA000202", -200, { description: "Customs", consignee: "OMICRON" }),
    pay("BKKA26000009", "SBKKA000009", -200, { description: "Customs" }),
    pay("BKKA26000009", "SBKKA000009", -200, { description: "Customs" }),
    pay("BKKA26000009", "SBKKA000009", -521, { description: "Customs+DG" }),
  ];

  it("บอกว่าซ้ำกับแถวไหน และต่างกันตรงไหน", () => {
    const info = duplicateInfo([1, 2], 1, payments);
    expect(info.others).toEqual([7]);
    expect(info.diffs).toEqual(["Job #"]);
    expect(duplicateDiffText(info)).toBe("Job # ต่างกัน");
    expect(duplicateInfo([1, 2], 2, payments).others).toEqual([6]);
  });

  it("เหมือนกันทุกช่อง = ลงซ้ำ, ถ้ามีแถวที่ยอดต่างก็บอกด้วย", () => {
    expect(duplicateDiffText(duplicateInfo([3, 4], 3, payments))).toBe("เหมือนกันทุกช่อง (ลงซ้ำ)");
    const three = duplicateInfo([3, 4, 5], 3, payments);
    expect(three.others).toEqual([9, 10]);
    expect(duplicateDiffText(three)).toBe("ยอดเงิน, Description ต่างกัน");
  });

  it("ใช้เลขแถวจริงในไฟล์ Excel (หัวตารางแถว 7 → ข้อมูลเริ่มแถว 8)", () => {
    const fromFile = payments.map((p, i) => ({ ...p, sheetRow: 8 + i }));
    expect(duplicateInfo([1, 2], 1, fromFile).others).toEqual([10]);
    expect(duplicateInfo([3, 4, 5], 5, fromFile).others).toEqual([11, 12]);
  });

  it("เลขแถวยาวเกิน 3 แถวย่อเป็น +N", () => {
    expect(otherRowsText([7])).toBe("แถว 7");
    expect(otherRowsText([7, 8, 9, 10, 11])).toBe("แถว 7, 8, 9 +2");
  });
});
