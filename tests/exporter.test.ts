import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { beforeAll, describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { applyEdits, buildExport, dateValue, exportFileName, ExportError, type ExportData } from "@/lib/exporter";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import type { ErrorLogRow, PaymentRow, VoucherRow } from "@/lib/types";
import golden from "./fixtures/excel-golden.json";
import { good, voucher } from "./helpers";

const TEMPLATE_PATH = "public/templates/PettyCash_Checker_Pro.xlsx";
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

const payments: PaymentRow[] = [
  { ...good("075877"), hawbRaw: "BKKA26075877", jobRaw: "SBKKA075877", consolNo: "007", flightNo: "TG 0123", balanceAmount: 9800, consolStatus: "Paid", inputVat: 14, wht: 2, payTo: "Demo" },
  good("000002", -321),
  { ...good("000003"), date: "", hawbRaw: "", jobRaw: "", costAmount: 5000, netPaid: 5000, description: 'A & B <test> "quote"' },
];
const vouchers: VoucherRow[] = [voucher("075877", "ALPHA", 200, "075877"), voucher("000002", "ALPHA CO.,LTD.", 321)];
const errorLog: ErrorLogRow[] = [{
  foundDate: "2026-12-14", batchName: "ธ.ค. 2026", hawb: "BKKA26000002", errorType: "Job # ผิด", detail: "ทดสอบ",
  notifiedDate: "2026-12-14", resolvedDate: "2026-12-17", rejectRounds: 2, period: "หลัง",
}];
const data: ExportData = { payments, vouchers, errorLog, settings: { ...DEFAULT_SETTINGS, companyAliases: { "ALPHA TH": "Alpha Co.,Ltd." } } };

let template: Uint8Array;
let templateHash: string;
let output: Uint8Array;
let before: Record<string, Uint8Array>;
let after: Record<string, Uint8Array>;
let book: XLSX.WorkBook;

/** ref → สูตร ของทุกเซลล์สูตรในชีต */
function formulas(files: Record<string, Uint8Array>, sheetFile: string) {
  const map = new Map<string, string>();
  for (const m of strFromU8(files[sheetFile]).matchAll(/<c\b[^>]*?\br="([A-Z]+\d+)"[^>]*>(<f\b[^>]*>[\s\S]*?<\/f>|<f\b[^>]*\/>)/g)) map.set(m[1], m[2]);
  return map;
}
const SHEET_FILES: Record<string, string> = {
  Dashboard: "xl/worksheets/sheet1.xml", "Payment List": "xl/worksheets/sheet2.xml", "Voucher Check": "xl/worksheets/sheet3.xml",
  "สรุปผล": "xl/worksheets/sheet4.xml", "Error Log": "xl/worksheets/sheet5.xml", "ตั้งค่า": "xl/worksheets/sheet7.xml",
};

beforeAll(() => {
  template = new Uint8Array(readFileSync(TEMPLATE_PATH));
  templateHash = sha(template);
  output = buildExport(template, data);
  before = unzipSync(template);
  after = unzipSync(output);
  book = XLSX.read(output, { type: "array", cellFormula: true, sheetStubs: true });
}, 120_000);

describe("ไฟล์แม่แบบไม่ถูกแก้", () => {
  it("ไบต์ในหน่วยความจำและบนดิสก์เหมือนเดิม", () => {
    expect(sha(template)).toBe(templateHash);
    expect(sha(new Uint8Array(readFileSync(TEMPLATE_PATH)))).toBe(templateHash);
    expect(sha(output)).not.toBe(templateHash);
  });
  it("ตั้งชื่อไฟล์ PettyCash_Checker_Export_YYYYMMDD.xlsx", () => {
    expect(exportFileName(new Date(2026, 11, 4))).toBe("PettyCash_Checker_Export_20261204.xlsx");
  });
});

describe("โครงสร้างไฟล์", () => {
  it("มีไฟล์ครบทุกไฟล์ ลำดับเดิม", () => {
    expect(Object.keys(after)).toEqual(Object.keys(before));
  });
  it("กราฟ, drawings, comments, styles, theme ไม่เปลี่ยนแม้แต่ไบต์เดียว", () => {
    const kept = Object.keys(before).filter((n) => /^xl\/(charts|drawings|comments|theme)\/|^xl\/styles\.xml$|_rels\/|^docProps\//.test(n));
    expect(kept.filter((n) => n.startsWith("xl/charts/")).length).toBe(3);
    expect(kept.filter((n) => n.startsWith("xl/drawings/")).length).toBeGreaterThanOrEqual(3);
    for (const name of kept) expect(sha(after[name]), name).toBe(sha(before[name]));
  });
  it("Dropdown และ Conditional Formatting อยู่ครบ", () => {
    for (const file of Object.values(SHEET_FILES)) {
      const grab = (files: Record<string, Uint8Array>) => {
        const xml = strFromU8(files[file]);
        return [xml.match(/<dataValidations[\s\S]*?<\/dataValidations>/g), xml.match(/<conditionalFormatting[\s\S]*?<\/conditionalFormatting>/g)];
      };
      expect(grab(after), file).toEqual(grab(before));
    }
  });
  it("fullCalcOnLoad=1", () => {
    expect(strFromU8(after["xl/workbook.xml"])).toMatch(/<calcPr\b[^>]*fullCalcOnLoad="1"/);
  });
  it("สูตรทุกเซลล์ใน Payment List, Voucher Check, สรุปผล, Dashboard, Error Log, ตั้งค่า ยังอยู่ครบและเหมือนเดิม", () => {
    for (const [sheet, file] of Object.entries(SHEET_FILES)) {
      const original = formulas(before, file);
      expect(original.size, sheet).toBeGreaterThan(0);
      expect(formulas(after, file), sheet).toEqual(original);
    }
    expect(formulas(before, SHEET_FILES["Payment List"]).size).toBe(19 * 2000);
  });
  it("ไม่มีค่าคำนวณเก่าค้างในเซลล์สูตร", () => {
    for (const file of Object.values(SHEET_FILES)) expect(strFromU8(after[file])).not.toMatch(/<\/f><v>/);
  });
});

describe("ช่อง Input", () => {
  const cell = (sheet: string, ref: string) => book.Sheets[sheet][ref] as XLSX.CellObject | undefined;
  const value = (sheet: string, ref: string) => cell(sheet, ref)?.v;

  it("Payment List A–L และ Z–AA", () => {
    expect(["A5", "B5", "C5", "D5", "E5", "F5", "G5", "H5", "I5", "J5", "K5", "L5", "Z5", "AA5"].map((r) => value("Payment List", r))).toEqual([
      46357, "Demo", "Customs", "ALPHA CO.,LTD.", "BKKA26075877", "SBKKA075877", "TG 0123", "007", -200, 14, 2, -200, 9800, "Paid",
    ]);
    expect(cell("Payment List", "H5")?.t).toBe("s"); // "007" เป็นข้อความ
    expect(cell("Payment List", "I6")?.t).toBe("n");
    expect([value("Payment List", "A7"), value("Payment List", "E7"), value("Payment List", "C7"), value("Payment List", "I7")]).toEqual([undefined, undefined, 'A & B <test> "quote"', 5000]);
    expect(value("Payment List", "A8")).toBeUndefined();
    expect(cell("Payment List", "N5")?.f).toMatch(/^IF\(E5="",/);
  });
  it("Voucher Check B–D และ N (HAWB / Job เป็นข้อความ คงเลข 0 นำหน้า)", () => {
    expect(["B5", "C5", "D5", "N5", "B6", "D6", "N6"].map((r) => value("Voucher Check", r))).toEqual(["075877", "ALPHA", 200, "075877", "000002", 321, undefined]);
    expect(cell("Voucher Check", "B5")?.t).toBe("s");
    expect(cell("Voucher Check", "E5")?.f).toBeTruthy();
  });
  it("Error Log A–G, I–J (ข้าม H, K ที่เป็นสูตร)", () => {
    expect(["A5", "B5", "C5", "D5", "E5", "F5", "G5", "I5", "J5"].map((r) => value("Error Log", r))).toEqual([
      46370, "ธ.ค. 2026", "BKKA26000002", "Job # ผิด", "ทดสอบ", 46370, 46373, 2, "หลัง",
    ]);
    expect(cell("Error Log", "H5")?.f).toBe("IF(OR(F5=\"\",G5=\"\"),\"\",G5-F5)");
    expect(cell("Error Log", "K5")?.f).toBeTruthy();
  });
  it("ตั้งค่า: B3, ความยาวเลข, ตาราง alias", () => {
    expect(value("ตั้งค่า", "B3")).toBe("BKKA26");
    expect(["I5", "I6", "I7", "I8", "I9", "I10"].map((r) => value("ตั้งค่า", r))).toEqual([12, 11, 11, 11, 11, 9]);
    expect([value("ตั้งค่า", "Z5"), value("ตั้งค่า", "AA5")]).toEqual(["ALPHA TH", "Alpha Co.,Ltd."]);
  });
  it("อัตรามาตรฐานเหมือนแม่แบบ (ลำดับต่างกันได้) → ไม่แตะ A7:B26", () => {
    const grab = (files: Record<string, Uint8Array>) => strFromU8(files[SHEET_FILES["ตั้งค่า"]]).match(/<c r="[AB](?:[7-9]|1\d|2[0-6])"[\s\S]*?(?:\/>|<\/c>)/g);
    expect(grab(after)).toEqual(grab(before));
  });
});

describe("กรณีพิเศษ", () => {
  it("แก้อัตรามาตรฐานแล้ว: เขียน A7:A26 ใหม่ คงคำอธิบายของอัตราเดิม", () => {
    const out = XLSX.read(buildExport(template, { ...data, settings: { ...data.settings, hawbPrefix: "BKKA27", standardRates: [200, 999, 321] } }), { type: "array" });
    const s = out.Sheets["ตั้งค่า"];
    expect([s.B3?.v, s.A7?.v, s.B7?.v, s.A8?.v, s.B8?.v, s.A9?.v, s.B9?.v, s.A10?.v, s.B10?.v]).toEqual(["BKKA27", 200, "Customs", 999, undefined, 321, "DG", undefined, undefined]);
  }, 60_000);
  it("ปฏิเสธการเขียนทับเซลล์สูตร", () => {
    const xml = '<sheetData><row r="5"><c r="A5" s="1"/><c r="N5"><f>1+1</f></c></row></sheetData>';
    expect(() => applyEdits(xml, new Map([[5, new Map([["N", "x"]])]]), "S")).toThrow("ไม่เขียนทับสูตร: S!N5");
    expect(applyEdits(xml, new Map([[5, new Map<string, string | number | null>([["A", 1], ["C", "x"]])]]), "S"))
      .toBe('<sheetData><row r="5"><c r="A5" s="1"><v>1</v></c><c r="C5" t="inlineStr"><is><t xml:space="preserve">x</t></is></c><c r="N5"><f>1+1</f></c></row></sheetData>');
  });
  it("เกิน 2,000 แถว → แจ้งข้อผิดพลาด", () => {
    expect(() => buildExport(template, { ...data, payments: Array.from({ length: 2001 }, () => good("000001")) })).toThrow(ExportError);
  });
  it("แปลงวันที่", () => {
    expect([dateValue("01/12/2026"), dateValue("2026-12-14"), dateValue("31/02/2026"), dateValue("Dec 1"), dateValue("")]).toEqual([46357, 46370, "31/02/2026", "Dec 1", null]);
  });
});

// สร้างไฟล์ตัวอย่างไว้ตรวจใน Excel จริง: EXPORT_SAMPLE=/path/out.xlsx npx vitest run tests/exporter.test.ts
if (process.env.EXPORT_SAMPLE) {
  it("เขียนไฟล์ตัวอย่างชุด golden", () => {
    const bytes = buildExport(template, {
      payments: golden.payments as PaymentRow[], vouchers: golden.vouchers as VoucherRow[], errorLog: [],
      settings: { ...DEFAULT_SETTINGS, companyAliases: golden.aliases },
    });
    writeFileSync(process.env.EXPORT_SAMPLE!, bytes);
  });
}
