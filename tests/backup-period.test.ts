import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BackupError, backupFileName, makeBackup, parseBackup } from "@/lib/backup";
import { looksLikeNewPeriod, staleVoucherCount } from "@/lib/period";
import { DEFAULT_SETTINGS } from "@/lib/settings";

const sample = () => readFileSync("tests/fixtures/consol-sample.xlsx");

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
afterEach(() => { vi.unstubAllGlobals(); });

const voucher = (hawbInput: string) => ({ hawbInput, consigneeInput: "ALPHA DEMO", costAmountInput: 200, jobInput: "" });

describe("ไฟล์สำรอง", () => {
  it("สำรองแล้วกู้คืนได้ข้อมูลครบ และแทนที่ของเดิมทั้งหมด", async () => {
    const { usePettyCashStore: store, persistedData } = await openApp();
    store.getState().importConsol(sample(), "consol.xlsx");
    store.getState().addVoucher(voucher("075001"));
    store.getState().updateSettings({ hawbPrefix: "BKKA27" });
    const text = makeBackup(persistedData(store.getState()));
    store.getState().startNewPeriod();
    store.getState().updateSettings({ hawbPrefix: "X" });

    store.getState().restoreData(parseBackup("﻿" + text).data);
    const s = store.getState();
    expect([s.payments.length, s.vouchers.length, s.settings.hawbPrefix, s.source?.fileName, s.history.length]).toEqual([8, 1, "BKKA27", "consol.xlsx", 0]);
    expect(s.results.payments).toHaveLength(8);
  });

  it("ไฟล์ที่ไม่ใช่ไฟล์สำรอง หรือข้อมูลเสียหาย ถูกปฏิเสธ", () => {
    const data = { payments: [], vouchers: [], errorLog: [], settings: DEFAULT_SETTINGS, source: null, history: [] };
    const ok = JSON.parse(makeBackup(data));
    for (const bad of ["ไม่ใช่ json", "{}", JSON.stringify({ ...ok, app: "other" }), JSON.stringify({ ...ok, version: 2 }),
      JSON.stringify({ ...ok, data: { ...data, vouchers: "x" } }), JSON.stringify({ ...ok, data: { ...data, payments: [{}] } })]) {
      expect(() => parseBackup(bad)).toThrow(BackupError);
    }
    expect(backupFileName(new Date(2026, 11, 20, 9, 5))).toBe("petty-cash-backup-2026-12-20-0905.json");
  });
});

describe("งวด", () => {
  it("เริ่มงวดใหม่เก็บสรุปลงประวัติ ลบ/ใส่กลับได้ และงวดว่างไม่ถูกเก็บ", async () => {
    const { usePettyCashStore: store } = await openApp();
    store.getState().importConsol(sample(), "consol.xlsx");
    store.getState().addVoucher(voucher("075001"));
    const flagged = store.getState().results.payments.filter((r) => r.status === "ตรวจ").length;
    store.getState().startNewPeriod();
    store.getState().startNewPeriod();
    const [row] = store.getState().history;
    expect(store.getState().history).toHaveLength(1);
    expect(row).toMatchObject({ name: "consol.xlsx", rows: 8, flagged, vouchers: 1, vouchersBad: 0 });
    expect(row.claims).toEqual([["BKKA26075001", "SBKKA075001", 200, expect.any(String)]]);
    // นำเข้าไฟล์เดิมอีกหลังปิดงวด = เบิกซ้ำ จนกว่าจะลบงวดนั้นออกจากประวัติ
    store.getState().importConsol(sample(), "consol.xlsx");
    expect(store.getState().results.payments[0].duplicateCheck).toMatch(/^✗ HAWB นี้เบิกไปแล้วในงวดที่ปิด/);
    store.getState().removeHistory(0);
    expect(store.getState().results.payments[0].duplicateCheck).toBe("✓");
    expect(store.getState().history).toEqual([]);
    store.getState().insertHistory(0, row);
    expect(store.getState().history).toEqual([row]);
  });

  it("บอกได้ว่าใบที่ค้างเป็นของงวดเก่าหรือไม่", async () => {
    const { usePettyCashStore: store } = await openApp();
    store.getState().importConsol(sample(), "consol.xlsx");
    const rows = store.getState().payments;
    const count = (inputs: string[]) => staleVoucherCount(rows, inputs.map(voucher), DEFAULT_SETTINGS);
    expect(count([])).toBe(0);
    expect(count(["075001", "075002"])).toBe(0);
    expect(count(["079001", "079002", "075001"])).toBe(2);
    expect([looksLikeNewPeriod(2, 3), looksLikeNewPeriod(1, 2), looksLikeNewPeriod(0, 0)]).toEqual([true, false, false]);
  });
});

describe("หลายแท็บ", () => {
  it("แท็บหนึ่งบันทึก อีกแท็บเห็นตาม ไม่เขียนทับ และไม่แจ้งวนไปมา", async () => {
    vi.stubGlobal("window", globalThis);
    const a = await openApp();
    const b = await openApp();
    let messages = 0;
    const spy = new BroadcastChannel(a.STORE_KEY);
    spy.onmessage = () => { messages += 1; };
    try {
      a.usePettyCashStore.getState().importConsol(sample(), "consol.xlsx");
      await vi.waitFor(() => expect(b.usePettyCashStore.getState().payments).toHaveLength(8));
      b.usePettyCashStore.getState().addVoucher(voucher("075001"));
      await vi.waitFor(() => expect(a.usePettyCashStore.getState().vouchers).toHaveLength(1));
      expect(a.usePettyCashStore.getState().payments).toHaveLength(8);
      await new Promise((r) => setTimeout(r, 200));
      expect(messages).toBeLessThanOrEqual(3);
    } finally {
      spy.close();
      a.closeSync();
      b.closeSync();
    }
  });
});
