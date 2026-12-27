import type { PaymentRow } from "./types";

/**
 * เลขแถวที่แสดงให้ผู้ใช้ = แถวจริงในไฟล์ Excel ที่นำเข้า (เปิดไฟล์แล้วเจอแถวเดียวกัน)
 * ข้อมูลเก่าที่ยังไม่มีเลขแถว: นับแบบแม่แบบ (ข้อมูลเริ่มแถว 5)
 */
export const sheetRow = (payments: readonly PaymentRow[], index: number) => payments[index]?.sheetRow ?? index + 5;

/** ข้อมูลที่บันทึกไว้ก่อนมีเลขแถวจริง: ถ้านำเข้าทั้งไฟล์ (ไม่ได้กรองงวด) แถวที่ i อยู่ใต้หัวตาราง i + 1 แถว */
export function fillSheetRows(payments: PaymentRow[], headerRow: number | undefined, filtered: boolean): PaymentRow[] {
  if (!headerRow || filtered || payments.every((p) => p.sheetRow !== undefined)) return payments;
  return payments.map((p, i) => (p.sheetRow === undefined ? { ...p, sheetRow: headerRow + 1 + i } : p));
}
