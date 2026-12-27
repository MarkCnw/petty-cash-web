import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { dateKey, excelDate, filterRows, ImportError, importFacets, readConsol } from "@/lib/importer";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { fillSheetRows, sheetRow } from "@/lib/sheet-row";
import type { PaymentRow } from "@/lib/types";
import { validate } from "@/lib/validator";
import golden from "./fixtures/excel-golden.json";
import { CONSOL_HEADER, makeBook, serial } from "./xlsx-helpers";

const row = (overrides: Partial<Record<string, unknown>> = {}) => {
  const base: Record<string, unknown> = {
    Date: serial(2026, 12, 1), "Pay to": "Demo", Description: "Customs", "Consignee / Customer": "ALPHA CO.,LTD.",
    "HAWB # / MAWB #": "BKKA26000001", "Job #": "SBKKA000001", "Flight No.": "TG100", "Consol #": "C1",
    "Cost Amount": -200, "Input VAT": 0, WHT: 0, "Net Paid (-ve)": -200, ...overrides,
  };
  return CONSOL_HEADER.map((h) => base[h] ?? null);
};

describe("แปลงวันที่", () => {
  it("Excel serial → DD/MM/YYYY", () => {
    expect(excelDate(45658)).toBe("01/01/2025");
    expect(excelDate(serial(2026, 12, 1) + 0.75)).toBe("01/12/2026");
    expect(excelDate(serial(2024, 2, 29))).toBe("29/02/2024");
    expect(excelDate(44196, true)).toBe("01/01/2025"); // ระบบวันที่ 1904
  });
});

describe("ไฟล์ Payment List จริงของบริษัท", () => {
  // หัวกระดาษ 5 แถว + แถวว่าง, หัวตาราง "HAWB #/ MAWB #" และคอลัมน์ Balance / Status / Port / Remarks
  const header = [
    "Date", "Pay to", "Description", "Consignee /\nCustomer", "HAWB #/ MAWB #", "Job #", "Flight No.", "Consol #",
    "Cost\nAmount", "Input VAT", "WHT", "Netl Paid\n(-ve)", "Balance\nAmount", "Status", "Port", "Remarks",
  ];
  const line = (d: number, pay: string, desc: string, who: string | null, hawb: string | null, job: string | null, cost: number, balance: number, status = "Expenses") =>
    [serial(2026, 12, d), pay, desc, who, hawb, job, null, null, cost, null, null, cost, balance, status, null, null];
  const sheet = [
    ["Geodis Thai Ltd."],
    ["Petty Cash Payment List"],
    ["Branch", "Airport"],
    ["For Period", "29-30 Oct 2025"],
    ["As of Date", "16/Dec/26"],
    [],
    header,
    line(12, "Customs House+", "Customs", "KAPPA DEMO", "BKKA26070011", "SBKKA070011", -200, 3772),
    line(12, "Customs House+", "Customs+OT+DG", "ZETA", "BKKA26070012", "SBKKA070012", -721, 3051),
    line(12, "Customs House+", "Customs+DG", "ETA DEMO", "K+N 1000000001", null, -521, 2530),
    line(14, "FIN", "Received FROM FINANCE", null, null, null, 29265, 31795, "Cash received"),
    line(14, "Customs House+", "Customs+DG", "THETA", "BKKA26070013", "SBKKA070013", -521, 31274),
    line(14, "Customs House+", "Customs+OT", "SIGMA", "BKKA26070014", "SBKKA070014", -400, 30874),
  ];

  it("อ่านได้ครบทุกแถว และจับคอลัมน์ถูก", () => {
    const r = readConsol(makeBook({ "Petty Cash Reconciliation": [["Summary"]], "Payment List": sheet, "Petty Cash Instruction": [["x"]] }));
    expect([r.sheetName, r.headerRow, r.rows.length, r.warnings]).toEqual(["Payment List", 7, 6, []]);
    expect(r.columns).toMatchObject({ description: "C", consignee: "D", hawbRaw: "E", jobRaw: "F", costAmount: "I", netPaid: "L", balanceAmount: "M", consolStatus: "N" });
    expect(r.rows[1]).toMatchObject({ date: "12/12/2026", description: "Customs+OT+DG", consignee: "ZETA", hawbRaw: "BKKA26070012", costAmount: -721, balanceAmount: 3051 });
    expect(r.rows[3]).toMatchObject({ payTo: "FIN", costAmount: 29265, consolStatus: "Cash received" });
  });

  it("จำเลขแถวจริงใน Excel (ข้อมูลเริ่มแถว 8) และยังตรงหลังกรองงวด", () => {
    const r = readConsol(makeBook({ "Payment List": sheet }));
    expect(r.rows.map((x) => x.sheetRow)).toEqual([8, 9, 10, 11, 12, 13]);
    const picked = filterRows(r.rows, { dates: ["14/12/2026"], statuses: null });
    expect(picked.map((x) => [x.sheetRow, x.hawbRaw])).toEqual([[11, ""], [12, "BKKA26070013"], [13, "BKKA26070014"]]);
    expect(picked.map((_, i) => sheetRow(picked, i))).toEqual([11, 12, 13]);
  });

  it("ข้อมูลเก่าที่บันทึกไว้ก่อนมีเลขแถว: เติมให้เมื่อรู้ว่านำเข้าทั้งไฟล์ ไม่เดาเมื่อกรองงวด", () => {
    const old = readConsol(makeBook({ "Payment List": sheet })).rows.map((x) => ({ ...x, sheetRow: undefined }));
    expect(fillSheetRows(old, 7, false).map((x) => x.sheetRow)).toEqual([8, 9, 10, 11, 12, 13]);
    expect(fillSheetRows(old, 7, true)).toBe(old);
    expect(old.map((_, i) => sheetRow(old, i))).toEqual([5, 6, 7, 8, 9, 10]);
  });

  it("ยอดตามหมวดใน Description และยอดคงเหลือผ่านทุกแถว", () => {
    const r = readConsol(makeBook({ "Payment List": sheet }));
    const { payments } = validate(r.rows, [], DEFAULT_SETTINGS);
    expect(payments.map((p) => p.amountCheck)).toEqual(["✓", "✓", "✓", "– รายการรับเงิน", "✓", "✓"]);
    expect(payments.map((p) => p.balanceCheck)).toEqual(["–", "✓", "✓", "✓", "✓", "✓"]);
  });
});

