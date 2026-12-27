/** ข้อมูลสำหรับกราฟ Dashboard — สรุปจากรายการค่าใช้จ่ายในไฟล์ ไม่มีกฎตรวจของตัวเอง */
import { descriptionLabel } from "./charges";
import { dateKey } from "./dates";
import type { PaymentResult, PaymentRow } from "./types";

export interface DayPoint {
  key: number;
  /** วัน/เดือน */
  label: string;
  amount: number;
  total: number;
  rows: number;
  ok: number;
  check: number;
}
export interface Share {
  label: string;
  amount: number;
  rows: number;
}

/** เรียงยอดมากไปน้อย เก็บ limit อันดับแรก ที่เหลือรวมเป็น "อื่นๆ" */
function shares(groups: Map<string, Share>, limit: number): Share[] {
  const all = [...groups.values()].sort((a, b) => b.amount - a.amount);
  if (all.length <= limit) return all;
  const rest = all.slice(limit - 1);
  return [...all.slice(0, limit - 1), { label: "อื่นๆ", amount: rest.reduce((t, s) => t + s.amount, 0), rows: rest.reduce((t, s) => t + s.rows, 0) }];
}

function add(groups: Map<string, Share>, label: string, amount: number) {
  const g = groups.get(label) ?? { label, amount: 0, rows: 0 };
  g.amount += amount;
  g.rows += 1;
  groups.set(label, g);
}

export function dashboardSeries(payments: PaymentRow[], results: PaymentResult[]) {
  const days = new Map<number, DayPoint>();
  const categories = new Map<string, Share>();
  const consignees = new Map<string, Share>();

  payments.forEach((p, i) => {
    const cost = p.costAmount ?? 0;
    if (cost >= 0) return; // นับเฉพาะรายจ่าย
    const amount = -cost;
    add(categories, descriptionLabel(p.description) ?? "อื่นๆ / ไม่ระบุ", amount);
    add(consignees, p.consignee.trim().toUpperCase() || "ไม่ระบุ", amount);
    const key = dateKey(p.date);
    if (key === null) return;
    const day = days.get(key) ?? { key, label: `${key % 100}/${Math.floor(key / 100) % 100}`, amount: 0, total: 0, rows: 0, ok: 0, check: 0 };
    day.amount += amount;
    day.rows += 1;
    if (results[i]?.status === "OK") day.ok += 1;
    else day.check += 1;
    days.set(key, day);
  });

  let total = 0;
  const byDate = [...days.values()].sort((a, b) => a.key - b.key).map((d) => ({ ...d, total: (total += d.amount) }));
  return { byDate, byCategory: shares(categories, 5), byConsignee: shares(consignees, 6) };
}
