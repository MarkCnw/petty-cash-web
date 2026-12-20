/**
 * HAWB ซ้ำในไฟล์ Consol — งานจริง HAWB หนึ่งเลขต้องมีแถวเดียว
 * เป็นคำเตือนชั้นแสดงผลเท่านั้น ไม่เปลี่ยนผลตรวจตามสูตร Excel (validator)
 */

/** เลขแถวที่ผู้ใช้เห็นในหน้า Payment List / แม่แบบ Excel (ข้อมูลเริ่มแถว 5) */
export const sheetRow = (index: number) => index + 5;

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

export const duplicateTitle = (hawb: string, rows: number[]) =>
  `HAWB ${hawb} ซ้ำ ${rows.length} แถว (แถว ${rows.map(sheetRow).join(", ")}) — HAWB ต้องมีแถวเดียว ตรวจกับทีม Consol`;
