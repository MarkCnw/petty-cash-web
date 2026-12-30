import { normCode, oneSlip } from "./normalize";
import type { PaperAlert } from "./types";

/** ใบกระดาษเขียนเลข HAWB แค่ 6 หลักท้าย */
export const PAPER_DIGITS = 6;

/**
 * เลขบนจอที่ผู้ตรวจยังไม่ได้พิมพ์จากใบ: ปิด 6 หลักท้ายไว้
 * เลขของลูกค้ารายเดียวกันต่างกันแค่ไม่กี่หลัก ถ้าโชว์ไว้ก่อน ตาจะอ่านตามจอแล้วคิดว่าตรง
 */
export const maskHawb = (hawb: string) =>
  hawb.slice(0, -PAPER_DIGITS) + "•".repeat(Math.min(PAPER_DIGITS, hawb.length));

/** ข้อความเตือนบางข้อพิมพ์เลขไว้ด้วย (เช่น "น่าจะเป็น BKKA26…") ปิดเลขยาวแบบเดียวกันก่อนแสดง */
export const maskDigits = (text: string) => text.replace(/\d{6,}/g, maskHawb);

export type PaperMatch =
  /** ยังพิมพ์ไม่ครบ */
  | { status: "short" }
  | { status: "found"; hawb: string }
  /** เลขท้ายนี้มีหลาย HAWB ต้องพิมพ์เลขเต็ม */
  | { status: "many" }
  | { status: "none" };

/** เทียบเลขที่พิมพ์จากใบกับ HAWB ในแผ่นเดียวกัน */
export function matchPaperHawb(typed: string, hawbs: readonly string[]): PaperMatch {
  const code = normCode(typed);
  if (hawbs.includes(code)) return { status: "found", hawb: code };
  if (code.length < PAPER_DIGITS) return { status: "short" };
  const found = [...new Set(hawbs.filter((hawb) => hawb.endsWith(code)))];
  if (found.length === 1) return { status: "found", hawb: found[0] };
  return { status: found.length ? "many" : "none" };
}

/** เพิ่มคำเตือนลงรายการของงวด: เลขหรือยอดเดิมของบริษัทเดิมนับครั้งเดียว */
export function addAlert(list: readonly PaperAlert[], alert: PaperAlert): PaperAlert[] {
  const same = (a: PaperAlert) => a.kind === alert.kind && a.company === alert.company && a.typed === alert.typed;
  if (!list.some(same)) return [...list, alert];
  return list.map((a) => (same(a) ? { ...a, onPaper: a.onPaper || alert.onPaper } : a));
}

/** สรุปให้อ่านบรรทัดเดียว ("" = ยังไม่เคยเตือน) */
export function alertSummary(list: readonly PaperAlert[]): string {
  return ([["hawb", "เลข"], ["amount", "ยอด"]] as const).flatMap(([kind, label]) => {
    const found = list.filter((a) => a.kind === kind);
    return found.length ? [`${label}ไม่ตรง ${found.length} ครั้ง (ใบเขียนแบบนั้นจริง ${found.filter((a) => a.onPaper).length})`] : [];
  }).join(" • ");
}

/** จำนวนเลขในแผ่นที่มีคู่คล้ายกัน (6 หลักท้ายต่างกันหลักเดียว หรือสลับหลักติดกัน) — ตาอ่านพลาดง่าย */
export function similarCount(hawbs: readonly string[]): number {
  const tails = hawbs.map((hawb) => hawb.slice(-PAPER_DIGITS));
  return tails.filter((tail, i) => tails.some((other, k) => k !== i && oneSlip(tail, other))).length;
}

/** เลขที่พิมพ์ไม่อยู่ในแผ่นนี้: บอกว่าอยู่ที่ไหน (บอกแค่ชื่อแผ่นกับลำดับ ไม่เปิดเลข) */
export function findElsewhere(
  typed: string,
  others: readonly { label: string; items: readonly { hawb: string; order: number }[] }[],
  saved: readonly string[],
): string {
  const code = normCode(typed);
  if (code.length < PAPER_DIGITS) return "";
  const is = (hawb: string) => hawb === code || hawb.endsWith(code);
  for (const sheet of others) {
    const item = sheet.items.find((i) => is(i.hawb));
    if (item) return `เลขนี้อยู่ในแผ่นของ ${sheet.label || "(ไม่ระบุบริษัท)"} (ลำดับ #${item.order})`;
  }
  return saved.some(is) ? "เลขนี้บันทึกใบไปแล้ว" : "";
}
