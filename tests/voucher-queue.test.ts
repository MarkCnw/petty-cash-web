import { describe, expect, it } from "vitest";
import { duplicateHawbs, duplicateTitle } from "@/lib/hawb-duplicates";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import type { PaymentRow, VoucherRow } from "@/lib/types";
import { validate } from "@/lib/validator";
import { groupPending, pendingVouchers, voucherFromPending } from "@/lib/voucher-queue";
import golden from "./fixtures/excel-golden.json";
import { good, pay, run, voucher } from "./helpers";

describe("รายการรอตรวจ", () => {
  it("เฉพาะรายจ่ายที่ยังไม่มีใบ เรียงตามแถวในไฟล์ ไม่เรียง A–Z", () => {
    const rows = [good("000009"), pay("", "", 5000), good("000001", -321), good("000005"), good("000003", 100)];
    const { payments } = run(rows, [voucher("000005")]);
    expect(pendingVouchers(rows, payments).map((p) => [p.order, p.hawb, p.amount])).toEqual([
      [1, "BKKA26000009", 200], [3, "BKKA26000001", 321],
    ]);
  });
  it("รวมยอดทุกบรรทัดของ HAWB เดียว และใช้ Job # เมื่อทุกบรรทัดตรงกัน", () => {
    const rows = [good("000001", -200), good("000002"), good("000001", -121), pay("BKKA26000002", "SBKKA000003", -150)];
    const items = pendingVouchers(rows, run(rows).payments);
    expect(items.map((p) => [p.order, p.hawb, p.amount, p.job, p.lines])).toEqual([
      [1, "BKKA26000001", 321, "SBKKA000001", 2], [2, "BKKA26000002", 350, "", 2],
    ]);
  });
  it("Job # ทุกค่าของ HAWB ไว้แสดง", () => {
    const rows = [good("000001", -200), pay("BKKA26000001", "SBKKA000009", -121)];
    expect(pendingVouchers(rows, run(rows).payments)[0].jobs).toEqual(["SBKKA000001", "SBKKA000009"]);
  });
  it("ปุ่มตรงตามไฟล์ไม่เติม Job # (คอลัมน์ N ว่างตามใบจริง) เว้นแต่สั่งเติมเอง", () => {
    const rows = [good("070015", -521)];
    const [item] = pendingVouchers(rows, run(rows).payments);
    expect(voucherFromPending(item)).toEqual({ hawbInput: "BKKA26070015", consigneeInput: "ALPHA CO.,LTD.", costAmountInput: 521, jobInput: "", descriptionInput: "Customs+DG" });
    expect(voucherFromPending(item, true).jobInput).toBe("SBKKA070015");
  });
  it("ตรงทั้งชุด: ทุกใบในกลุ่มไม่มี Job #", () => {
    const rows = [good("000001", -200, { consignee: "SIGMA" }), good("000002", -321, { consignee: "SIGMA" }), good("000003", -200, { consignee: "SIGMA" })];
    const [SIGMA] = groupPending(pendingVouchers(rows, run(rows).payments));
    expect(SIGMA.items.map((item) => voucherFromPending(item).jobInput)).toEqual(["", "", ""]);
  });
  it("บันทึกแล้วหายจากรายการ", () => {
    const rows = [good("000001"), good("000002")];
    const first = pendingVouchers(rows, run(rows).payments)[0];
    expect(pendingVouchers(rows, run(rows, [voucherFromPending(first)]).payments).map((p) => p.hawb)).toEqual(["BKKA26000002"]);
  });
  it("กดตรงตามไฟล์แล้วผลเทียบ ✓ ตรงทั้งหมด ทุกรายการ (ชุด golden 160 แถว)", () => {
    const payments = golden.payments as PaymentRow[];
    const settings = { ...DEFAULT_SETTINGS, companyAliases: golden.aliases, descriptionRates: false, hawbLeadingZero: false, extraChecks: false };
    const items = pendingVouchers(payments, validate(payments, [], settings).payments);
    expect(items.length).toBeGreaterThan(20);
    for (const item of items) {
      const v: VoucherRow = voucherFromPending(item);
      expect(validate(payments, [v], settings).vouchers[0].summary, item.hawb).toBe("✓ ตรงทั้งหมด");
    }
  });
});

describe("จัดกลุ่มตามบริษัท (1 ใบ Voucher = 1 บริษัท)", () => {
  it("รวมรายการบริษัทเดียวกันที่อยู่ติดกัน (ชื่อเขียนต่างกันได้) และคงลำดับไฟล์", () => {
    const rows = [
      good("070015", -521, { consignee: "SIGMA" }),
      good("000002", -321, { consignee: "SIGMA Co., Ltd." }),
      good("000003", -200, { consignee: "LAMBDA CO.,LTD." }),
      good("000004", -400, { consignee: "LAMBDA limited" }),
      good("000005", -200, { consignee: "ZETA" }),
    ];
    const groups = groupPending(pendingVouchers(rows, run(rows).payments));
    expect(groups.map((g) => [g.label, g.items.map((i) => i.hawb.slice(-6)), g.total])).toEqual([
      ["SIGMA", ["070015", "000002"], 842],
      ["LAMBDA CO.,LTD.", ["000003", "000004"], 600],
      ["ZETA", ["000005"], 200],
    ]);
  });
  it("บริษัทเดียวกันอีกช่วงของไฟล์ = ใบอีกแผ่น แยกกลุ่ม", () => {
    const rows = [good("000001", -200, { consignee: "SIGMA" }), good("000002", -200, { consignee: "ZETA" }), good("000003", -200, { consignee: "SIGMA" })];
    const groups = groupPending(pendingVouchers(rows, run(rows).payments));
    expect(groups.map((g) => [g.label, g.items.length])).toEqual([["SIGMA", 1], ["ZETA", 1], ["SIGMA", 1]]);
    expect(new Set(groups.map((g) => g.key)).size).toBe(3);
  });
  it("ใช้ตาราง alias ตอนจัดกลุ่ม", () => {
    const rows = [good("000001", -200, { consignee: "SIGMA" }), good("000002", -200, { consignee: "SIGMA THAILAND" })];
    const groups = groupPending(pendingVouchers(rows, run(rows, [], { companyAliases: { "SIGMA THAILAND": "SIGMA" } }).payments));
    expect(groups.map((g) => g.items.length)).toEqual([2]);
  });
  it("กด ✓ ตรงทั้งชุด แล้วทั้งกลุ่มหายจากรายการ", () => {
    const rows = [good("000001", -200, { consignee: "SIGMA" }), good("000002", -321, { consignee: "SIGMA" }), good("000003", -200, { consignee: "ZETA" })];
    const [SIGMA] = groupPending(pendingVouchers(rows, run(rows).payments));
    const after = pendingVouchers(rows, run(rows, SIGMA.items.map((item) => voucherFromPending(item))).payments);
    expect(groupPending(after).map((g) => g.label)).toEqual(["ZETA"]);
  });
});

describe("HAWB ซ้ำ", () => {
  it("คืนเฉพาะ HAWB ที่มีมากกว่า 1 แถว พร้อมเลขแถว", () => {
    const d = duplicateHawbs([{ w: "BKKA1" }, { w: "BKKA2" }, { w: "" }, { w: "BKKA1" }, { w: "" }]);
    expect([...d]).toEqual([["BKKA1", [0, 3]]]);
    expect(duplicateTitle("BKKA1", [8, 11])).toContain("ซ้ำ 2 แถว (แถว 8, 11)");
  });
});
