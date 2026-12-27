import { describe, expect, it } from "vitest";
import { companyNormalizer, normCode, stripCompany } from "@/lib/normalize";
import { good, pay, run, voucher } from "./helpers";

const first = (...args: Parameters<typeof run>) => run(...args).payments[0];

describe("normalize", () => {
  it("normCode ตัดช่องว่าง ขีด nbsp และเป็นตัวใหญ่", () => {
    expect(normCode(" bkka26-075 877 ")).toBe("BKKA26075877");
  });
  it("ตัดคำลงท้ายชื่อบริษัท", () => {
    for (const name of ["Alpha Co.,Ltd.", "ALPHA CO., LTD", "Alpha Company Limited", "Alpha Limited", "ALPHA LTD."])
      expect(stripCompany(name)).toBe("ALPHA");
  });
  it("ไม่ตัด LTD ที่ติดอยู่ในคำ (ตามสูตร Excel)", () => {
    expect(stripCompany("BOLTD")).toBe("BOLTD");
  });
  it("ใช้ตาราง alias", () => {
    expect(companyNormalizer({ "ALPHA TH": "Alpha Co.,Ltd." })("alpha th ltd")).toBe("ALPHA");
  });
});

describe("ชนิดและรูปแบบ HAWB", () => {
  it.each([
    ["BKKA26075877", "BKKA", "✓"],
    ["BKKA2607587", "BKKA", "✗ รูปแบบผิด (ยาว 11 ตัว)"],
    ["BKKA2607587X", "BKKA", "✗ รูปแบบผิด (มีตัวอักษร X ปนในตัวเลข)"],
    ["S2601234567", "S", "✓ (แบบ S)"],
    ["S26012345", "S", "✗ รูปแบบ S ผิด (ยาว 9 ตัว)"],
    ["217-90000002", "MAWB", "✓ (MAWB)"],
    ["BKK12345678", "BKK", "– ตรวจเอง (BKK)"],
    ["BKK123", "BKK", "⚠ BKK ความยาวผิดปกติ (6 ตัว)"],
    ["KTH2612345", "อื่นๆ", "– ตรวจเอง"],
    ["XYZ1", "อื่นๆ", "⚠ HAWB ขึ้นต้นไม่ตรงแบบที่รู้จัก"],
  ])("%s", (hawb, type, format) => {
    const r = first([pay(hawb, "SBKKA075877", -200)]);
    expect([r.hawbType, r.hawbFormat]).toEqual([type, format]);
  });
  it("ไม่มี HAWB แต่เป็นรายจ่าย", () => {
    expect(first([pay("", "", -200)]).hawbFormat).toBe("⚠ ไม่มี HAWB");
    expect(first([pay("", "", 5000)]).hawbFormat).toBe("");
  });
});

describe("Job # และการจับคู่", () => {
  it.each([
    ["", "⚠ ไม่มี Job #"],
    ["SBKKA075877", "✓"],
    ["SBKKA0758", "✗ Job # ผิด (ยาว 9 ตัว)"],
    ["B01234567", "✓ (แบบ B0)"],
    ["B0123", "✗ Job # B0 ผิด (ยาว 5 ตัว)"],
    ["ABC", "⚠ Job # รูปแบบไม่รู้จัก"],
  ])("Job '%s'", (job, expected) => {
    expect(first([pay("BKKA26075877", job, -200)]).jobFormat).toBe(expected);
  });
  it("6 หลักท้ายต้องตรง", () => {
    expect(first([pay("BKKA26075877", "SBKKA075878", -200)]).hawbJobMatch).toBe("✗ HAWB ไม่ตรงกับ Job # …075877 ≠ …075878");
    expect(first([pay("BKKA26075877", "B01234567", -200)]).hawbJobMatch).toBe("⚠ BKKA แต่ Job # ไม่ใช่ SBKKA");
    expect(first([pay("21790000002", "SBKKA000001", -200)]).hawbJobMatch).toBe("– MAWB ไม่จับคู่");
  });
});

