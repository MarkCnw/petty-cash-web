/**
 * จำลองข้อผิดพลาดที่เกิดได้จริง แล้วดูว่าเว็บเตือนครบไหม
 * - ชุดแรก: ไฟล์ Excel ผิด และผู้ตรวจกด "ตรง" ทุกใบโดยไม่ทันสังเกต (เว็บต้องจับได้เอง)
 * - ชุดสอง: ไฟล์ Excel ผิด แต่กรอกตามใบกระดาษที่ถูกต้อง
 * - ชุดสาม: ผู้ตรวจพิมพ์ใบผิดหรือกรอกไม่ครบ
 */
import { describe, expect, it } from "vitest";
import type { PaymentRow, VoucherRow } from "@/lib/types";
import { pendingVouchers, voucherFromPending } from "@/lib/voucher-queue";
import { pay, run } from "./helpers";

const base = (): PaymentRow[] => [
  pay("BKKA26075001", "SBKKA075001", -200, { description: "Customs", consignee: "ALPHA DEMO CO.,LTD.", payTo: "Somying", sheetRow: 2 }),
  pay("BKKA26075002", "SBKKA075002", -521, { description: "Customs+DG", consignee: "BETA DEMO CO.,LTD.", payTo: "Somying", sheetRow: 3 }),
  pay("BKKA26075003", "SBKKA075003", -400, { description: "Customs+OT", consignee: "GAMMA DEMO CO.,LTD.", payTo: "Somying", sheetRow: 4 }),
  pay("S2600000004", "B01234567", -321, { description: "DG", consignee: "DELTA DEMO CO.,LTD.", payTo: "Somying", sheetRow: 5 }),
  pay("21790000002", "SBKKA075005", -200, { description: "Customs", consignee: "ALPHA DEMO CO.,LTD.", payTo: "Somying", sheetRow: 6 }),
  pay("K712345", "B07654321", -150, { description: "OT", consignee: "BETA DEMO CO.,LTD.", payTo: "Somying", sheetRow: 7 }),
];

/** กด "ตรง" ทุกใบที่ขึ้นในคิว */
const clickAll = (rows: PaymentRow[]): VoucherRow[] => pendingVouchers(rows, run(rows).payments).map((p) => voucherFromPending(p));
const paperOf = (row: PaymentRow): VoucherRow =>
  ({ hawbInput: row.hawbRaw, consigneeInput: row.consignee, costAmountInput: -(row.costAmount ?? 0), jobInput: "", descriptionInput: row.description });
const rowsFlagged = (rows: PaymentRow[], vouchers: VoucherRow[]) => run(rows, vouchers).payments.flatMap((r, i) => (r.status === "ตรวจ" ? [i] : []));

const edit = (index: number, patch: Partial<PaymentRow>) => (rows: PaymentRow[]) => rows.map((r, i) => (i === index ? { ...r, ...patch } : r));
const add = (row: PaymentRow) => (rows: PaymentRow[]) => [...rows, row];

describe("ข้อมูลถูกทุกช่อง ต้องไม่เตือนพลาด", () => {
  it("กดตรงทุกใบ และกรอกจากใบ", () => {
    const rows = base();
    expect(rowsFlagged(rows, clickAll(rows))).toEqual([]);
    expect(rowsFlagged(rows, rows.map(paperOf))).toEqual([]);
  });
});

