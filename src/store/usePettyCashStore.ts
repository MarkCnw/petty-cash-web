/**
 * State กลางของแอป บันทึกอัตโนมัติลง IndexedDB (ข้อมูลอยู่ในเครื่องผู้ใช้เท่านั้น)
 * ผลตรวจ (results) คำนวณใหม่ทุกครั้งที่ข้อมูลเปลี่ยน และไม่ถูกบันทึก
 */
import { del, get, set as idbSet } from "idb-keyval";
import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import { readConsol, type ImportResult } from "@/lib/importer";
import { addTick } from "@/lib/check-time";
import { addAlert } from "@/lib/paper-hawb";
import { addPeriod, periodSummary } from "@/lib/period";
import { DEFAULT_SETTINGS, ERROR_TYPES } from "@/lib/settings";
import { fillSheetRows } from "@/lib/sheet-row";
import type { CheckTime, ErrorLogRow, PaperAlert, PaymentRow, PeriodSummary, Settings, VoucherRow } from "@/lib/types";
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
  /** สรุปของงวดที่ปิดไปแล้ว เก่า → ใหม่ */
  history: PeriodSummary[];
  /** คำเตือนตอนพิมพ์จากใบของงวดนี้ (ไฟล์สำรองรุ่นเก่าไม่มี) */
  paperAlerts?: PaperAlert[];
  checkTime?: CheckTime | null;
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
  notePaperAlert(alert: PaperAlert): void;
  /** ผู้ตรวจพิมพ์เลขจากใบ: นับเป็นเวลาที่กำลังตรวจ */
  touchCheck(): void;
  addErrorLog(row: ErrorLogRow): void;
  /** บันทึกหลายรายการพร้อมกัน (ปุ่มบันทึกทุกปัญหา) */
  addErrorLogs(rows: ErrorLogRow[]): void;
  insertErrorLog(index: number, row: ErrorLogRow): void;
  updateErrorLog(index: number, patch: Partial<ErrorLogRow>): void;
  /** แก้หลายรายการด้วยค่าเดียวกัน (ปุ่มปิดเรื่องที่แก้แล้ว) */
  patchErrorLogs(indexes: number[], patch: Partial<ErrorLogRow>): void;
  removeErrorLog(index: number): void;
  /** ลบหลายรายการ (ใช้กับปุ่มเลิกทำของการบันทึกทีเดียวหลายรายการ) */
  removeErrorLogs(indexes: number[]): void;
  updateSettings(patch: Partial<Settings>): void;
  /** เริ่มงวดใหม่: เก็บสรุปงวดเดิมลงประวัติ แล้วล้าง Payment List และ Voucher (เก็บ Error Log และตั้งค่าไว้) */
  startNewPeriod(): void;
  removeHistory(index: number): void;
  insertHistory(index: number, row: PeriodSummary): void;
  /** แทนที่ข้อมูลทั้งหมดด้วยข้อมูลจากไฟล์สำรอง แล้วตรวจใหม่ */
  restoreData(data: PersistedData): void;
}

const EMPTY: PersistedData = { payments: [], vouchers: [], errorLog: [], settings: DEFAULT_SETTINGS, source: null, history: [], paperAlerts: [], checkTime: null };

export const persistedData = (s: PersistedData): PersistedData => ({
  payments: s.payments, vouchers: s.vouchers, errorLog: s.errorLog, settings: s.settings, source: s.source, history: s.history,
  paperAlerts: s.paperAlerts ?? [],
  checkTime: s.checkTime ?? null,
});
const check = (d: PersistedData) => validate(d.payments, d.vouchers, d.settings, d.history);

/** ข้อมูลที่โหลดมา (IndexedDB / ไฟล์สำรอง) อาจเป็นรุ่นเก่า: เติมช่องที่ยังไม่มีจาก base */
const normalize = (saved: Partial<PersistedData>, base: PersistedData): PersistedData => ({
  ...base,
  ...saved,
  payments: fillSheetRows(saved.payments ?? base.payments, saved.source?.headerRow, Boolean(saved.source?.filter)),
  settings: {
    ...DEFAULT_SETTINGS,
    ...saved.settings,
    // ประเภทที่เพิ่มในรุ่นใหม่ (เช่น Description ผิด) ต้องมีให้เลือกแม้บันทึกไว้ด้วยรุ่นเก่า
    errorTypes: [...new Set([...ERROR_TYPES, ...(saved.settings?.errorTypes ?? [])])],
    lengths: { ...DEFAULT_SETTINGS.lengths, ...saved.settings?.lengths },
  },
});

// หลายแท็บ: แท็บที่บันทึกแจ้งแท็บอื่นให้โหลดใหม่ ไม่งั้นแท็บที่ถือข้อมูลเก่าจะเขียนทับ
const channel = typeof window !== "undefined" && typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(STORE_KEY) : null;
/** บันทึกลงเครื่องไม่สำเร็จ (พื้นที่เต็ม / โหมดส่วนตัว): หน้าเว็บต้องบอกผู้ใช้ ไม่งั้นข้อมูลหายตอนปิดเว็บ */
export const useSaveStatus = create<{ failed: boolean }>()(() => ({ failed: false }));

