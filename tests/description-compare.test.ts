/** HAWB ถูกแต่ Description ผิด — เทียบหมวดในไฟล์กับใบกระดาษ (ยึดใบกระดาษเป็นหลัก) */
import { describe, expect, it } from "vitest";
import { BackupError, makeBackup, parseBackup } from "@/lib/backup";
import { autoErrorLog, autoIssue, consolEmail, voucherErrorTypeFor } from "@/lib/error-log";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { summarize } from "@/lib/summary";
import type { VoucherRow } from "@/lib/types";
import { descriptionLabel } from "@/lib/charges";
import { combinedDescription } from "@/lib/validator";
import { pendingVouchers, voucherFromPending } from "@/lib/voucher-queue";
import { good, run, voucher } from "./helpers";

const file = (description: string, cost: number, n = "075284") => good(n, cost, { description });
const paper = (descriptionInput: string | undefined, amount: number, n = "075284"): VoucherRow => ({ ...voucher(n, "ALPHA", amount), descriptionInput });
const compare = (description: string, cost: number, desc: string | undefined, amount: number) =>
  run([file(description, cost)], [paper(desc, amount)]).vouchers[0];

describe("เทียบ Description ในใบกับในไฟล์", () => {
  it("ตรงกัน ไม่สนตัวพิมพ์ ช่องว่าง และลำดับหมวด", () => {
    expect(compare("Customs+DG", -521, "Customs+DG", 521).summary).toBe("✓ ตรงทั้งหมด");
    expect(compare(" dg + customs ", -521, "Customs+DG", 521).descriptionResult).toBe("✓");
  });
  it("เลขถูก ยอดเท่ากัน แต่หมวดผิด: OT กับ Customs", () => {
    const r = compare("OT", -200, "Customs", 200);
    expect([r.hawbResult, r.costResult, r.descriptionResult]).toEqual(["✓", "✓", "✗ Description ไม่ตรงกัน (ใบ Customs / Excel OT)"]);
    expect(r.summary).toBe("✗ Description ไม่ตรงกัน (ใบ Customs / Excel OT)");
    expect(compare("OT+DG", -521, "Customs+DG", 521).descriptionResult).toBe("✗ Description ไม่ตรงกัน (ใบ Customs+DG / Excel OT+DG)");
  });
  it("หมวดขาดและยอดขาด บอกทั้งสองอย่าง", () => {
    expect(compare("Customs", -200, "Customs+DG", 521).summary)
      .toBe("✗ Description ไม่ตรงกัน (ใบ Customs+DG / Excel Customs) • Cost Amount ไม่ตรงกัน (Excel ขาด 321.00)");
  });
  it("ในไฟล์พิมพ์ผิดหรือเว้นว่าง", () => {
    expect(compare("Custom", -200, "Customs", 200).descriptionResult).toBe("✗ Description ไม่ตรงกัน (ใบ Customs / Excel Custom)");
    expect(compare("", -200, "Customs", 200).descriptionResult).toBe("✗ Description ไม่ตรงกัน (ใบ Customs / Excel ว่าง)");
  });
  it("ใบที่บันทึกก่อนมีช่องนี้ไม่ถูกแจ้งว่าผิดย้อนหลัง", () => {
    const old = compare("OT", -200, undefined, 200);
    expect([old.descriptionResult, old.summary, old.excelDescription]).toEqual(["", "✓ ตรงทั้งหมด", "OT"]);
  });
  it("ไม่พบ HAWB = ยังเทียบ Description ไม่ได้", () => {
    expect(run([file("OT", -200)], [paper("Customs", 200, "999999")]).vouchers[0].descriptionResult).toBe("–");
  });
  it("HAWB เดียวหลายแถว รวมหมวดก่อนเทียบ", () => {
    const rows = [file("DG", -321), file("Customs", -200)];
    expect(combinedDescription(rows)).toBe("Customs+DG");
    expect(run(rows, [paper("Customs+DG", 521)]).vouchers[0].summary).toBe("✓ ตรงทั้งหมด");
    expect(combinedDescription([file("Customs", -200), file("Custom", -200)])).toBe("Customs / Custom");
  });
  it("แถวรับเงินของ HAWB เดียวกันไม่ถูกนับเป็นหมวด", () => {
    expect(combinedDescription([file("Customs", -200), file("Refund", 50)])).toBe("Customs");
  });
});

describe("Description ในไฟล์ต้องเป็น Customs / OT / DG", () => {
  const check = (description: string, cost = -200) => run([file(description, cost)], [paper(undefined, 200)]).payments[0];
  it("พิมพ์ผิดหรือเว้นว่างขึ้นเตือนตั้งแต่นำเข้า", () => {
    expect(check("Customs").descriptionCheck).toBe("✓");
    expect(check("Custom").descriptionCheck).toBe("⚠ Description ไม่ใช่ Customs / OT / DG (ในไฟล์: Custom)");
    expect(check("  ").descriptionCheck).toBe("⚠ ไม่ได้ระบุ Description");
    expect([check("Customs").status, check("Custom").status]).toEqual(["OK", "ตรวจ"]);
  });
  it("รายการรับเงิน แถวไม่มี HAWB และโหมดสูตร Excel ไม่ตรวจข้อนี้", () => {
    expect(check("Received", 20000).descriptionCheck).toBe("");
    expect(run([{ ...file("Stamp", -200), hawbRaw: "" }]).payments[0].descriptionCheck).toBe("");
    expect(run([file("Custom", -200)], [], { descriptionRates: false }).payments[0].descriptionCheck).toBe("");
  });
  it("ชื่อหมวดมาตรฐาน", () => {
    expect([descriptionLabel("dg+OT+customs"), descriptionLabel("Custom"), descriptionLabel("")]).toEqual(["Customs+OT+DG", null, null]);
  });
});

