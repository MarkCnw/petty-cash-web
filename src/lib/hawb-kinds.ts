/**
 * ป้ายอธิบายเลข HAWB ที่สูตร Excel ไม่มีกฎตรวจรูปแบบ (ชนิด "อื่นๆ" / "BKK") — ใช้แสดงผลเท่านั้น ไม่เปลี่ยนผลตรวจ
 * ผลตรวจของเลขพวกนี้เป็น "– ตรวจเอง" อยู่แล้ว (ไม่ใช่ ✗) ตามสูตรในแม่แบบ
 */
import type { HawbType } from "./types";

export const MANUAL_HAWB_KINDS: { test: RegExp; prefix: string; label: string }[] = [
  { test: /^KTH/, prefix: "KTH…", label: "HAWB ต่างประเทศ (KTH)" },
  { test: /^ABKK/, prefix: "ABKK…", label: "HAWB รหัสเฉพาะ (ABKK)" },
  { test: /^K[67]/, prefix: "K6… / K7…", label: "HAWB รหัสเฉพาะ (K6/K7)" },
  { test: /^HIF/, prefix: "HIF…", label: "HAWB ต่างประเทศ (HIF)" },
  { test: /^TS/, prefix: "TS…", label: "HAWB ต่างประเทศ (TS)" },
  { test: /^BKCDGP/, prefix: "BKCDGP…", label: "HAWB รหัสเฉพาะ (BKCDGP)" },
  { test: /^MJBKA/, prefix: "MJBKA…", label: "HAWB รหัสเฉพาะ (MJBKA)" },
];

/** HAWB รหัสพิเศษที่รู้จัก: รายการด้านบน หรือรหัสขึ้นต้นที่ผู้ใช้เพิ่มเองในหน้า Settings */
export const knownHawbKind = (w: string, own: readonly string[] = []) =>
  MANUAL_HAWB_KINDS.some((k) => k.test.test(w)) || own.some((prefix) => prefix !== "" && w.startsWith(prefix));

/** ป้ายของ HAWB ที่ต้องตรวจเองกับเอกสาร หรือ null ถ้าระบบตรวจรูปแบบให้ได้ */
export function manualHawbLabel(w: string, type: HawbType): string | null {
  if (type !== "อื่นๆ" && type !== "BKK") return null;
  if (type === "BKK") return "HAWB แบบ BKK (ไม่มี A)";
  return MANUAL_HAWB_KINDS.find((k) => k.test.test(w))?.label ?? "HAWB รูปแบบอื่น";
}
