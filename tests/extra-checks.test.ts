/** กฎเพิ่มจากสูตร Excel: เบิกซ้ำข้ามงวด ขึ้นปีใหม่ ยืนยันกับใบ เทียบไฟล์ก่อนหน้า และคำเตือนตอนนำเข้า */
import { describe, expect, it } from "vitest";
import { autoErrorLog, checkerOnly, consolEmail } from "@/lib/error-log";
import { nextYearPrefix, settingsWarnings, withEarlierClaims } from "@/lib/extra-checks";
import { readConsol } from "@/lib/importer";
import { addPeriod, importDiff, periodSummary } from "@/lib/period";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import type { PaymentRow, VoucherRow } from "@/lib/types";
import { validate } from "@/lib/validator";
import { pendingVouchers, pointsToCheck, voucherFromPending } from "@/lib/voucher-queue";
import { good, pay, run } from "./helpers";
import { CONSOL_HEADER, makeBook, serial } from "./xlsx-helpers";

const paper = (row: PaymentRow, patch: Partial<VoucherRow> = {}): VoucherRow =>
  ({ hawbInput: row.hawbRaw, consigneeInput: row.consignee, costAmountInput: -(row.costAmount ?? 0), jobInput: "", descriptionInput: row.description, ...patch });

describe("เบิกซ้ำข้ามงวด", () => {
  const closed = [good("075001"), good("075002", -321)];
  const history = addPeriod([], periodSummary(closed, [paper(closed[0])], DEFAULT_SETTINGS, "งวดก่อน", [], new Date(2026, 10, 30)));
  const check = (row: PaymentRow, vouchers: VoucherRow[] = []) => validate([row], vouchers, DEFAULT_SETTINGS, history).payments[0];

  it("จำเฉพาะรายการที่มีใบแล้ว", () => {
    expect(history[0].claims).toEqual([["BKKA26075001", "SBKKA075001", 200, "Customs"]]);
  });
  it("ยอดและ Description เดิม = เบิกซ้ำ แม้มีใบครบก็ไม่ผ่าน", () => {
    const row = good("075001");
    expect(check(row, [paper(row)])).toMatchObject({ status: "ตรวจ", duplicateCheck: "✗ HAWB นี้เบิกไปแล้วในงวดที่ปิด 30/11/2026 (Customs 200.00)" });
  });
  it("ค่าใช้จ่ายคนละอย่าง = เตือนให้ดู และผ่านเมื่อยืนยันกับใบแล้ว", () => {
    const row = good("075001", -150);
    const warn = check(row).duplicateCheck;
    expect(warn).toMatch(/^⚠ HAWB นี้เคยเบิก/);
    expect(check(row, [paper(row)]).status).toBe("ตรวจ");
    expect(check(row, [paper(row, { confirmed: [warn] })])).toMatchObject({ status: "OK", duplicateCheck: "✓ (ยืนยันกับใบแล้ว)" });
  });
  it("รายการที่ค้างจากงวดก่อน (ยังไม่มีใบ) เบิกงวดนี้ได้", () => {
    expect(check(good("075002", -321)).duplicateCheck).toBe("✓");
  });
  it("เก็บรายการไว้แค่ 24 งวดล่าสุด แต่ตัวเลขสรุปอยู่ครบ", () => {
    const many = Array.from({ length: 30 }).reduce<typeof history>((all) => addPeriod(all, history[0]), []);
    expect([many.length, many.filter((h) => h.claims).length]).toEqual([30, 24]);
  });
  it("ไฟล์สะสมหลายงวด: เทียบกับแถวที่ไม่ได้เลือกด้วย", () => {
    const all = [good("075001", -200, { sheetRow: 2, date: "01/11/2026" }), good("075001", -200, { sheetRow: 9 }), good("075003", -200, { sheetRow: 10 })];
    const picked = withEarlierClaims(all, all.slice(1));
    expect(run(picked).payments.map((r) => r.duplicateCheck)).toEqual(["✗ HAWB นี้เบิกไปแล้วในไฟล์เดียวกัน แถว 2 วันที่ 01/11/2026 (Customs 200.00)", "✓"]);
    expect(withEarlierClaims(all, all)).toBe(all);
  });
});