describe("หาแถวหัวตาราง", () => {
  it("ข้ามแถวหัวเรื่องด้านบน และบอกเลขแถว", () => {
    const r = readConsol(makeBook({ Sheet1: [["Petty Cash Payment List"], ["งวด ธ.ค. 2026"], [], CONSOL_HEADER, row()] }));
    expect([r.headerRow, r.rows.length, r.columns.hawbRaw, r.columns.costAmount, r.warnings]).toEqual([4, 1, "E", "I", []]);
    expect(r.rows[0]).toEqual({
      date: "01/12/2026", payTo: "Demo", description: "Customs", consignee: "ALPHA CO.,LTD.", hawbRaw: "BKKA26000001",
      jobRaw: "SBKKA000001", flightNo: "TG100", consolNo: "C1", costAmount: -200, inputVat: 0, wht: 0, netPaid: -200,
      balanceAmount: null, consolStatus: "", sheetRow: 5,
    } satisfies PaymentRow);
  });
  it("จับคอลัมน์จากชื่อ แม้สลับลำดับ และอ่าน Balance Amount", () => {
    const r = readConsol(makeBook({ S: [["Cost Amount", "Job #", "HAWB #", "Balance Amount"], [-321, "SBKKA000002", "BKKA26000002", 900]] }));
    expect(r.rows[0]).toMatchObject({ hawbRaw: "BKKA26000002", jobRaw: "SBKKA000002", costAmount: -321, balanceAmount: 900, date: "" });
    expect(r.warnings[0]).toMatch(/^ไม่พบคอลัมน์ Date, Pay to/);
  });
  it("ไม่สนแถวหัวเรื่องที่บังเอิญมีคำว่า HAWB", () => {
    const r = readConsol(makeBook({ S: [["รายงาน HAWB ประจำเดือน"], CONSOL_HEADER, row()] }));
    expect(r.headerRow).toBe(2);
  });
  it("หัวตารางไม่ได้เริ่มที่ A1", () => {
    const wb = makeBook({ S: [[]] });
    const book = XLSX.read(wb);
    XLSX.utils.sheet_add_aoa(book.Sheets.S, [CONSOL_HEADER, row()], { origin: "C3" });
    const r = readConsol(new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" })));
    expect([r.headerRow, r.columns.date, r.columns.hawbRaw, r.rows[0].hawbRaw]).toEqual([3, "C", "G", "BKKA26000001"]);
  });
});

describe("ค่าในแต่ละช่อง", () => {
  it("แปลงตัวเลขที่เป็นข้อความ และเตือนค่าที่อ่านไม่ได้", () => {
    const r = readConsol(makeBook({ S: [CONSOL_HEADER,
      row({ "Cost Amount": "-1,200.50", "Net Paid (-ve)": "(200)" }),
      row({ "Cost Amount": "abc", "Input VAT": "-", "HAWB # / MAWB #": 21790000002, "Job #": "  sbkka 000001 " }),
    ] }));
    expect(r.rows.map((x) => [x.costAmount, x.netPaid, x.inputVat])).toEqual([[-1200.5, -200, 0], [null, -200, null]]);
    expect([r.rows[1].hawbRaw, r.rows[1].jobRaw]).toEqual(["21790000002", "sbkka 000001"]);
    expect(r.warnings).toEqual(["คอลัมน์ Cost Amount มีค่าที่ไม่ใช่ตัวเลข 1 แถว (ถือเป็นช่องว่าง)"]);
  });
  it("วันที่ที่เป็นข้อความคงไว้ตามเดิม", () => {
    expect(readConsol(makeBook({ S: [CONSOL_HEADER, row({ Date: "05/12/2026" })] })).rows[0].date).toBe("05/12/2026");
  });
  it("ตัดแถวว่างท้ายตาราง แต่เก็บแถวว่างตรงกลาง (ให้เลขแถวตรงกับ Excel)", () => {
    const r = readConsol(makeBook({ S: [CONSOL_HEADER, row(), [], row(), [], ["", "", "", "", "   "]] }));
    expect(r.rows.map((x) => x.hawbRaw)).toEqual(["BKKA26000001", "", "BKKA26000001"]);
  });
  it("CSV ไม่แปลงวันที่เป็นแบบ US", () => {
    const csv = new TextEncoder().encode(CONSOL_HEADER.join(",") + "\n01/12/2026,Demo,Customs,ALPHA,BKKA26000001,SBKKA000001,,,-200,,,-200\n");
    expect(readConsol(csv).rows[0]).toMatchObject({ date: "01/12/2026", costAmount: -200 });
  });
  it("เตือนเมื่อเกิน 2,000 แถว", () => {
    const r = readConsol(makeBook({ S: [CONSOL_HEADER, ...Array.from({ length: 2001 }, () => row())] }));
    expect(r.warnings).toEqual(["มี 2,001 แถว เกิน 2,000 แถวที่แม่แบบ Excel รองรับ"]);
  });
});

describe("คอลัมน์เสริม / แถวสรุปยอด / เลข 0 นำหน้า", () => {
  it("อ่าน Balance Amount และ Status", () => {
    const r = readConsol(makeBook({ S: [[...CONSOL_HEADER, "Balance Amount", "Status"], [...row(), 9800, "Paid"], row()] }));
    expect(r.columns).toMatchObject({ balanceAmount: "M", consolStatus: "N" });
    expect(r.rows.map((x) => [x.balanceAmount, x.consolStatus])).toEqual([[9800, "Paid"], [null, ""]]);
  });
  it("ตัดแถวสรุปยอดท้ายตาราง (Total / รวม) ที่ไม่มีวันที่และ HAWB", () => {
    const r = readConsol(makeBook({ S: [CONSOL_HEADER, row(),
      row({ Description: "Total description", "HAWB # / MAWB #": "BKKA26000009" }), // มี HAWB = รายการจริง
      row({ Date: null, "HAWB # / MAWB #": null, "Job #": null, "Pay to": "Total", "Cost Amount": -400 }),
      [], [null, null, null, "ยอดรวมทั้งสิ้น", null, null, null, null, -400],
      [null, "Grand Total", null, null, null, null, null, null, -400], []] }));
    expect(r.rows.map((x) => x.hawbRaw)).toEqual(["BKKA26000001", "BKKA26000009"]);
    expect(r.warnings).toEqual(["ตัดแถวสรุปยอดท้ายตาราง 3 แถว"]);
  });
  it("ไม่ตัดแถวที่มีวันที่ แม้ข้อความขึ้นต้นด้วย รวม", () => {
    const r = readConsol(makeBook({ S: [CONSOL_HEADER, row({ "HAWB # / MAWB #": null, Description: "รวมค่า OT" })] }));
    expect(r.rows).toHaveLength(1);
  });
  it("HAWB / Job # เป็นข้อความเสมอ และคงเลข 0 นำหน้า", () => {
    const book = XLSX.read(makeBook({ S: [CONSOL_HEADER, row({ "HAWB # / MAWB #": 75877, "Job #": 75877 }), row({ "HAWB # / MAWB #": 21790000002, "Job #": "007" })] }));
    book.Sheets.S.E2.z = "000000";
    book.Sheets.S.F2.z = '"SBKKA"000000';
    const r = readConsol(new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" })));
    expect(r.rows.map((x) => [x.hawbRaw, x.jobRaw])).toEqual([["075877", "SBKKA075877"], ["21790000002", "007"]]);
    expect(r.rows.every((x) => typeof x.hawbRaw === "string" && typeof x.jobRaw === "string")).toBe(true);
  });
  it("CSV คงเลข 0 นำหน้า", () => {
    const csv = new TextEncoder().encode(CONSOL_HEADER.join(",") + "\n,,,,075877,075877,,,-200,,,-200\n");
    expect(readConsol(csv).rows[0]).toMatchObject({ hawbRaw: "075877", jobRaw: "075877" });
  });
});

describe("เลือกชีต และข้อผิดพลาด", () => {
  const book = makeBook({ Notes: [["อ่านก่อน"]], Data: [CONSOL_HEADER, row()], "Payment List": [CONSOL_HEADER, row(), row()] });
  it("ใช้ชีต Payment List ก่อน / เลือกเองได้ / หาชีตแรกที่มีหัวตาราง", () => {
    expect(readConsol(book)).toMatchObject({ sheetName: "Payment List", sheetNames: ["Notes", "Data", "Payment List"] });
    expect(readConsol(book, { sheetName: "Data" }).rows).toHaveLength(1);
    expect(readConsol(makeBook({ Notes: [["x"]], Data: [CONSOL_HEADER, row()] })).sheetName).toBe("Data");
  });
  it.each([
    [() => readConsol(book, { sheetName: "Nope" }), 'ไม่พบชีต "Nope" ในไฟล์'],
    [() => readConsol(book, { sheetName: "Notes" }), 'ชีต "Notes" ไม่มีแถวหัวตารางที่มีคำว่า HAWB หรือ Cost Amount'],
    [() => readConsol(makeBook({ S: [["Date", "Amount"]] })), "ไม่พบแถวหัวตารางที่มีคำว่า HAWB หรือ Cost Amount ในชีตใดเลย"],
    [() => readConsol(makeBook({ S: [["Date", "HAWB #"], ["x", "BKKA26000001"]] })), 'ชีต "S" แถว 1: ไม่พบคอลัมน์ Cost Amount'],
    [() => readConsol(makeBook({ S: [CONSOL_HEADER, []] })), 'ชีต "S" (หัวตารางแถว 1) ยังไม่มีข้อมูลรายการ'],
    [() => readConsol(new TextEncoder().encode("\u0000\u0001 not a spreadsheet")), /./],
  ])("ข้อผิดพลาด %#", (action, message) => {
    expect(action).toThrow(ImportError);
    expect(action).toThrow(message);
  });
});

describe("ไฟล์จริง", () => {
  it("แม่แบบ PettyCash_Checker_Pro.xlsx: เจอหัวตารางแถว 4 ของชีต Payment List", () => {
    const template = readFileSync("public/templates/PettyCash_Checker_Pro.xlsx");
    expect(() => readConsol(template)).toThrow('ชีต "Payment List" (หัวตารางแถว 4) ยังไม่มีข้อมูลรายการ');
  }, 120_000);
  it("ไฟล์ Consol ตัวอย่าง (HAWB ขึ้นต้น BKKA260 แบบไฟล์จริง)", () => {
    const r = readConsol(readFileSync("tests/fixtures/consol-sample.xlsx"));
    expect([r.sheetName, r.headerRow, r.rows.length, r.warnings]).toEqual(["Payment List", 1, 8, []]);
    expect(r.rows[3]).toMatchObject({ date: "04/12/2026", hawbRaw: "BKKA26075004", jobRaw: "SBKKA075009", costAmount: -200 });
  });
  it("อ่านแล้วตรวจได้ผลตรงกับ Excel ทุกช่อง (ชุด golden 160 แถว)", () => {
    const cols = [...CONSOL_HEADER, "Balance Amount"];
    const keys = ["date", "payTo", "description", "consignee", "hawbRaw", "jobRaw", "flightNo", "consolNo", "costAmount", "inputVat", "wht", "netPaid", "balanceAmount"] as const;
    const source = golden.payments as Record<string, unknown>[];
    const sheet = [["Payment List จากทีม Consol"], [], cols, ...source.map((p) =>
      keys.map((k) => (k === "date" ? (p.date ? serial(2026, 12, 1) : null) : (p[k] === "" ? null : (p[k] ?? null)))))];
    const r = readConsol(makeBook({ "Payment List": sheet }));
    expect(r.rows.length).toBeLessThanOrEqual(source.length);
    r.rows.forEach((imported, i) => expect(imported).toEqual({ inputVat: null, wht: null, consolStatus: "", sheetRow: 4 + i, ...source[i] }));

    const { payments } = validate(r.rows, golden.vouchers, { ...DEFAULT_SETTINGS, companyAliases: golden.aliases, descriptionRates: false, hawbLeadingZero: false, extraChecks: false });
    const expected = golden.expected.payments;
    expect(payments.map((p, i) => Object.keys(expected[i]).filter((k) => p[k as keyof typeof p] !== expected[i][k as keyof (typeof expected)[number]])))
      .toEqual(payments.map(() => []));
    expect(expected.slice(r.rows.length).every((e) => e.status === "")).toBe(true);
  });
});

describe("ไฟล์สะสมจริง: หัวตารางแถว 7 และกรองงวดก่อนนำเข้า", () => {
  const HEADER = ["Date", "Pay to", "Description", "Consignee / Customer", "HAWB #/ MAWB #", "Job #", "Flight No.", "Consol #", "Cost Amount", "Input VAT", "WHT", "Net Paid (-ve)", "Balance Amount", "Status"];
  const line = (date: string, hawb: string, cost: number, status: string, balance: number) =>
    [date, "Demo", "Customs", "SIGMA", hawb, "SBKKA" + hawb.slice(-6), "", "", cost, 0, 0, cost, balance, status];
  const book = makeBook({ PL: [
    ["GEODIS (Thailand) Ltd."], ["Petty Cash Payment List — Air Export"], [], ["Period: Dec 2026"], [], [],
    HEADER,
    line("7/Dec/26", "BKKA26000001", -200, "Expenses", 9800),
    line("8/Dec/26", "BKKA26070015", -521, "Expenses", 9279),
    line("8/Dec/26", "BKKA26000003", 5000, "Reimbursement", 14279),
    line("8/Dec/26", "BKKA26000004", -321, "Expenses", 13958),
    line("10/Dec/26", "BKKA26000005", -400, "Expenses", 13558),
  ] });

  it("หาหัวตาราง HAWB #/ MAWB # ที่แถว 7 ใต้หัวบริษัท และอ่าน Status", () => {
    const r = readConsol(book);
    expect([r.headerRow, r.columns.hawbRaw, r.columns.consolStatus, r.rows.length]).toEqual([7, "E", "N", 5]);
  });
  it("อ่านวันที่หลายรูปแบบเพื่อเรียงงวด", () => {
    expect(["8/Dec/26", "08/12/2026", "8-Dec-2026", "2026-12-08", "8 December 2026"].map(dateKey)).toEqual([20261208, 20261208, 20261208, 20261208, 20261208]);
    expect([dateKey(""), dateKey("Dec 8"), dateKey("8/13/26")]).toEqual([null, null, null]);
  });
  it("สรุปตัวเลือก Date (เรียงตามปฏิทิน) และ Status (มากไปน้อย)", () => {
    const f = importFacets(readConsol(book).rows);
    expect(f.dates).toEqual([{ value: "7/Dec/26", count: 1 }, { value: "8/Dec/26", count: 3 }, { value: "10/Dec/26", count: 1 }]);
    expect(f.statuses).toEqual([{ value: "Expenses", count: 4 }, { value: "Reimbursement", count: 1 }]);
  });
  it("กรองตาม Date + Status คงลำดับเดิม และล้างยอดคงเหลือได้", () => {
    const rows = readConsol(book).rows;
    const picked = filterRows(rows, { dates: ["8/Dec/26"], statuses: ["Expenses"] });
    expect(picked.map((r) => r.hawbRaw)).toEqual(["BKKA26070015", "BKKA26000004"]);
    expect(picked.map((r) => r.balanceAmount)).toEqual([9279, 13958]);
    expect(filterRows(rows, { dates: ["8/Dec/26"], statuses: null, dropBalance: true }).every((r) => r.balanceAmount === null)).toBe(true);
    expect(filterRows(rows, { dates: null, statuses: null })).toHaveLength(5);
  });
  it("ไฟล์ 13,000 แถว: อ่าน + กรองได้เร็ว", () => {
    const big = makeBook({ PL: [["GEODIS"], [], [], [], [], [], HEADER,
      ...Array.from({ length: 13000 }, (_, i) => line(`${(i % 28) + 1}/Dec/26`, `BKKA26${String(60000 + i).padStart(6, "0")}`, -200, i % 3 ? "Expenses" : "Reimbursement", 0))] });
    const started = performance.now();
    const r = readConsol(big);
    const picked = filterRows(r.rows, { dates: ["8/Dec/26"], statuses: ["Expenses"] });
    expect([r.rows.length, picked.length]).toEqual([13000, 310]);
    expect(performance.now() - started).toBeLessThan(10000);
  }, 60_000);
});