/** ค่าล่าสุดที่อยู่ใน IndexedDB ตามที่แท็บนี้รู้ — ไม่เปลี่ยนก็ไม่เขียนและไม่แจ้งใคร (กันแจ้งวนไปมา) */
let stored: string | null = null;

// เซิร์ฟเวอร์ (ตอน Next.js prerender) ไม่มี IndexedDB: ทำเหมือนยังไม่มีข้อมูล
const hasIdb = () => typeof indexedDB !== "undefined";
const idbStorage: StateStorage = {
  getItem: async (name) => (hasIdb() ? (stored = (await get<string>(name)) ?? null) : null),
  setItem: async (name, value) => {
    if (!hasIdb() || value === stored) return;
    stored = value;
    try {
      await idbSet(name, value);
      if (useSaveStatus.getState().failed) useSaveStatus.setState({ failed: false });
    } catch (error) {
      stored = null;
      useSaveStatus.setState({ failed: true });
      throw error;
    }
    channel?.postMessage("changed");
  },
  removeItem: async (name) => { if (hasIdb()) await del(name); },
};

const replace = <T>(list: T[], index: number, patch: Partial<T>) =>
  list.map((item, i) => (i === index ? { ...item, ...patch } : item));

export const usePettyCashStore = create<PettyCashState>()(
  persist(
    (set, get): PettyCashState => {
      const commit = (patch: Partial<PersistedData>) => {
        const next = { ...persistedData(get()), ...patch };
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
        addVoucher: (row) => commit({ vouchers: [...get().vouchers, row], checkTime: addTick(get().checkTime) }),
        addVouchers: (rows) => commit({ vouchers: [...get().vouchers, ...rows], checkTime: addTick(get().checkTime) }),
        touchCheck: () => commit({ checkTime: addTick(get().checkTime) }),
        insertVoucher: (index, row) => commit({ vouchers: get().vouchers.toSpliced(index, 0, row) }),
        updateVoucher: (index, patch) => commit({ vouchers: replace(get().vouchers, index, patch) }),
        removeVoucher: (index) => commit({ vouchers: get().vouchers.filter((_, i) => i !== index) }),
        notePaperAlert: (alert) => commit({ paperAlerts: addAlert(get().paperAlerts ?? [], alert), checkTime: addTick(get().checkTime) }),
        addErrorLog: (row) => commit({ errorLog: [...get().errorLog, row] }),
        addErrorLogs: (rows) => commit({ errorLog: [...get().errorLog, ...rows] }),
        insertErrorLog: (index, row) => commit({ errorLog: get().errorLog.toSpliced(index, 0, row) }),
        updateErrorLog: (index, patch) => commit({ errorLog: replace(get().errorLog, index, patch) }),
        patchErrorLogs: (indexes, patch) => {
          const set = new Set(indexes);
          commit({ errorLog: get().errorLog.map((row, i) => (set.has(i) ? { ...row, ...patch } : row)) });
        },
        removeErrorLog: (index) => commit({ errorLog: get().errorLog.filter((_, i) => i !== index) }),
        removeErrorLogs: (indexes) => {
          const drop = new Set(indexes);
          commit({ errorLog: get().errorLog.filter((_, i) => !drop.has(i)) });
        },
        updateSettings: (patch) => commit({ settings: { ...get().settings, ...patch } }),
        startNewPeriod: () => {
          const { payments, vouchers, settings, source, history } = get();
          const name = source ? [source.fileName, source.filter].filter(Boolean).join(" • ") : "";
          commit({
            payments: [],
            vouchers: [],
            source: null,
            paperAlerts: [],
            checkTime: null,
            history: payments.length ? addPeriod(history, periodSummary(payments, vouchers, settings, name, history)) : history,
          });
        },
        removeHistory: (index) => commit({ history: get().history.filter((_, i) => i !== index) }),
        insertHistory: (index, row) => commit({ history: get().history.toSpliced(index, 0, row) }),
        restoreData: (data) => commit(normalize(data, EMPTY)),
      };
    },
    {
      name: STORE_KEY,
      version: 1,
      storage: createJSONStorage(() => idbStorage),
      partialize: persistedData,
      merge: (persisted, current) => {
        const data = normalize((persisted ?? {}) as Partial<PersistedData>, persistedData(current));
        return { ...current, ...data, results: check(data) };
      },
      // ตั้งครั้งเดียว: โหลดซ้ำเพราะแท็บอื่นบันทึกต้องไม่เขียนกลับ
      onRehydrateStorage: () => () => {
        if (!usePettyCashStore.getState().hydrated) usePettyCashStore.setState({ hydrated: true });
      },
    },
  ),
);

if (channel) channel.onmessage = () => void usePettyCashStore.persist.rehydrate();
/** ปิดช่องสื่อสารระหว่างแท็บ (ใช้ในเทสต์) */
export const closeSync = () => channel?.close();