describe("จุดที่ต้องดูกับใบก่อนกด ตรง", () => {
  const points = (row: PaymentRow) => pointsToCheck(run([row, good("075900")]).payments, [0]);
  it("แถวที่ถูกทุกช่องไม่มีจุดให้ดู", () => {
    expect(points(good("075001"))).toEqual([]);
  });
  it("บอกทุกจุดของแถว แต่ไม่รวมเรื่องที่ยังไม่มีใบ", () => {
    expect(points(good("075001", -321, { description: "Customs", consignee: "" }))).toEqual(["⚠ ยอดไม่ตรงประเภท (Customs ควรเป็น 200.00)", "⚠ ไม่มีชื่อบริษัท"]);
  });
  it("ยืนยันกับใบได้เฉพาะเรื่องที่ใบตัดสินได้ ยอดไม่ตรงประเภทยังต้องแก้ที่ไฟล์", () => {
    const odd = pay("XYZ260001", "B01234567", -321, { description: "Customs" });
    const result = run([odd], [paper(odd, { confirmed: points(odd) })]).payments[0];
    expect(result.hawbFormat).toBe("✓ (ยืนยันกับใบแล้ว)");
    expect(result.status).toBe("ตรวจ");
    const fine = { ...odd, costAmount: -200, netPaid: -200 };
    expect(run([fine], [paper(fine, { confirmed: points(fine) })]).payments[0].status).toBe("OK");
  });
  it("ใบที่ยืนยันไว้แต่ไม่ตรงกับไฟล์ ไม่ลบคำเตือน", () => {
    const odd = pay("XYZ260001", "B01234567", -200);
    expect(run([odd], [paper(odd, { costAmountInput: 400, confirmed: points(odd) })]).payments[0].hawbFormat).toMatch(/^⚠/);
  });
  it("ใบจากคิวไม่มี confirmed ติดไปเอง", () => {
    const rows = [good("075001")];
    expect(voucherFromPending(pendingVouchers(rows, run(rows).payments)[0])).not.toHaveProperty("confirmed");
  });
});

describe("เลขท้ายที่ตรงกับหลาย HAWB", () => {
  it("ข้อมูลอื่นแยกไม่ได้: ให้พิมพ์เลขเต็ม ไม่เดา", () => {
    const rows = [good("075001"), pay("S2600075001", "B07654322", -200)];
    const v = run(rows, [paper(rows[0], { hawbInput: "075001" })]).vouchers[0];
    expect(v.hawbResult).toMatch(/^⚠ เลขท้ายตรงกับหลาย HAWB/);
    expect(checkerOnly(v.summary)).toBe(true);
  });
});

describe("ขึ้นปีใหม่", () => {
  const jan = ["275001", "275002", "275003"].map((n) => pay("BKKA2707500" + n.slice(-1), "SBKKA07500" + n.slice(-1), -200));
  const codes = (rows: PaymentRow[]) => run(rows).payments.map((r) => r.w);
  it("เห็นเลขปีถัดไปหลายแถว = ชวนเปลี่ยนรหัสนำหน้า แต่แถวเดียวในไฟล์ปีเดิมคือพิมพ์ผิด", () => {
    expect(nextYearPrefix(codes(jan), DEFAULT_SETTINGS)).toEqual({ prefix: "BKKA27", rows: 3 });
    expect(nextYearPrefix(codes([good("075001"), good("075002"), jan[0]]), DEFAULT_SETTINGS)).toBeNull();
  });
  it("หลังเปลี่ยน: ปีใหม่ผ่าน ปีเดิมที่ค้างผ่านเมื่อเปิดรับ", () => {
    const format = (hawbPrevYear: boolean) => run([jan[0], good("075009")], [], { hawbPrefix: "BKKA27", hawbPrevYear }).payments.map((r) => r.hawbFormat.slice(0, 1));
    expect([format(true), format(false)]).toEqual([["✓", "✓"], ["✓", "✗"]]);
  });
});

describe("Settings", () => {
  it("รหัส HAWB ที่เพิ่มเองไม่ถูกเตือน", () => {
    const row = pay("XYZ260001", "B01234567", -200);
    expect(run([row], [], { hawbKinds: ["XYZ"] }).payments[0].hawbFormat).toBe("– ตรวจเอง");
  });
  it("ปิดข้อไหนต้องบอก ค่าเริ่มต้นไม่มีคำเตือน", () => {
    expect(settingsWarnings(DEFAULT_SETTINGS, DEFAULT_SETTINGS)).toEqual([]);
    expect(settingsWarnings({ ...DEFAULT_SETTINGS, extraChecks: false, descriptionRates: false, hawbPrefix: "BKKA" }, DEFAULT_SETTINGS)).toHaveLength(3);
  });
});

