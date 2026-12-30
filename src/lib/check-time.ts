/** เวลาที่ใช้ตรวจใบของงวด: นับจากช่วงห่างระหว่างการกระทำ ไม่นับช่วงที่หยุดพักนาน */
import type { CheckTime } from "./types";

export const IDLE_MS = 5 * 60_000;

export function addTick(previous: CheckTime | null | undefined, now = Date.now()): CheckTime {
  if (!previous) return { activeMs: 0, lastAt: now };
  const gap = now - previous.lastAt;
  return { activeMs: previous.activeMs + (gap > 0 && gap <= IDLE_MS ? gap : 0), lastAt: now };
}

export function durationText(time: CheckTime | null | undefined): string {
  if (!time) return "ยังไม่เริ่ม";
  const minutes = Math.round(time.activeMs / 60_000);
  if (minutes < 1) return "ไม่ถึง 1 นาที";
  return minutes < 60 ? `${minutes} นาที` : `${Math.floor(minutes / 60)} ชม. ${minutes % 60} นาที`;
}
