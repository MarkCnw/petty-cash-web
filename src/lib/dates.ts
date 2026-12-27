/** วันที่แบบข้อความในไฟล์ Consol */

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** วันที่ข้อความ → ตัวเลขเรียงได้ (YYYYMMDD) รองรับ 08/12/2026, 8/Dec/26, 8-Dec-2026, 2026-12-08 */
export function dateKey(text: string): number | null {
  const t = text.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) return +m[1] * 10000 + +m[2] * 100 + +m[3];
  m = /^(\d{1,2})[/\-. ](\d{1,2}|[A-Za-z]{3,})[/\-. ](\d{2}|\d{4})$/.exec(t);
  if (!m) return null;
  const month = /^\d+$/.test(m[2]) ? +m[2] : MONTHS[m[2].slice(0, 3).toLowerCase()];
  if (!month || month > 12) return null;
  const year = m[3].length === 2 ? 2000 + +m[3] : +m[3];
  return year * 10000 + month * 100 + +m[1];
}

/** วันที่ข้อความ → เลขวัน (ใช้หาระยะห่าง) หรือ null ถ้าอ่านไม่ออกหรือไม่มีวันนั้นจริง เช่น 31/02/2026 */
export function dayNumber(text: string): number | null {
  const key = dateKey(text.replace(/[\sT]\d{1,2}:\d{2}.*$/, ""));
  if (key === null) return null;
  const y = Math.floor(key / 10000), m = Math.floor(key / 100) % 100, d = key % 100;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.getTime() / 86_400_000 : null;
}