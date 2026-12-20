/**
 * State กลางของแอป บันทึกอัตโนมัติลง IndexedDB (ข้อมูลอยู่ในเครื่องผู้ใช้เท่านั้น)
 * ผลตรวจ (results) คำนวณใหม่ทุกครั้งที่ข้อมูลเปลี่ยน และไม่ถูกบันทึก
 */
import { del, get, set as idbSet } from "idb-keyval";
import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import { readConsol, type ImportResult } from "@/lib/importer";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import type { ErrorLogRow, PaymentRow, Settings, VoucherRow } from "@/lib/types";
import { validate } from "@/lib/validator";

export const STORE_KEY = "petty-cash-checker";

export interface SourceInfo {
  fileName: string;
  sheetName: string;
  headerRow: number;
  importedAt: string;
  warnings: string[];
  /** สรุปการกรองงวดตอนนำเข้า เช่น "Date: 8/Dec/26 • Status: Expenses (152 จาก 13,201 แถว)" */
  filter?: string;
}

export interface PersistedData {
  payments: PaymentRow[];
  vouchers: VoucherRow[];
  errorLog: ErrorLogRow[];
  settings: Settings;
  source: SourceInfo | null;
}

export type ValidationResult = ReturnType<typeof validate>;

export interface PettyCashState extends PersistedData {
  results: ValidationResult;
  /** true เมื่อโหลดข้อมูลเดิมจาก IndexedDB เสร็จ */
  hydrated: boolean;
  /** อ่านไฟล์ Consol แทนที่ Payment List เดิม (ใบ Voucher ที่กรอกไว้ยังอยู่) แล้วตรวจใหม่ */
  importConsol(data: ArrayBuffer | Uint8Array, fileName: string, sheetName?: string): ImportResult;
  /** ใช้ผลอ่านไฟล์ที่ผ่านขั้นกรองงวดแล้ว (rows = แถวที่เลือก) */
  applyImport(result: ImportResult, fileName: string, rows?: PaymentRow[], filter?: string): void;
  addVoucher(row: VoucherRow): void;
  /** บันทึกหลายใบพร้อมกัน (ปุ่ม ✓ ตรงทั้งชุด) */
  addVouchers(rows: VoucherRow[]): void;
  /** ใส่ใบกลับตำแหน่งเดิม (ใช้กับปุ่มเลิกทำ) */
  insertVoucher(index: number, row: VoucherRow): void;
  updateVoucher(index: number, patch: Partial<VoucherRow>): void;
  removeVoucher(index: number): void;
  addErrorLog(row: ErrorLogRow): void;
  insertErrorLog(index: number, row: ErrorLogRow): void;
  updateErrorLog(index: number, patch: Partial<ErrorLogRow>): void;
  removeErrorLog(index: number): void;
  updateSettings(patch: Partial<Settings>): void;
  /** เริ่มงวดใหม่: ล้าง Payment List และ Voucher (เก็บ Error Log และตั้งค่าไว้) */
  startNewPeriod(): void;
}

const EMPTY: PersistedData = { payments: [], vouchers: [], errorLog: [], settings: DEFAULT_SETTINGS, source: null };

const pick = (s: PersistedData): PersistedData => ({
  payments: s.payments, vouchers: s.vouchers, errorLog: s.errorLog, settings: s.settings, source: s.source,
});
const check = (d: PersistedData) => validate(d.payments, d.vouchers, d.settings);

// เซิร์ฟเวอร์ (ตอน Next.js prerender) ไม่มี IndexedDB: ทำเหมือนยังไม่มีข้อมูล
const hasIdb = () => typeof indexedDB !== "undefined";
const idbStorage: StateStorage = {
  getItem: async (name) => (hasIdb() ? ((await get<string>(name)) ?? null) : null),
  setItem: async (name, value) => { if (hasIdb()) await idbSet(name, value); },
  removeItem: async (name) => { if (hasIdb()) await del(name); },
};

const replace = <T>(list: T[], index: number, patch: Partial<T>) =>
  list.map((item, i) => (i === index ? { ...item, ...patch } : item));

export const usePettyCashStore = create<PettyCashState>()(
  persist(
    (set, get): PettyCashState => {
      const commit = (patch: Partial<PersistedData>) => {
        const next = { ...pick(get()), ...patch };
        set({ ...patch, results: check(next) });
      };
      return {
        ...EMPTY,
        results: check(EMPTY),
        hydrated: false,
        importConsol(data, fileName, sheetName) {
          const result = readConsol(data, { sheetName }); // โยน ImportError ก่อนแตะ state
          get().applyImport(result, fileName);
          return result;
        },
        applyImport(result, fileName, rows = result.rows, filter) {
          commit({
            payments: rows,
            source: {
              fileName,
              sheetName: result.sheetName,
              headerRow: result.headerRow,
              importedAt: new Date().toISOString(),
              warnings: result.warnings,
              ...(filter ? { filter } : {}),
            },
          });
        },
        addVoucher: (row) => commit({ vouchers: [...get().vouchers, row] }),
        addVouchers: (rows) => commit({ vouchers: [...get().vouchers, ...rows] }),
        insertVoucher: (index, row) => commit({ vouchers: get().vouchers.toSpliced(index, 0, row) }),
        updateVoucher: (index, patch) => commit({ vouchers: replace(get().vouchers, index, patch) }),
        removeVoucher: (index) => commit({ vouchers: get().vouchers.filter((_, i) => i !== index) }),
        addErrorLog: (row) => commit({ errorLog: [...get().errorLog, row] }),
        insertErrorLog: (index, row) => commit({ errorLog: get().errorLog.toSpliced(index, 0, row) }),
        updateErrorLog: (index, patch) => commit({ errorLog: replace(get().errorLog, index, patch) }),
        removeErrorLog: (index) => commit({ errorLog: get().errorLog.filter((_, i) => i !== index) }),
        updateSettings: (patch) => commit({ settings: { ...get().settings, ...patch } }),
        startNewPeriod: () => commit({ payments: [], vouchers: [], source: null }),
      };
    },
    {
      name: STORE_KEY,
      version: 1,
      storage: createJSONStorage(() => idbStorage),
      partialize: pick,
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<PersistedData>;
        const data: PersistedData = {
          ...pick(current),
          ...saved,
          settings: {
            ...DEFAULT_SETTINGS,
            ...saved.settings,
            lengths: { ...DEFAULT_SETTINGS.lengths, ...saved.settings?.lengths },
          },
        };
        return { ...current, ...data, results: check(data) };
      },
      onRehydrateStorage: () => () => usePettyCashStore.setState({ hydrated: true }),
    },
  ),
);
