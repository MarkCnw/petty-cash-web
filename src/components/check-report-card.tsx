"use client";

import { isSlipCheck } from "@/lib/charges";
import { durationText } from "@/lib/check-time";
import { pointsToCheck } from "@/lib/voucher-queue";
import { usePettyCashStore } from "@/store/usePettyCashStore";

/** สิ่งที่เว็บทำต่างจากการเทียบด้วยตา (ข้อเท็จจริงของฟังก์ชัน ไม่ใช่ผลวัด) */
const DIFFERENCES: [topic: string, before: string, after: string][] = [
  ["เลข HAWB", "เทียบด้วยตา", "พิมพ์จากใบก่อนจึงยืนยันได้"],
  ["ข้อมูลในไฟล์ผิดรูปแบบ", "สังเกตเอง", "เตือนเมื่อนำเข้าไฟล์"],
  ["เบิกซ้ำข้ามงวด", "ย้อนหาเอง", "เตือนให้จากงวดที่ปิดแล้ว"],
  ["บันทึกข้อผิดพลาด", "จดเอง", "รูปแบบเดียวกันใน Error Log"],
];

/** ผลการตรวจของงวดนี้ที่เว็บนับเอง และตารางเทียบกับวิธีเดิม */
export function CheckReportCard() {
  const results = usePettyCashStore((s) => s.results.payments);
  const vouchers = usePettyCashStore((s) => s.vouchers.length);
  const alerts = usePettyCashStore((s) => s.paperAlerts);
  const time = usePettyCashStore((s) => s.checkTime);

  const fileWarnings = results.filter((_, i) => pointsToCheck(results, [i]).some((text) => !isSlipCheck(text))).length;
  const repeated = results.filter((r) => r.duplicateCheck.includes("เบิกไปแล้ว") || r.duplicateCheck.includes("เคยเบิก")).length;
  const of = (kind: "hawb" | "amount") => (alerts ?? []).filter((a) => a.kind === kind).length;

  const figures: [label: string, value: string, note: string][] = [
    ["บันทึกใบแล้ว", vouchers.toLocaleString(), "HAWB"],
    ["แถวในไฟล์ที่เว็บเตือน", fileWarnings.toLocaleString(), "รู้ตั้งแต่นำเข้าไฟล์"],
    ["เตือนตอนพิมพ์จากใบ", (of("hawb") + of("amount")).toLocaleString(), `เลข ${of("hawb")} • ยอด ${of("amount")} ครั้ง`],
    ["เคยเบิกแล้ว", repeated.toLocaleString(), "แถว"],
    ["เวลาที่ใช้ตรวจ", durationText(time), "ไม่นับช่วงพักเกิน 5 นาที"],
  ];

  return (
    <section className="min-w-0 rounded-3xl bg-card p-5">
      <h2 className="mb-4 text-base font-semibold">ผลการตรวจงวดนี้</h2>
      <dl className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {figures.map(([label, value, note]) => (
          <div key={label} className="rounded-2xl bg-muted p-4">
            <dt className="text-sm">{label}</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
            <dd className="text-xs text-muted-foreground tabular-nums">{note}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[30rem] text-sm">
          <caption className="mb-2 text-left font-medium">ต่างจากวิธีเดิมอย่างไร</caption>
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b border-border">
              <th scope="col" className="py-2 pr-3 text-left font-medium">เรื่อง</th>
              <th scope="col" className="py-2 pr-3 text-left font-medium">วิธีเดิม</th>
              <th scope="col" className="py-2 text-left font-medium">ใช้เว็บ</th>
            </tr>
          </thead>
          <tbody>
            {DIFFERENCES.map(([topic, before, after]) => (
              <tr key={topic} className="border-b border-border/60 last:border-0">
                <th scope="row" className="py-2 pr-3 text-left font-normal">{topic}</th>
                <td className="py-2 pr-3 text-muted-foreground">{before}</td>
                <td className="py-2 font-medium">{after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
