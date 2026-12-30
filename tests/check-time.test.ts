import { describe, expect, it } from "vitest";
import { addTick, durationText, IDLE_MS } from "@/lib/check-time";

describe("เวลาที่ใช้ตรวจ", () => {
  it("รวมช่วงที่ตรวจต่อเนื่อง ไม่นับช่วงพักนาน", () => {
    let time = addTick(null, 1_000);
    time = addTick(time, 61_000);
    time = addTick(time, 61_000 + IDLE_MS + 1);
    time = addTick(time, 61_000 + IDLE_MS + 1 + 120_000);
    expect(time.activeMs).toBe(180_000);
    expect(durationText(time)).toBe("3 นาที");
  });
  it("ข้อความ", () => {
    expect(durationText(null)).toBe("ยังไม่เริ่ม");
    expect(durationText({ activeMs: 10_000, lastAt: 0 })).toBe("ไม่ถึง 1 นาที");
    expect(durationText({ activeMs: 65 * 60_000, lastAt: 0 })).toBe("1 ชม. 5 นาที");
  });
});
