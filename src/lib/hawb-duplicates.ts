/**
 * HAWB ซ้ำในไฟล์ Consol — งานจริง HAWB หนึ่งเลขต้องมีแถวเดียว
 * เป็นคำเตือนชั้นแสดงผลเท่านั้น ไม่เปลี่ยนผลตรวจตามสูตร Excel (validator)
 */
import { normCode } from "./normalize";
import { sheetRow } from "./sheet-row";
import type { PaymentRow } from "./types";

/** HAWB (ที่ normalize แล้ว) → ลำดับแถว (0-based) เฉพาะเลขที่ขึ้นมากกว่า 1 แถว */
export function duplicateHawbs(results: readonly { w: string }[]): Map<string, number[]> {
  const all = new Map<string, number[]>();
  results.forEach((r, i) => {
    if (!r.w) return;
    const rows = all.get(r.w);
    if (rows) rows.push(i);
    else all.set(r.w, [i]);
  });
  return new Map([...all].filter(([, rows]) => rows.length > 1));
}

/** rowNumbers = เลขแถวจริงในไฟล์ (จาก sheetRow) */
export const duplicateTitle = (hawb: string, rowNumbers: number[]) =>
  `HAWB ${hawb} ซ้ำ ${rowNumbers.length} แถว (แถว ${rowNumbers.join(", ")}) — HAWB ต้องมีแถวเดียว ตรวจกับทีม Consol`;

/** ช่องที่ใช้บอกว่าแถวซ้ำ "ต่างกันตรงไหน" */
const COMPARED: [string, (row: PaymentRow) => string][] = [
  ["Job #", (r) => normCode(r.jobRaw)],
  ["ยอดเงิน", (r) => (r.costAmount === null ? "" : r.costAmount.toFixed(2))],
  ["Description", (r) => r.description.trim().toUpperCase()],
  ["Consignee", (r) => r.consignee.trim().toUpperCase()],
  ["วันที่", (r) => r.date.trim()],
];

export interface DuplicateInfo {
  /** ทุกแถวของเลขนี้ (0-based) */
  rows: number[];
  /** แถวอื่นที่ซ้ำกับแถวนี้ (เลขแถวที่ผู้ใช้เห็น) */
  others: number[];
  /** ช่องที่ต่างจากแถวอื่น — ว่าง = เหมือนกันทุกช่อง (ลงซ้ำ) */
  diffs: string[];
}

export function duplicateInfo(rows: number[], index: number, payments: readonly PaymentRow[]): DuplicateInfo {
  const others = rows.filter((i) => i !== index);
  const me = payments[index];
  const diffs = COMPARED.filter(([, pick]) => others.some((i) => pick(payments[i]) !== pick(me))).map(([label]) => label);
  return { rows, others: others.map((i) => sheetRow(payments, i)), diffs };
}

/** "แถว 38" / "แถว 38, 41" / "แถว 38, 41, 45 +2" */
export function otherRowsText(others: number[], max = 3): string {
  const shown = others.slice(0, max).join(", ");
  return `แถว ${shown}${others.length > max ? ` +${others.length - max}` : ""}`;
}

/** อธิบายสั้นๆ ว่าแถวซ้ำต่างกันตรงไหน */
export const duplicateDiffText = (info: DuplicateInfo) =>
  info.diffs.length ? `${info.diffs.join(", ")} ต่างกัน` : "เหมือนกันทุกช่อง (ลงซ้ำ)";