describe("เทียบกับไฟล์ก่อนหน้า", () => {
  const before = [good("075001"), good("075002"), good("075003")];
  it("บอก HAWB ที่หาย เพิ่ม และแก้", () => {
    expect(importDiff(before, [good("075001"), good("075002", -321), good("075004")]))
      .toEqual({ gone: ["BKKA26075003"], added: ["BKKA26075004"], changed: ["BKKA26075002"] });
  });
  it("คนละงวดไม่ต้องเทียบ", () => {
    expect(importDiff(before, [good("079001")])).toBeNull();
    expect(importDiff([], before)).toBeNull();
  });
});

describe("แจ้งทีม Consol", () => {
  it("งานของผู้ตรวจเองไม่ถูกส่งไปเป็นความผิดของไฟล์", () => {
    const rows = [good("075001")];
    const vouchers = [paper(rows[0], { consigneeInput: "" })];
    const r = run(rows, vouchers);
    expect(r.vouchers[0].summary).toBe("⚠ ยังไม่ได้กรอกตามใบ: ชื่อบริษัท");
    expect([checkerOnly(r.payments[0].issueText), consolEmail(rows, r.payments, vouchers, r.vouchers)]).toEqual([true, ""]);
  });
  it("ใบไม่ตรงกับไฟล์ลงบันทึกครั้งเดียวด้วยข้อความจากการเทียบใบ", () => {
    const rows = [good("075001")];
    const vouchers = [paper(rows[0], { costAmountInput: 400 })];
    const r = run(rows, vouchers);
    expect(autoErrorLog("BKKA26075001", r.payments, r.vouchers)).toEqual({ errorType: "ยอดเงินผิด", detail: r.vouchers[0].summary });
    expect(consolEmail(rows, r.payments, vouchers, r.vouchers).match(/BKKA26075001/g)).toHaveLength(1);
  });
});

describe("Error Log ยึดใบกระดาษ", () => {
  it("ยอดในใบต่างจากไฟล์ และไฟล์เตือนยอดอยู่แล้ว: บอกผลเทียบใบก่อน", () => {
    const rows = [good("070016", -521, { description: "Customs+OT+DG" })];
    const r = run(rows, [paper(rows[0], { costAmountInput: 721 })]);
    expect(autoErrorLog("BKKA26070016", r.payments, r.vouchers)).toEqual({
      errorType: "ยอดเงินผิด",
      detail: "✗ Cost Amount ไม่ตรงกัน (Excel ขาด 200.00) • ⚠ ยอดไม่ตรงประเภท (Customs+OT+DG ควรเป็น 721.00 หรือ 671.00)",
    });
  });
});

describe("คำเตือนตอนนำเข้าไฟล์", () => {
  const line = (n: string, cost: unknown, patch: Record<string, unknown> = {}) => {
    const base: Record<string, unknown> = {
      Date: serial(2026, 12, 1), "Pay to": "Demo", Description: "Customs", "Consignee / Customer": "ALPHA CO.,LTD.",
      "HAWB # / MAWB #": "BKKA26" + n, "Job #": "SBKKA" + n, "Cost Amount": cost, "Net Paid (-ve)": cost, ...patch,
    };
    return CONSOL_HEADER.map((h) => base[h] ?? null);
  };
  const read = (rows: unknown[][], extra: Record<string, unknown[][]> = {}) => readConsol(makeBook({ "Payment List": [CONSOL_HEADER, ...rows], ...extra }));

  it("ยอดที่อ่านไม่ได้เก็บข้อความเดิมไว้บอกในผลตรวจ", () => {
    const { rows } = read([line("075001", -200), line("075002", "2OO")]);
    expect(run(rows).payments[1].amountCheck).toBe("✗ ยอดเงินอ่านไม่ได้ (ในไฟล์: 2OO)");
  });
  it("ยอดรวมท้ายไฟล์ไม่เท่ากับผลรวมทุกแถว", () => {
    const totalRow = (n: number) => line("", n, { Date: null, "Pay to": null, Description: "Total", "Consignee / Customer": null, "HAWB # / MAWB #": null, "Job #": null });
    const warned = (n: number) => read([line("075001", -200), line("075002", -200), totalRow(n)]).warnings.some((w) => w.startsWith("ยอดรวมท้ายไฟล์"));
    expect([warned(-400), warned(-600)]).toEqual([false, true]);
  });
  it("มีชีต Payment List อื่นในไฟล์", () => {
    const { warnings } = read([line("075001", -200)], { "Payment List (2)": [CONSOL_HEADER, line("075002", -200)] });
    expect(warnings.some((w) => w.includes("Payment List (2)"))).toBe(true);
  });
});