describe("ไฟล์ Excel ผิด และผู้ตรวจกด ตรง ทุกใบ: เว็บต้องเตือนเอง", () => {
  it.each<[string, (rows: PaymentRow[]) => PaymentRow[]]>([
    ["HAWB ขาด 1 หลัก", edit(0, { hawbRaw: "BKKA2607501" })],
    ["HAWB ตัว O แทนเลข 0", edit(0, { hawbRaw: "BKKA26O75001" })],
    ["HAWB ตกตัว K (BKA)", edit(0, { hawbRaw: "BKA26075001" })],
    ["HAWB พิมพ์ 8 แทน B", edit(0, { hawbRaw: "8KKA26075001" })],
    ["HAWB เหลือแค่ตัวเลข", edit(0, { hawbRaw: "26075001" })],
    ["HAWB สลับหลัก", edit(0, { hawbRaw: "BKKA26070501" })],
    ["HAWB ผิดปี", edit(0, { hawbRaw: "BKKA25075001" })],
    ["MAWB ผิด 1 หลัก", edit(4, { hawbRaw: "21790000032" })],
    ["MAWB ขาด 1 หลัก", edit(4, { hawbRaw: "2179424722" })],
    ["HAWB แบบ K ตามด้วยตัวอักษร", edit(5, { hawbRaw: "K71234S" })],
    ["ไม่มี HAWB", edit(0, { hawbRaw: "" })],
    ["ไม่มี Job #", edit(0, { jobRaw: "" })],
    ["Job # ไม่ตรงกับ HAWB", edit(0, { jobRaw: "SBKKA075010" })],
    ["ไม่มียอดเงิน", edit(0, { costAmount: null })],
    ["ยอดเงินเป็น 0", edit(0, { costAmount: 0 })],
    ["ลืมใส่ลบ ยอดเป็นบวก", edit(0, { costAmount: 200 })],
    ["ยอดไม่ตรง Description", edit(0, { costAmount: -321 })],
    ["ยอดเกินมา 1 หลัก", edit(0, { costAmount: -2000.5 })],
    ["Net Paid ไม่เท่ากับ Cost", edit(0, { netPaid: -2000 })],
    ["ไม่มี Description", edit(0, { description: "" })],
    ["Description พิมพ์ผิด", edit(0, { description: "Custom" })],
    ["ไม่มีชื่อบริษัท", edit(0, { consignee: "" })],
    ["ไม่มีวันที่", edit(0, { date: "" })],
    ["วันที่ผิดปี", edit(0, { date: "01/12/2062" })],
    ["วันที่อ่านไม่ออก", edit(0, { date: "31/31/2026" })],
    ["ลงแถวเดิมซ้ำ", add({ ...base()[0], sheetRow: 8 })],
    ["HAWB เดิมลงซ้ำแต่ยอดต่างกัน", add({ ...base()[0], description: "OT", costAmount: -150, netPaid: -150, sheetRow: 8 })],
    ["HAWB เดิมลงซ้ำคนละบริษัท", add({ ...base()[0], consignee: "OMEGA DEMO", costAmount: -321, description: "DG", netPaid: -321, sheetRow: 8 })],
  ])("%s", (_, mistake) => {
    const rows = mistake(base());
    expect(rowsFlagged(rows, clickAll(rows)).length).toBeGreaterThan(0);
  });
});

describe("ไฟล์ Excel ไม่ตรงกับใบกระดาษ: แถวนั้นต้องไม่ขึ้น OK", () => {
  it.each<[string, Partial<PaymentRow>]>([
    ["ชื่อบริษัทผิด", { consignee: "OMEGA DEMO CO.,LTD." }],
    ["ชื่อบริษัทว่าง", { consignee: "" }],
    ["Description ผิดแต่ยอดเท่าเดิม", { description: "OT" }],
    ["ทั้ง Description และยอดผิด แต่เข้าคู่กันเอง", { description: "DG", costAmount: -321, netPaid: -321 }],
    ["จำนวนใบเสร็จไม่ครบ", { costAmount: -400, netPaid: -400 }],
  ])("%s", (_, patch) => {
    const rows = edit(0, patch)(base());
    expect(rowsFlagged(rows, base().map(paperOf))).toContain(0);
  });
});

describe("ผู้ตรวจกรอกใบผิดหรือไม่ครบ: ใบนั้นต้องไม่ขึ้นว่าตรง", () => {
  const typed = (patch: Partial<VoucherRow>, rows = base()) => run(rows, [{ ...paperOf(rows[0]), ...patch }]).vouchers[0];
  it.each<[string, Partial<VoucherRow>]>([
    ["ไม่ใส่ชื่อบริษัท", { consigneeInput: "" }],
    ["ไม่ใส่ยอดเงิน", { costAmountInput: null }],
    ["ไม่เลือก Description", { descriptionInput: "" }],
    ["ยอดเงินพิมพ์เกิน", { costAmountInput: 2000 }],
    ["HAWB พิมพ์เป็นเลขของแถวอื่น", { hawbInput: "075002" }],
  ])("%s", (_, patch) => {
    expect(typed(patch).summary).not.toMatch(/^✓/);
  });

  it("เลข 6 หลักท้ายซ้ำกัน 2 HAWB: เลือกตัวที่ตรงกับใบ ไม่ใช่ตัวแรกที่เจอ", () => {
    const rows = add(pay("S2600075001", "B07654322", -321, { description: "DG", consignee: "OMEGA DEMO" }))(base());
    const v = run(rows, [{ hawbInput: "075001", consigneeInput: "OMEGA DEMO", costAmountInput: 321, jobInput: "", descriptionInput: "DG" }]).vouchers[0];
    expect([v.expandedHawb, v.summary]).toEqual(["S2600075001", "✓ ตรงทั้งหมด"]);
  });

  it("พิมพ์ 5 หลัก (ลืมเลข 0 นำหน้า)", () => {
    expect(typed({ hawbInput: "75001" }).summary).toBe("✓ ตรงทั้งหมด");
  });

  it("HAWB ในใบต่างจากไฟล์ 1 หลัก: บอกเลขที่ใกล้เคียง", () => {
    const v = typed({ hawbInput: "BKKA26075007", consigneeInput: "ALPHA DEMO", costAmountInput: 600 });
    expect(v.suggestion).toContain("BKKA26075001");
  });
});
