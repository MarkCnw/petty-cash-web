import { describe, expect, it } from "vitest";
import { ImportError, importFacets, PASTE_HINT, parsePastedExcelText, parseTsv } from "@/lib/importer";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { validate } from "@/lib/validator";

const HEADER = ["Date", "Pay to", "Description", "Consignee / Customer", "HAWB #/ MAWB #", "Job #", "Flight No.", "Consol #",
  "Cost Amount", "Input VAT", "WHT", "Net Paid (-ve)", "Balance Amount", "Status"];
const tsv = (rows: string[][]) => rows.map((r) => r.join("\t")).join("\r\n") + "\r\n";

/** แบบที่ได้จาก Ctrl+A → Ctrl+C ทั้งชีต: หัวกระดาษบริษัท 6 แถว + หัวตารางแถว 7 + แถว Total */
const SHEET = tsv([
  ["GEODIS (Thailand) Ltd.", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["Air Export — Petty Cash Payment List", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["Period: Dec 2026", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["Printed by Consol", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  HEADER,
  ["8/Dec/26", "Customs", "Customs fee", "ALPHA CO.,LTD.", "BKKA26000001", "SBKKA0012345", "TG100", "C1", "-1,521.00", "0.00", "0.00", "-1,521.00", "10,000.00", "Expense"],
  ["2/Dec/26", "Customs", "Refund", "BETA CO.,LTD.", "075877", "0012345", "TG101", "C2", "(200.00)", "-", "-", "(200.00)", "9,800.00", "Expense"],
  ["08/12/2026", "Airline", "Income", "GAMMA LTD.", "BKKA26000003", "SBKKA0012346", "TG102", "C3", "321.00", "", "", "321.00", "10,121.00", "Income"],
  ["", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["", "", "", "Total", "", "", "", "", "-1,400.00", "", "", "-1,400.00", "", ""],
]);

describe("parseTsv", () => {
  it("แยกคอลัมน์ด้วย Tab แถวด้วย CRLF/LF และตัดบรรทัดว่างท้ายสุด", () => {
    expect(parseTsv("a\tb\r\nc\td\ne\tf\r\n")).toEqual([["a", "b"], ["c", "d"], ["e", "f"]]);
  });
  it("เซลล์ที่ครอบ \"…\" มี Tab ขึ้นบรรทัด และ \"\" ข้างใน", () => {
    const text = 'HAWB\tNote\r\nBKKA1\t"line 1\r\nline 2"\r\nBKKA2\t"say ""hi""\tnow"\r\n"x"\t\r\n';
    expect(parseTsv(text)).toEqual([["HAWB", "Note"], ["BKKA1", "line 1\r\nline 2"], ["BKKA2", 'say "hi"\tnow'], ["x", ""]]);
  });
});

describe("parsePastedExcelText", () => {
  it("Ctrl+A ทั้งชีต: ข้ามหัวกระดาษ 6 แถว หาหัวตารางแถว 7 และตัดแถว Total", () => {
    const r = parsePastedExcelText(SHEET);
    expect(r.headerRow).toBe(7);
    expect(r.rows).toHaveLength(3);
    expect(r.columns.hawbRaw).toBe("E");
    expect(r.warnings).toContain("ตัดแถวสรุปยอดท้ายตาราง 1 แถว");
    expect(r.rows.map((x) => x.consolStatus)).toEqual(["Expense", "Expense", "Income"]);
  });

  it("ตัวเลขมีคอมม่า/วงเล็บ วันที่ 8/Dec/26 และคงเลข 0 นำหน้าของ HAWB / Job #", () => {
    const [a, b, c] = parsePastedExcelText(SHEET).rows;
    expect([a.costAmount, a.netPaid, a.balanceAmount]).toEqual([-1521, -1521, 10000]);
    expect([b.costAmount, b.inputVat, b.wht, b.netPaid]).toEqual([-200, null, null, -200]);
    expect(c.costAmount).toBe(321);
    expect([a.date, b.date, c.date]).toEqual(["08/12/2026", "02/12/2026", "08/12/2026"]);
    expect([b.hawbRaw, b.jobRaw]).toEqual(["075877", "0012345"]);
    expect(typeof a.jobRaw).toBe("string");
  });

  it("เข้า pipeline เดิม: กรองงวดตาม Date/Status และตรวจด้วย validator ได้", () => {
    const r = parsePastedExcelText(SHEET);
    const facets = importFacets(r.rows);
    expect(facets.dates.map((f) => [f.value, f.count])).toEqual([["02/12/2026", 1], ["08/12/2026", 2]]);
    expect(facets.statuses.map((f) => f.value)).toEqual(["Expense", "Income"]);
    expect(validate(r.rows, [], DEFAULT_SETTINGS).payments).toHaveLength(3);
  });

  it("ข้อความธรรมดาที่ไม่ใช่ตาราง → ImportError (ไม่พัง)", () => {
    for (const text of ["", "BKKA26000001", "hello world\nสวัสดี", "a\tb", "a\tb\r\nc\td\r\n"]) {
      expect(() => parsePastedExcelText(text)).toThrow(ImportError);
    }
    expect(() => parsePastedExcelText("just text")).toThrow(PASTE_HINT);
  });
});
