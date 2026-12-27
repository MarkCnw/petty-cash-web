import { describe, expect, it } from "vitest";
import { dashboardSeries } from "@/lib/dashboard-series";
import type { PaymentResult, PaymentRow } from "@/lib/types";

const row = (date: string, description: string, consignee: string, costAmount: number | null) =>
  ({ date, description, consignee, costAmount }) as PaymentRow;
const res = (status: string) => ({ status }) as PaymentResult;

describe("dashboardSeries", () => {
  it("สรุปรายจ่ายตามวัน หมวด และบริษัท โดยไม่นับรายรับ", () => {
    const s = dashboardSeries(
      [row("08/12/2026", "Customs", "Alpha", -200), row("01/12/2026", "DG", "Beta", -321), row("8/Dec/26", "customs", "ALPHA ", -200), row("08/12/2026", "", "", 5000)],
      [res("OK"), res("ตรวจ"), res("ตรวจ"), res("OK")],
    );
    expect(s.byDate.map((d) => [d.label, d.amount, d.total, d.rows, d.ok, d.check])).toEqual([["1/12", 321, 321, 1, 0, 1], ["8/12", 400, 721, 2, 1, 1]]);
    expect(s.byCategory).toEqual([{ label: "Customs", amount: 400, rows: 2 }, { label: "DG", amount: 321, rows: 1 }]);
    expect(s.byConsignee[0]).toEqual({ label: "ALPHA", amount: 400, rows: 2 });
  });

  it("รวมอันดับท้ายเป็น อื่นๆ", () => {
    const rows = Array.from({ length: 9 }, (_, i) => row("01/12/2026", "Customs", `C${i}`, -(i + 1)));
    const s = dashboardSeries(rows, rows.map(() => res("OK")));
    expect(s.byConsignee).toHaveLength(6);
    expect(s.byConsignee[5]).toEqual({ label: "อื่นๆ", amount: 10, rows: 4 });
  });
});
