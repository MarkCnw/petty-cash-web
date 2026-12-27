import { describe, expect, it } from "vitest";
import { manualHawbLabel } from "@/lib/hawb-kinds";
import { pay, run, voucher } from "./helpers";

// เลข HAWB ที่พบจริงในไฟล์ Consol คู่กับ Job # แบบ B0 / SBKKA
const REAL_CODES: [string, string, string][] = [
  ["KTH2612345", "B01234561", "HAWB ต่างประเทศ (KTH)"],
  ["ABKK2601234", "SBKKA001234", "HAWB รหัสเฉพาะ (ABKK)"],
  ["K6123456", "B01234562", "HAWB รหัสเฉพาะ (K6/K7)"],
  ["K7-998877", "B01234563", "HAWB รหัสเฉพาะ (K6/K7)"],
  ["HIF0012345", "SBKKA012345", "HAWB ต่างประเทศ (HIF)"],
  ["TS1234567", "B01234564", "HAWB ต่างประเทศ (TS)"],
  ["BKCDGP26001", "B01234565", "HAWB รหัสเฉพาะ (BKCDGP)"],
  ["MJBKA2600123", "SBKKA600123", "HAWB รหัสเฉพาะ (MJBKA)"],
];

describe("เลข HAWB ต่างประเทศ / รหัสเฉพาะ", () => {
  const rows = REAL_CODES.map(([h, j]) => pay(h, j, -200));
  const { payments } = run(rows, REAL_CODES.map(([h]) => voucher(h, "ALPHA", 200)));

  it("เป็นกลุ่ม ตรวจเอง (–) ไม่มี ✗ และผ่าน OK เมื่อข้อมูลอื่นครบ", () => {
    for (const r of payments) {
      expect([r.hawbType, r.hawbFormat, r.hawbJobMatch], r.w).toEqual(["อื่นๆ", "– ตรวจเอง", "– ไม่มีกฎจับคู่ (ตรวจเอง)"]);
      expect(r.issueText.includes("✗"), r.w).toBe(false);
      expect(r.status, r.w).toBe("OK");
    }
  });
  it("มีป้ายอธิบายใน UI", () => {
    expect(payments.map((r) => manualHawbLabel(r.w, r.hawbType))).toEqual(REAL_CODES.map(([, , label]) => label));
  });
  it("เลขที่ระบบตรวจรูปแบบได้ไม่มีป้าย และ BKK กับรูปแบบไม่รู้จักมีป้ายทั่วไป", () => {
    expect(manualHawbLabel("BKKA26075877", "BKKA")).toBeNull();
    expect(manualHawbLabel("21790000002", "MAWB")).toBeNull();
    expect(manualHawbLabel("BKK12345678", "BKK")).toBe("HAWB แบบ BKK (ไม่มี A)");
    expect(manualHawbLabel("ZZ99", "อื่นๆ")).toBe("HAWB รูปแบบอื่น");
  });
});
