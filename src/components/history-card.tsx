"use client";

import { History, Trash2 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { formatMoney } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { usePettyCashStore } from "@/store/usePettyCashStore";

const config = { pct: { label: "แถวที่ต้องตรวจ (%)", color: "var(--chart-check)" } } satisfies ChartConfig;
const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
const date = (iso: string) => new Date(iso).toLocaleDateString("th-TH", { calendar: "gregory", day: "2-digit", month: "2-digit", year: "numeric" });
const CHART_PERIODS = 12;

/** ประวัติรายงวด: ดูว่าสัดส่วนแถวที่ต้องแก้ลดลงไหม — current = ตัวเลขของงวดที่กำลังตรวจ */
export function HistoryCard({ current }: { current: { rows: number; flagged: number } }) {
  const history = usePettyCashStore((s) => s.history);
  const removeHistory = usePettyCashStore((s) => s.removeHistory);
  const insertHistory = usePettyCashStore((s) => s.insertHistory);

  const data = history.map((h, i) => ({ key: String(i), label: date(h.closedAt), pct: percent(h.flagged, h.rows), detail: `${h.flagged.toLocaleString()} จาก ${h.rows.toLocaleString()} แถว` }));
  if (current.rows) data.push({ key: "now", label: "งวดนี้", pct: percent(current.flagged, current.rows), detail: `${current.flagged.toLocaleString()} จาก ${current.rows.toLocaleString()} แถว` });
  const shown = data.slice(-CHART_PERIODS);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm"><History className="size-4 text-brand" />ประวัติรายงวด</CardTitle>
        <CardDescription>สัดส่วนแถวใน Payment List ที่ต้องตรวจ / แก้ไข ของแต่ละงวด — ยิ่งต่ำยิ่งดี</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!history.length ? (
          <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
            ยังไม่มีงวดที่ปิด — เมื่อเริ่มงวดใหม่ ตัวเลขสรุปของงวดเดิมจะเก็บไว้ที่นี่
          </p>
        ) : (
          <>
            <ChartContainer config={config} className="aspect-auto h-56 w-full">
              <BarChart data={shown} margin={{ top: 20, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="key" tickLine={false} axisLine={false} tickFormatter={(key) => shown.find((d) => d.key === key)?.label ?? ""} />
                <YAxis width={40} tickLine={false} axisLine={false} domain={[0, (max: number) => Math.max(10, Math.ceil(max / 10) * 10)]} tickFormatter={(v) => `${v}%`} />
                <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent hideIndicator labelFormatter={(_, payload) => `${payload?.[0]?.payload?.label} • ${payload?.[0]?.payload?.detail}`} />} />
                <Bar dataKey="pct" fill="var(--color-pct)" radius={[4, 4, 0, 0]} maxBarSize={48} minPointSize={2}>
                  {shown.map((d) => <Cell key={d.key} fillOpacity={d.key === "now" ? 0.45 : 1} />)}
                  {/* ติดตัวเลขเฉพาะแท่งแรกกับแท่งล่าสุด ที่เหลือดูจากตาราง / ชี้เมาส์ */}
                  <LabelList dataKey="pct" content={({ x, y, width, value, index }) => (index === 0 || index === shown.length - 1 ? (
                    <text x={Number(x) + Number(width) / 2} y={Number(y) - 6} textAnchor="middle" fontSize={12} fontWeight={600} fill="var(--foreground)">{`${value}%`}</text>
                  ) : null)} />
                </Bar>
              </BarChart>
            </ChartContainer>

            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground [&>th]:h-9 [&>th]:px-3 [&>th]:font-medium [&>th]:whitespace-nowrap">
                    <th className="text-left">ปิดงวดเมื่อ</th><th className="text-left">ไฟล์</th><th className="text-right">แถว</th>
                    <th className="text-right">ต้องตรวจ</th><th className="text-right">ใบไม่ตรง</th><th className="text-right">ผลต่าง (บาท)</th><th />
                  </tr>
                </thead>
                <tbody>
                  {history.map((h, index) => ({ h, index })).reverse().map(({ h, index }) => (
                    <tr key={`${h.closedAt}-${index}`} className="border-b border-border/60 last:border-0 [&>td]:h-10 [&>td]:px-3 [&>td]:whitespace-nowrap">
                      <td>{date(h.closedAt)}</td>
                      <td><span className="block max-w-64 truncate text-muted-foreground" title={h.name}>{h.name || "–"}</span></td>
                      <td className="text-right">{h.rows.toLocaleString()}</td>
                      <td className="text-right">{h.flagged.toLocaleString()} ({percent(h.flagged, h.rows)}%)</td>
                      <td className="text-right">{h.vouchersBad.toLocaleString()} / {h.vouchers.toLocaleString()}</td>
                      <td className="text-right">{formatMoney(h.difference)}</td>
                      <td className="text-right">
                        <Button size="icon-sm" variant="ghost" aria-label={`ลบประวัติงวด ${date(h.closedAt)}`} onClick={() => {
                          removeHistory(index);
                          toast("ลบประวัติงวดแล้ว", { action: { label: "เลิกทำ", onClick: () => insertHistory(index, h) } });
                        }}><Trash2 /></Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
