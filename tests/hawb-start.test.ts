/** กฎจากงานจริง: HAWB แบบ BKKA ขึ้นต้นด้วย BKKA260 เสมอ (ไม่มีในสูตร Excel จึงปิดได้) */
import { describe, expect, it } from "vitest";
import { errorTypeFor } from "@/lib/error-log";
import { good, pay, run, voucher } from "./helpers";

const format = (hawb: string, settings = {}) => run([pay(hawb, "SBKKA" + hawb.slice(-6), -200)], [], settings).payments[0].hawbFormat;

describe("HAWB ต้องขึ้นต้นด้วย BKKA260", () => {
  it("BKKA260 ผ่าน เลขอื่นขึ้น ✗ พร้อมบอกเลขที่ควรเป็น", () => {
    expect(format("BKKA26070011")).toBe("✓");
    expect(format("bkka 26-070011")).toBe("✓");
    expect(format("BKKA26676219")).toBe("✗ HAWB ต้องขึ้นต้นด้วย BKKA260");
    expect(format("BKKA25070011")).toBe("✗ HAWB ต้องขึ้นต้นด้วย BKKA260");
  });
  it("ความยาวผิดยังแจ้งเรื่องความยาวก่อน", () => {
    expect(format("BKKA2607621")).toBe("✗ รูปแบบผิด (ยาว 11 ตัว)");
  });
  it("แถวที่ผิดได้สถานะ ตรวจ และจัดเป็นประเภท HAWB ผิด", () => {
    const { payments } = run([good("176219")], [voucher("176219")]);
    expect(payments[0].status).toBe("ตรวจ");
    expect(errorTypeFor(payments[0])).toBe("HAWB ผิด");
  });
  it("เปลี่ยนรหัสนำหน้าเป็นปีใหม่แล้วตรวจตามปีนั้น", () => {
    expect(format("BKKA27000001", { hawbPrefix: "BKKA27" })).toBe("✓");
    expect(format("BKKA26070011", { hawbPrefix: "BKKA27" })).toBe("✗ HAWB ต้องขึ้นต้นด้วย BKKA270");
  });
  it("ปิดกฎแล้วตรวจแค่ความยาวแบบสูตร Excel และไม่กระทบเลขแบบอื่น", () => {
    expect(format("BKKA26676219", { hawbLeadingZero: false })).toBe("✓");
    expect(format("S2601075877")).toBe("✓ (แบบ S)");
    expect(format("21790000002")).toBe("✓ (MAWB)");
    expect(format("KTH2612345")).toBe("– ตรวจเอง");
  });
});
