import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ErrorLogRow } from "@/lib/types";

const sample = () => readFileSync("tests/fixtures/consol-sample.xlsx");

/** โหลดโมดูลใหม่ = เหมือนเปิดหน้าเว็บใหม่ (IndexedDB ยังอยู่) */
async function openApp() {
  vi.resetModules();
  const mod = await import("@/store/usePettyCashStore");
  await mod.usePettyCashStore.persist.rehydrate();
  return mod;
}

beforeEach(async () => {
  vi.resetModules();
  await (await import("idb-keyval")).clear();
});

describe("usePettyCashStore", () => {
  it("นำเข้าไฟล์แล้วตรวจอัตโนมัติ", async () => {
    const { usePettyCashStore: store } = await openApp();
    expect(store.getState().hydrated).toBe(true);
    const result = store.getState().importConsol(sample(), "consol.xlsx");
    const s = store.getState();
    expect(result.rows).toHaveLength(8);
    expect(s.source).toMatchObject({ fileName: "consol.xlsx", sheetName: "Payment List", headerRow: 1, warnings: [] });
    expect(s.results.payments).toHaveLength(8);
    expect(s.results.payments.every((r) => r.voucherMatch.startsWith("✗"))).toBe(true);
    expect(s.results.payments[3].hawbJobMatch).toMatch(/^✗ HAWB ไม่ตรงกับ Job #/);
  });

  it("เพิ่ม / แก้ / ลบใบ Voucher แล้วตรวจใหม่ทันที", async () => {
    const { usePettyCashStore: store } = await openApp();
    store.getState().importConsol(sample(), "consol.xlsx");
    store.getState().addVoucher({ hawbInput: "075001", consigneeInput: "ALPHA DEMO", costAmountInput: 250, jobInput: "" });
    let s = store.getState();
    expect([s.results.payments[0].status, s.results.vouchers[0].costResult]).toEqual(["ตรวจ", "✗ Cost Amount ไม่ตรงกัน (Excel ขาด 50.00)"]);
    store.getState().updateVoucher(0, { costAmountInput: 200 });
    expect(store.getState().results.vouchers[0].summary).toBe("✓ ตรงทั้งหมด");
    expect(store.getState().results.payments[0].status).toBe("OK");
    store.getState().removeVoucher(0);
    s = store.getState();
    expect([s.vouchers.length, s.results.payments[0].status]).toEqual([0, "ตรวจ"]);
  });

  it("แก้ตั้งค่าแล้วตรวจใหม่", async () => {
    const { usePettyCashStore: store } = await openApp();
    store.getState().importConsol(sample(), "consol.xlsx");
    expect(store.getState().results.payments[5].amountCheck).toMatch(/^⚠ ยอดไม่ตรงประเภท/);
    store.getState().updateSettings({ descriptionRates: false, standardRates: [...store.getState().settings.standardRates, 275] });
    expect(store.getState().results.payments[5].amountCheck).toBe("✓");
  });

  it("นำเข้าไม่สำเร็จ: ข้อมูลเดิมไม่เปลี่ยน", async () => {
    const { usePettyCashStore: store } = await openApp();
    store.getState().importConsol(sample(), "consol.xlsx");
    expect(() => store.getState().importConsol(new TextEncoder().encode("Date,Amount\n1,2"), "bad.csv")).toThrow();
    expect([store.getState().payments.length, store.getState().source?.fileName]).toEqual([8, "consol.xlsx"]);
  });

  it("Error Log และเริ่มงวดใหม่", async () => {
    const { usePettyCashStore: store } = await openApp();
    store.getState().importConsol(sample(), "consol.xlsx");
    const log: ErrorLogRow = {
      foundDate: "2026-12-14", batchName: "ธ.ค. 2026", hawb: "BKKA26075004", errorType: "Job # ผิด", detail: "",
      notifiedDate: "2026-12-14", resolvedDate: "", rejectRounds: 1, period: "หลัง",
    };
    store.getState().addErrorLog(log);
    store.getState().updateErrorLog(0, { resolvedDate: "2026-12-16" });
    expect(store.getState().errorLog[0].resolvedDate).toBe("2026-12-16");
    store.getState().addVoucher({ hawbInput: "075001", consigneeInput: "", costAmountInput: 200, jobInput: "" });
    store.getState().startNewPeriod();
    const s = store.getState();
    expect([s.payments.length, s.vouchers.length, s.source, s.errorLog.length, s.results.payments.length]).toEqual([0, 0, null, 1, 0]);
    store.getState().removeErrorLog(0);
    expect(store.getState().errorLog).toEqual([]);
  });

  it("บันทึกลง IndexedDB และกลับมาครบหลังเปิดหน้าใหม่", async () => {
    const first = await openApp();
    const { STORE_KEY } = first;
    let store = first.usePettyCashStore;
    store.getState().importConsol(sample(), "consol.xlsx");
    store.getState().addVoucher({ hawbInput: "075001", consigneeInput: "ALPHA DEMO", costAmountInput: 200, jobInput: "" });
    // ข้อมูลตัวอย่างเป็นปี 26 จึงปิดกฎเลขขึ้นต้น ไม่งั้นรหัส BKKA27 จะทำให้ทุกแถวขึ้น ✗
    store.getState().updateSettings({ hawbPrefix: "BKKA27", hawbLeadingZero: false });
    const { get } = await import("idb-keyval");
    await vi.waitFor(async () => expect(await get(STORE_KEY)).toContain("BKKA27"));
    const saved = JSON.parse((await get<string>(STORE_KEY))!);
    expect(Object.keys(saved.state).sort()).toEqual(["checkTime", "errorLog", "history", "paperAlerts", "payments", "settings", "source", "vouchers"]);

    ({ usePettyCashStore: store } = await openApp());
    const s = store.getState();
    expect([s.payments.length, s.vouchers.length, s.settings.hawbPrefix, s.source?.fileName]).toEqual([8, 1, "BKKA27", "consol.xlsx"]);
    expect([s.settings.lengths.bkka, s.settings.hawbLeadingZero]).toEqual([12, false]);
    expect(s.results.payments[0].status).toBe("OK");
  });

  it("ไม่มี IndexedDB (ตอน prerender บนเซิร์ฟเวอร์) ก็ใช้งานได้", async () => {
    const idb = globalThis.indexedDB;
    // @ts-expect-error จำลองสภาพแวดล้อมเซิร์ฟเวอร์
    delete globalThis.indexedDB;
    try {
      const { usePettyCashStore: store } = await openApp();
      store.getState().importConsol(sample(), "consol.xlsx");
      expect(store.getState().payments).toHaveLength(8);
    } finally {
      globalThis.indexedDB = idb;
    }
  });
});

describe("นำเข้าแบบกรองงวด และบันทึกทั้งชุด", () => {
  it("applyImport ใช้เฉพาะแถวที่เลือก และจำสรุปการกรอง", async () => {
    const { usePettyCashStore: store } = await openApp();
    const { readConsol, filterRows } = await import("@/lib/importer");
    const result = readConsol(sample());
    const rows = filterRows(result.rows, { dates: ["01/12/2026", "02/12/2026"], statuses: null });
    store.getState().applyImport(result, "consol.xlsx", rows, "Date: 01/12/2026, 02/12/2026 (2 จาก 8 แถว)");
    const s = store.getState();
    expect([s.payments.length, s.results.payments.length, s.source?.filter]).toEqual([2, 2, "Date: 01/12/2026, 02/12/2026 (2 จาก 8 แถว)"]);
  });
  it("addVouchers บันทึกหลายใบในครั้งเดียว", async () => {
    const { usePettyCashStore: store } = await openApp();
    store.getState().importConsol(sample(), "consol.xlsx");
    store.getState().addVouchers([
      { hawbInput: "075001", consigneeInput: "", costAmountInput: 200, jobInput: "" },
      { hawbInput: "075002", consigneeInput: "", costAmountInput: 321, jobInput: "" },
    ]);
    expect(store.getState().results.payments.slice(0, 2).map((r) => r.voucherMatch)).toEqual(["✓", "✓"]);
  });
  it("Error Log ทีละหลายรายการ: บันทึก / ปิดเรื่อง / เลิกทำ", async () => {
    const { usePettyCashStore: store } = await openApp();
    const row = (hawb: string): ErrorLogRow => ({
      foundDate: "2026-12-20", batchName: "", hawb, errorType: "อื่นๆ", detail: "", notifiedDate: "2026-12-20", resolvedDate: "", rejectRounds: null, period: "หลัง",
    });
    store.getState().addErrorLog(row("A"));
    store.getState().addErrorLogs([row("B"), row("C"), row("D")]);
    expect(store.getState().errorLog.map((e) => e.hawb)).toEqual(["A", "B", "C", "D"]);
    store.getState().patchErrorLogs([1, 3], { resolvedDate: "2026-12-21" });
    expect(store.getState().errorLog.map((e) => e.resolvedDate)).toEqual(["", "2026-12-21", "", "2026-12-21"]);
    store.getState().removeErrorLogs([1, 2, 3]);
    expect(store.getState().errorLog.map((e) => e.hawb)).toEqual(["A"]);
  });
});
