import { describe, expect, it } from "vitest";
import { expectedByDescription, manySlips, SLIP_KINDS, slipCost, slipCount, slipLabel, slipsFor, slipText, slipTotal, type Slips } from "@/lib/charges";
import { autoErrorLog, consolEmail, errorTypeFor } from "@/lib/error-log";
import type { VoucherRow } from "@/lib/types";
import { good, pay, run } from "./helpers";

const file = (description: string, cost: number) => good("075001", cost, { description });
const paper = (descriptionInput: string, costAmountInput: number): VoucherRow =>
  ({ hawbInput: "075001", consigneeInput: "ALPHA", costAmountInput, jobInput: "", descriptionInput });
const text = (description: string, amount: number) => { const s = slipsFor(description, amount); return s && slipText(s); };
const COUNT_800 = "⚠ นับใบเสร็จให้ครบ 4 ใบ (เช่น Customs 200×3 + OT 200×1)";

describe("คิดยอดจากใบเสร็จที่แนบ", () => {
  it("หลายใบเสร็จ: Customs 200, OT 200 / 150, DG 321", () => {
    expect(text("Customs", 600)).toBe("Customs 200×3");
    expect(text("OT", 300)).toBe("OT 150×2");
    expect(text("OT", 350)).toBe("OT 150×1 + OT 200×1");
    expect(text("DG", 642)).toBe("DG 321×2");
    expect(text("Customs+OT", 800)).toBe("Customs 200×3 + OT 200×1");
    expect(text("Customs+OT", 550)).toBe("Customs 200×2 + OT 150×1");
    expect(text("Customs+DG", 842)).toBe("Customs 200×1 + DG 321×2");
    expect(text("dg+ot+customs", 921)).toBe("Customs 200×2 + OT 200×1 + DG 321×1");
  });

  it("ยอดที่ไม่ลงตัวกับใบเสร็จ หรือหมวดที่ไม่รู้จัก = null", () => {
    for (const [d, a] of [["Customs", 350], ["Customs", 550], ["Customs", 521], ["OT", 250], ["DG", 400], ["Customs+OT", 200], ["Customs+OT", 450],
      ["Customs+DG", 200], ["Customs", 200.5], ["Customs", 0], ["PPL", 400], ["", 400]] as const) expect(slipsFor(d, a), `${d} ${a}`).toBeNull();
  });

  it("ครบทุกแบบที่รวมกันได้: ยอดจากใบเสร็จชุดใดก็ลงตัว และคืนยอดกับ Description เดิม", () => {
    for (let c = 0; c <= 4; c++) for (let d = 0; d <= 3; d++) for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) {
      const slips: Slips = [c, d, a, b];
      if (!slipCount(slips)) continue;
      const found = slipsFor(slipLabel(slips), slipTotal(slips));
      expect(found, slips.join()).not.toBeNull();
      expect([slipLabel(found!), slipTotal(found!)], slips.join()).toEqual([slipLabel(slips), slipTotal(slips)]);
    }
  });

  it("หมวดละใบตรงกับอัตราเดิม ไม่ต้องให้นับ", () => {
    for (const d of ["Customs", "OT", "DG", "Customs+OT", "Customs+DG", "OT+DG", "Customs+OT+DG"])
      for (const a of expectedByDescription(d)!.amounts) expect(manySlips(d, a), `${d} ${a}`).toBeNull();
    expect(slipCount(manySlips("Customs", 400)!)).toBe(2);
  });

  it("ช่องยอดในฟอร์มแยกตามหมวด", () => {
    expect(slipCost([3, 0, 0, 1])).toBe("600+200");
    expect(slipCost([1, 2, 1, 0])).toBe("200+150+642");
    expect(SLIP_KINDS.map((k) => k.amount)).toEqual([200, 321, 150, 200]);
  });
});

describe("ผลตรวจของแถวที่มีหลายใบเสร็จ", () => {
  it("Customs+OT 800 ไม่ใช่ยอดผิด แต่ให้นับใบเสร็จก่อน", () => {
    const [r] = run([file("Customs+OT", -800)]).payments;
    expect([r.descriptionCheck, r.amountCheck]).toEqual(["✓", COUNT_800]);
    expect(errorTypeFor(r)).toBe("ไม่มีใบ Voucher");
  });

  it("ใบกระดาษตรงทั้ง Description และยอดแล้ว แถวนี้ผ่าน", () => {
    for (const [d, a, n] of [["Customs+OT", 800, 4], ["DG", 642, 2], ["OT", 300, 2]] as const) {
      const r = run([file(d, -a)], [paper(d, a)]);
      expect([r.payments[0].amountCheck, r.payments[0].status, r.vouchers[0].summary]).toEqual([`✓ (ใบเสร็จ ${n} ใบ)`, "OK", "✓ ตรงทั้งหมด"]);
    }
  });

  it("ใบไม่ตรงกับไฟล์ ยังไม่ผ่าน และ Error Log บอกปัญหาจากใบ", () => {
    const less = run([file("Customs+OT", -800)], [paper("Customs+OT", 600)]);
    expect([less.payments[0].amountCheck, less.payments[0].status]).toEqual([COUNT_800, "ตรวจ"]);
    expect(autoErrorLog("BKKA26075001", less.payments, less.vouchers).errorType).toBe("ยอดเงินผิด");
    // ยอดเท่ากันแต่คนละหมวด: Customs 2 ใบ กับ Customs+OT
    const other = run([file("Customs", -400)], [paper("Customs+OT", 400)]);
    expect(other.payments[0].status).toBe("ตรวจ");
    expect(autoErrorLog("BKKA26075001", other.payments, other.vouchers).errorType).toBe("Description ผิด");
  });

  it("ไม่ขอให้ทีม Consol นับใบเสร็จแทนผู้ตรวจ", () => {
    const rows = [file("Customs+OT", -800)];
    expect(consolEmail(rows, run(rows).payments, [], [])).not.toContain("ใบเสร็จ");
  });

  it("PPL ตรวจแบบเดิม", () => {
    const [r] = run([file("PPL", -2496)]).payments;
    expect([r.descriptionCheck, r.amountCheck]).toEqual(["⚠ Description ไม่ใช่ Customs / OT / DG (ในไฟล์: PPL)", "⚠ ยอดไม่มาตรฐาน"]);
  });
});

describe("HAWB แบบ K กับ Job #", () => {
  const match = (h: string, j: string) => run([pay(h, j, -200)]).payments[0].hawbJobMatch;
  it("เตือนเมื่อ Job # เป็น SBKKA และผ่านเมื่อเป็น B0", () => {
    expect(match("K712345", "SBKKA075001")).toBe("⚠ HAWB แบบ K แต่ Job # เป็น SBKKA");
    expect(match("K712345", "B01234567")).toBe("– ไม่มีกฎจับคู่ (ตรวจเอง)");
  });
  it("รหัสอื่นที่ใช้ SBKKA ได้ตามปกติ ไม่เตือน", () => {
    for (const h of ["ABKK2601234", "HIF0012345", "MJBKA2600123", "KTH2612345"])
      expect(match(h, "SBKKA001234"), h).toBe("– ไม่มีกฎจับคู่ (ตรวจเอง)");
  });
});
