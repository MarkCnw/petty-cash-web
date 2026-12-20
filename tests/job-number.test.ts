/** Job # ตามไฟล์จริงและใบ Voucher จริง — ยึดสูตร Excel เดิม (ไม่มีกฎใหม่) */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { buildExport } from "@/lib/exporter";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { good, pay, run, voucher } from "./helpers";

describe("กฎ Job # เดิมของ Excel ยังเหมือนเดิม", () => {
  it.each([
    ["SBKKA075877", "✓"],
    ["SBKKA07587", "✗ Job # ผิด (ยาว 10 ตัว)"],
    ["B01234567", "✓ (แบบ B0)"],
    ["B0123456", "✗ Job # B0 ผิด (ยาว 8 ตัว)"],
  ])("%s → %s", (job, expected) => {
    expect(run([pay("BKKA26075877", job, -200)]).payments[0].jobFormat).toBe(expected);
  });
  it("จับคู่ 6 หลักท้าย BKKA ↔ SBKKA และเตือน Job # เดียวกัน HAWB ต่างกัน", () => {
    expect(run([pay("BKKA26075877", "SBKKA075878", -200)]).payments[0].hawbJobMatch).toMatch(/^✗ HAWB ไม่ตรงกับ Job #/);
    expect(run([good("000001"), pay("BKKA26000002", "SBKKA000001", -200)]).payments[0].conflictCheck).toBe("⚠ Job # เดียวกัน HAWB ต่างกัน");
  });
});

describe("SBKK + 6 หลัก (10 ตัว) ที่พบในไฟล์จริง: เตือนให้ตรวจด้วยตา ไม่ใช่ ✗", () => {
  it("คู่กับ HAWB แบบ BKKA", () => {
    const r = run([pay("BKKA26000096", "SBKK000096", -200)], [voucher("000096")]).payments[0];
    expect([r.jobFormat, r.hawbJobMatch]).toEqual(["⚠ Job # รูปแบบไม่รู้จัก", "⚠ BKKA แต่ Job # ไม่ใช่ SBKKA"]);
    expect(r.issueText.includes("✗")).toBe(false);
  });
  it("คู่กับ HAWB ต่างประเทศ", () => {
    const r = run([pay("KTH2600096", "SBKK000096", -200)], [voucher("KTH2600096")]).payments[0];
    expect([r.jobFormat, r.hawbJobMatch, r.issueText.includes("✗")]).toEqual(["⚠ Job # รูปแบบไม่รู้จัก", "– ไม่มีกฎจับคู่ (ตรวจเอง)", false]);
  });
});

describe("Job # จากใบ Voucher (คอลัมน์ N) ไม่บังคับ", () => {
  const rows = [good("076129", -521), pay("BKKA26000096", "SBKK000096", -200)];
  it("เว้นว่าง: ไม่ตรวจ Job และเทียบยอดรวมทั้ง HAWB", () => {
    const v = run(rows, [voucher("076129", "", 521)]).vouchers[0];
    expect([v.expandedJob, v.jobResult, v.summary]).toEqual(["", "", "✓ ตรงทั้งหมด"]);
  });
  it("พิมพ์ 6 หลักล้วน → SBKKA + 6 หลัก", () => {
    const v = run(rows, [voucher("076129", "", 521, "076129")]).vouchers[0];
    expect([v.expandedJob, v.jobResult]).toEqual(["SBKKA076129", "✓"]);
  });
  it("พิมพ์เต็มใช้ตามที่พิมพ์ (SBKKA / B0 / SBKK)", () => {
    expect(run(rows, [voucher("076129", "", 521, "sbkka-076129")]).vouchers[0].expandedJob).toBe("SBKKA076129");
    expect(run([pay("S2601234567", "B01234567", -200)], [voucher("S2601234567", "", 200, "B01234567")]).vouchers[0].jobResult).toBe("✓");
    const sbkk = run(rows, [voucher("000096", "", 200, "SBKK000096")]).vouchers[0];
    expect([sbkk.expandedJob, sbkk.jobResult]).toEqual(["SBKK000096", "✓"]);
  });
  it("SBKK พิมพ์แค่ 6 หลัก → ขยายเป็น SBKKA ตามสูตร Excel จึงไม่ตรง", () => {
    const v = run(rows, [voucher("000096", "", 200, "000096")]).vouchers[0];
    expect([v.expandedJob, v.jobResult]).toEqual(["SBKKA000096", "✗ Job # ไม่ตรงกัน (Excel: SBKK000096)"]);
  });
});

describe("Export: Job # เป็นข้อความเสมอ คงเลข 0 นำหน้า", () => {
  it("Payment List!F และ Voucher Check!N (เฉพาะแถวที่กรอก)", () => {
    const template = new Uint8Array(readFileSync("public/templates/PettyCash_Checker_Pro.xlsx"));
    const out = XLSX.read(buildExport(template, {
      payments: [pay("BKKA26000096", "SBKK000096", -200), pay("S2601234567", "B01234567", -200), pay("K6123456", "007123", -200)],
      vouchers: [voucher("000096", "", 200, "SBKK000096"), voucher("S2601234567", "", 200, ""), voucher("K6123456", "", 200, "007123")],
      errorLog: [], settings: DEFAULT_SETTINGS,
    }), { type: "array" });
    const pl = out.Sheets["Payment List"], vc = out.Sheets["Voucher Check"];
    expect([pl.F5, pl.F6, pl.F7].map((c) => [c?.t, c?.v])).toEqual([["s", "SBKK000096"], ["s", "B01234567"], ["s", "007123"]]);
    expect([vc.N5, vc.N6, vc.N7].map((c) => [c?.t, c?.v])).toEqual([["s", "SBKK000096"], [undefined, undefined], ["s", "007123"]]);
  }, 60_000);
});