describe("รายการรอตรวจและปุ่มตรง", () => {
  it("แสดง Description ในไฟล์ และจำเป็นค่าของใบเมื่อกดตรง", () => {
    const rows = [file("dg+customs", -521)];
    const [item] = pendingVouchers(rows, run(rows).payments);
    expect([item.description, voucherFromPending(item).descriptionInput]).toEqual(["Customs+DG", "Customs+DG"]);
  });
  it("คำที่พิมพ์ผิดในไฟล์ไม่ถูกจำเป็นค่าของใบ พอ Consol แก้แล้วให้เลือก Description ตามใบ ไม่ใช่ขึ้นว่าผิด", () => {
    const rows = [file("Custom", -200)];
    const [item] = pendingVouchers(rows, run(rows).payments);
    const saved = voucherFromPending(item);
    expect([item.description, saved.descriptionInput]).toEqual(["Custom", ""]);
    expect(run([file("Customs", -200)], [saved]).vouchers[0].summary).toBe("⚠ ยังไม่ได้กรอกตามใบ: Description");
  });
});

describe("Error Log และการแจ้งทีม Consol", () => {
  const wrong = run([file("OT", -200)], [paper("Customs", 200)]);
  it("ประเภท Description ผิด พร้อมบอกว่าใบกับไฟล์ต่างกันอย่างไร", () => {
    expect(voucherErrorTypeFor(wrong.vouchers[0])).toBe("Description ผิด");
    expect(autoErrorLog("BKKA26075284", wrong.payments, wrong.vouchers))
      .toEqual({ errorType: "Description ผิด", detail: "✗ Description ไม่ตรงกัน (ใบ Customs / Excel OT)" });
  });
  it("ไฟล์เตือนเรื่องยอด แต่ใบบอกว่าหมวดผิด = ใช้ Description เป็นต้นเหตุ", () => {
    const r = run([file("Customs", -521)], [paper("Customs+DG", 521)]);
    expect(autoErrorLog("BKKA26075284", r.payments, r.vouchers)).toEqual({
      errorType: "Description ผิด",
      detail: "✗ Description ไม่ตรงกัน (ใบ Customs+DG / Excel Customs) • ⚠ ยอดไม่ตรงประเภท (Customs ควรเป็น 200.00)",
    });
  });
  it("ใบที่ผิดเรื่องอื่นได้ประเภทตามจริง ไม่ใช่ไม่ลงใน Excel ทั้งหมด", () => {
    const type = (v: VoucherRow) => { const r = run([file("Customs", -200)], [v]); return autoErrorLog(r.vouchers[0].expandedHawb, r.payments, r.vouchers).errorType; };
    expect(type(voucher("075284", "ALPHA", 250))).toBe("ยอดเงินผิด");
    expect(type(voucher("075284", "BETA", 200))).toBe("ชื่อบริษัทไม่ตรง");
    expect(type(voucher("999999", "ALPHA", 200))).toBe("มีใบ Voucher แต่ไม่ลงใน Excel");
    expect(type(voucher("075284", "ALPHA", 200))).toBe("อื่นๆ");
  });
  it("สถานะยังมีปัญหาจนกว่าไฟล์ใหม่จะตรงกับใบ", () => {
    expect(autoIssue("BKKA26075284", wrong.payments, wrong.vouchers)).toBe("✗ Description ไม่ตรงกัน (ใบ Customs / Excel OT)");
    const fixed = run([file("Customs", -200)], [paper("Customs", 200)]);
    expect(autoIssue("BKKA26075284", fixed.payments, fixed.vouchers)).toBe("ไม่พบปัญหาแล้ว (ผ่าน)");
  });
  it("ข้อความแจ้งทีม Consol บอกค่าที่ถูกตามใบ", () => {
    expect(consolEmail([file("OT", -200)], wrong.payments, [paper("Customs", 200)], wrong.vouchers))
      .toContain("1. HAWB BKKA26075284 (ALPHA) : Description ไม่ตรงกัน (ใบ Customs / Excel OT)");
  });
  it("นับใน Dashboard แยกฝั่งไฟล์กับฝั่งใบ", () => {
    const rows = [file("OT", -200), file("Custom", -200, "075285")], vouchers = [paper("Customs", 200)];
    const r = run(rows, vouchers);
    const count = (label: string) => summarize(rows, r.payments, vouchers, r.vouchers).categories.find((c) => c.label === label)?.count;
    expect([count("Description ผิด / ไม่มี"), count("ใบ Voucher: Description ไม่ตรง")]).toEqual([1, 1]);
  });
});

describe("ไฟล์สำรอง", () => {
  const data = (vouchers: unknown[]) => makeBackup({ payments: [], vouchers: vouchers as VoucherRow[], errorLog: [], settings: DEFAULT_SETTINGS, source: null, history: [] });
  it("เก็บและคืน Description ของใบ และยังเปิดไฟล์รุ่นเก่าได้", () => {
    expect(parseBackup(data([paper("Customs", 200)])).data.vouchers[0].descriptionInput).toBe("Customs");
    expect(parseBackup(data([voucher("075284", "ALPHA", 200)])).data.vouchers[0].descriptionInput).toBeUndefined();
    expect(() => parseBackup(data([{ ...voucher("075284"), descriptionInput: 5 }]))).toThrow(BackupError);
  });
});