describe("ขัดแย้ง / ซ้ำ / ยอด", () => {
  it("Job # เดียวกัน HAWB ต่างกัน", () => {
    const r = first([good("000001"), pay("BKKA26000002", "SBKKA000001", -200)]);
    expect(r.conflictCheck).toBe("⚠ Job # เดียวกัน HAWB ต่างกัน");
  });
  it("HAWB เดียวกัน Job # ต่างกัน", () => {
    const r = first([good("000001"), pay("BKKA26000001", "SBKKA000009", -200)]);
    expect(r.conflictCheck).toBe("⚠ HAWB เดียวกัน Job # ต่างกัน");
  });
  it("MAWB ใช้หลาย Job ได้ แต่ Consol # ต้องเดียวกัน", () => {
    const rows = (a: string, b: string) => [
      pay("21790000002", "SBKKA000001", -200, { consolNo: a }),
      pay("21790000002", "SBKKA000002", -200, { consolNo: b }),
    ];
    expect(first(rows("C1", "C1")).conflictCheck).toBe("✓");
    expect(first(rows("C1", "")).conflictCheck).toBe("✓");
    expect(first(rows("C1", "C2")).conflictCheck).toBe("⚠ MAWB เดียวกัน Consol # ต่างกัน");
  });
  it("HAWB หนึ่งเลขต้องมีแถวเดียว แม้ยอดหรือ Description ต่างกัน (สูตร Excel นับเฉพาะที่เหมือนกันครบ 4 ช่อง)", () => {
    const excel = { extraChecks: false };
    const second = [good("000001"), good("000001", -200, { description: "OT" }), good("000001", -321)];
    expect(second.map((r) => first([good("000001"), r]).duplicateCheck)).toEqual(Array(3).fill("⚠ พบ HAWB ซ้ำ 2 แถว"));
    expect(second.map((r) => first([good("000001"), r], [], excel).duplicateCheck)).toEqual(["⚠ พบ HAWB ซ้ำ 2 แถว", "✓", "✓"]);
  });
  it("ยอดมาตรฐาน", () => {
    expect(first([good("000001", -471, { description: "Freight" })]).amountCheck).toBe("✓");
    expect(first([good("000001", -999, { description: "Freight" })]).amountCheck).toBe("⚠ ยอดไม่มาตรฐาน");
    expect(first([good("000001", 0)]).amountCheck).toBe("✗ ยอดเงินเป็น 0");
    expect(first([good("000001", 0)], [], { extraChecks: false }).amountCheck).toBe("– รายการรับเงิน");
  });
});

describe("ใบ Voucher / ยอดคงเหลือ / สถานะ", () => {
  it("รายจ่ายที่ไม่มีใบถูกตั้งธง แม้ยังไม่ได้กรอกใบเลย", () => {
    const r = first([good("000001")]);
    expect(r.voucherMatch).toBe("✗ ไม่พบ HAWB ในเอกสารอีกชุด (ไม่มีใบ Voucher)");
    expect(r.status).toBe("ตรวจ");
  });
  it("มีใบครบ = OK", () => {
    expect(first([good("000001")], [voucher("000001", "ALPHA", 200)]).status).toBe("OK");
    expect(first([good("000001")], [voucher("000001")]).paperCheck).toBe("⚠ ใบกระดาษ: ยังไม่ได้กรอกตามใบ: ชื่อบริษัท, ยอดเงิน");
  });
  it("ยอดคงเหลือต่อเนื่อง", () => {
    const rows = [pay("", "", 1000, { balanceAmount: 1000 }), good("000001", -200, { balanceAmount: 800 }), good("000002", -200, { balanceAmount: 700 })];
    const r = run(rows, [voucher("000001", "ALPHA", 200), voucher("000002", "ALPHA", 200)]).payments;
    expect(r.map((x) => x.balanceCheck)).toEqual(["–", "✓", "✗ ไม่ต่อเนื่อง (ควรเป็น 600.00)"]);
    expect(r.map((x) => x.status)).toEqual(["OK", "OK", "ตรวจ"]);
  });
  it("แถวว่างไม่มีสถานะ", () => {
    expect(first([pay("", "", null, { consignee: "", description: "" })]).status).toBe("");
    expect(first([pay("", "", null)]).amountCheck).toBe("✗ ไม่มีทั้ง HAWB และยอดเงิน");
  });
  it("รับ 2,000 แถวได้เร็ว", () => {
    const rows = Array.from({ length: 2000 }, (_, i) => good(String(70000 + i).padStart(6, "0")));
    const vouchers = rows.map((_, i) => voucher(String(70000 + i).padStart(6, "0"), "ALPHA", 200));
    const started = performance.now();
    expect(run(rows, vouchers).payments.every((r) => r.status === "OK")).toBe(true);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
