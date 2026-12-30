import { describe, expect, it } from "vitest";
import { addAlert, alertSummary, findElsewhere, similarCount, maskDigits, maskHawb, matchPaperHawb } from "@/lib/paper-hawb";
import type { PaperAlert } from "@/lib/types";

const sheet = ["BKKA26075248", "BKKA26075284", "BKKA26075318"];

describe("พิมพ์เลข HAWB จากใบก่อนยืนยัน", () => {
  it("ปิด 6 หลักท้ายไว้จนกว่าจะพิมพ์", () => {
    expect(maskHawb("BKKA26075284")).toBe("BKKA26••••••");
    expect(maskHawb("KTH12")).toBe("•••••");
  });
  it("ข้อความเตือนที่มีเลขก็ต้องปิดด้วย แต่ยอดเงินและวันที่ยังอ่านได้", () => {
    expect(maskDigits("HAWB ตกตัว A (น่าจะเป็น BKKA26075284)")).toBe("HAWB ตกตัว A (น่าจะเป็น BKKA26••••••)");
    expect(maskDigits("ยอด 1,521.00 วันที่ 04/12/2026")).toBe("ยอด 1,521.00 วันที่ 04/12/2026");
  });
  it("พิมพ์ 6 หลักตรงกับแถวใดแถวหนึ่งในแผ่น", () => {
    expect(matchPaperHawb("075284", sheet)).toEqual({ status: "found", hawb: "BKKA26075284" });
    expect(matchPaperHawb("075 284", sheet)).toEqual({ status: "found", hawb: "BKKA26075284" });
    expect(matchPaperHawb("bkka26075248", sheet)).toEqual({ status: "found", hawb: "BKKA26075248" });
  });
  it("ยังพิมพ์ไม่ครบไม่ตัดสิน", () => {
    expect(matchPaperHawb("07528", sheet)).toEqual({ status: "short" });
    expect(matchPaperHawb("", sheet)).toEqual({ status: "short" });
  });
  it("สลับตัวเลขสองหลักท้ายถือว่าไม่พบ", () => {
    expect(matchPaperHawb("075824", sheet)).toEqual({ status: "none" });
    expect(matchPaperHawb("075285", sheet)).toEqual({ status: "none" });
  });
  it("เลขท้ายเดียวกันหลาย HAWB ต้องพิมพ์เลขเต็ม", () => {
    const two = ["BKKA26075284", "BKKA27075284"];
    expect(matchPaperHawb("075284", two)).toEqual({ status: "many" });
    expect(matchPaperHawb("BKKA27075284", two)).toEqual({ status: "found", hawb: "BKKA27075284" });
  });
  it("รหัสที่สั้นกว่า 6 ตัว พิมพ์ครบทั้งรหัสจึงพบ", () => {
    expect(matchPaperHawb("KTH12", ["KTH12"])).toEqual({ status: "found", hawb: "KTH12" });
  });
});

describe("นับครั้งที่เว็บเตือน", () => {
  const alert: PaperAlert = { kind: "hawb", company: "ลูกค้า A", typed: "075824", onPaper: false };
  it("เลขเดิมนับครั้งเดียว และจำว่าใบเขียนแบบนั้นจริง", () => {
    const list = addAlert(addAlert(addAlert([], alert), { ...alert, onPaper: true }), alert);
    expect(list).toEqual([{ ...alert, onPaper: true }]);
  });
  it("สรุปแยกเลขกับยอด", () => {
    expect(alertSummary([])).toBe("");
    const list = [alert, { ...alert, typed: "075825", onPaper: true }, { ...alert, kind: "amount" as const }];
    expect(alertSummary(list)).toBe("เลขไม่ตรง 2 ครั้ง (ใบเขียนแบบนั้นจริง 1) • ยอดไม่ตรง 1 ครั้ง (ใบเขียนแบบนั้นจริง 0)");
  });
});

describe("เลขคล้ายกันและเลขที่อยู่แผ่นอื่น", () => {
  it("นับเฉพาะเลขที่ต่างกันหลักเดียวหรือสลับหลักติดกัน", () => {
    expect(similarCount(["BKKA26075284", "BKKA26075824", "BKKA26079999"])).toBe(2);
    expect(similarCount(["BKKA26075001", "BKKA26075318"])).toBe(0);
  });
  it("บอกว่าอยู่แผ่นไหน โดยไม่พิมพ์เลขออกมา", () => {
    const others = [{ label: "ลูกค้า D", items: [{ hawb: "BKKA26078672", order: 7 }] }];
    expect(findElsewhere("078672", others, [])).toBe("เลขนี้อยู่ในแผ่นของ ลูกค้า D (ลำดับ #7)");
    expect(findElsewhere("075001", others, ["BKKA26075001"])).toBe("เลขนี้บันทึกใบไปแล้ว");
    expect(findElsewhere("0786", others, [])).toBe("");
    expect(findElsewhere("070000", others, [])).toBe("");
  });
});
