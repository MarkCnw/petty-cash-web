import type { PaymentResult, PaymentRow, VoucherRow } from "./types";
import { descriptionLabel } from "./charges";
import { combinedDescription } from "./validator";

/** HAWB ที่ยังไม่มีใบ Voucher หนึ่งรายการ (รวมทุกบรรทัดของ HAWB เดียวกัน) */
export interface PendingItem {
  /** ลำดับแถวในไฟล์ Consol ของบรรทัดแรก (นับจาก 1) */
  order: number;
  hawb: string;
  consignee: string;
  /** ชื่อบริษัทมาตรฐาน (ตัด CO.,LTD. และแทน alias แล้ว) ใช้จัดกลุ่ม */
  company: string;
  /** Description ในไฟล์ (รวมทุกแถวของ HAWB) ไว้เทียบกับใบ */
  description: string;
  /** ยอดรวมใน Excel (ค่าบวก) แบบเดียวกับที่ Voucher Check ใช้เทียบ */
  amount: number;
  /** Job # เมื่อทุกบรรทัดใช้ Job เดียวกัน ไม่งั้นว่าง (ให้เทียบยอดรวมทั้ง HAWB) */
  job: string;
  /** Job # ทุกค่าในไฟล์ของ HAWB นี้ (ไว้แสดงเทียบกับเอกสาร) */
  jobs: string[];
  lines: number;
  /** ลำดับแถว (0-based) ทุกแถวของ HAWB นี้ในไฟล์ */
  rows: number[];
}

/**
 * รายจ่าย (costAmount < 0) ที่ยังไม่มีใบ Voucher เรียงตามลำดับแถวในไฟล์ Consol
 * ใบที่บันทึกแล้วหายจากรายการเอง เพราะ voucherMatch ของ HAWB นั้นเปลี่ยนเป็น ✓
 */
export function pendingVouchers(payments: PaymentRow[], results: PaymentResult[]): PendingItem[] {
  const groups = new Map<string, { first: number; rows: number[]; pending: boolean }>();
  results.forEach((r, i) => {
    if (!r.w) return;
    const g = groups.get(r.w) ?? { first: i, rows: [], pending: false };
    g.rows.push(i);
    if ((payments[i].costAmount ?? 0) < 0 && r.voucherMatch.startsWith("✗")) g.pending = true;
    groups.set(r.w, g);
  });
  return [...groups]
    .filter(([, g]) => g.pending)
    .sort(([, a], [, b]) => a.first - b.first)
    .map(([hawb, g]) => {
      const jobs = new Set(g.rows.map((i) => results[i].x));
      const first = payments[g.first];
      return {
        order: g.first + 1,
        hawb,
        consignee: first.consignee,
        company: results[g.first].companyKey,
        description: combinedDescription(g.rows.map((i) => payments[i])),
        amount: -g.rows.reduce((sum, i) => sum + (payments[i].costAmount ?? 0), 0) + 0,
        job: jobs.size === 1 ? first.jobRaw : "",
        jobs: [...new Set(g.rows.map((i) => payments[i].jobRaw).filter(Boolean))],
        lines: g.rows.length,
        rows: g.rows,
      };
    });
}

/**
 * จุดเตือนของแถวในไฟล์ที่ต้องดูกับใบก่อนกด "ตรง" (ไม่รวมเรื่องที่ใบกระดาษไม่เกี่ยว: ยังไม่มีใบ ยอดคงเหลือ และผลเทียบใบเดิม)
 */
export function pointsToCheck(results: readonly PaymentResult[], rows: readonly number[]): string[] {
  const points = rows.flatMap((i) => {
    const r = results[i];
    const skip = [r.voucherMatch, r.balanceCheck, r.paperCheck];
    // รูปแบบ Job # ที่เว็บไม่มีกฎ ดูกับใบก็ตัดสินไม่ได้ (ยังแสดงในหน้า Payment List)
    return r.issueText.split(" • ").filter((text) => text && !skip.includes(text) && text !== "⚠ Job # รูปแบบไม่รู้จัก");
  });
  return [...new Set(points)];
}

/**
 * ใบ Voucher ที่มี HAWB / Consignee / Description / ยอด ตรงกับไฟล์ Consol
 * Description ที่ว่างหรือพิมพ์ผิดในไฟล์ไม่ถูกจำเป็นค่าของใบ (ไม่งั้นพอ Consol แก้ไฟล์แล้วจะกลายเป็นไม่ตรง)
 * Job # (คอลัมน์ N) เว้นว่างตามใบกระดาษจริง — ใบที่มีหลาย HAWB มักไม่เขียน Job Number
 * ใส่ withJob เฉพาะเมื่อผู้ใช้กดเลือกเติม Job # เอง
 */
export const voucherFromPending = (item: PendingItem, withJob = false): VoucherRow => ({
  hawbInput: item.hawb,
  consigneeInput: item.consignee,
  costAmountInput: Math.round(item.amount * 100) / 100,
  jobInput: withJob ? item.job : "",
  descriptionInput: descriptionLabel(item.description) ?? "",
});

/** ใบ Expenses Voucher 1 แผ่น = 1 บริษัท ที่มี HAWB เรียงต่อกันในไฟล์ */
export interface PendingGroup {
  /** ไม่ซ้ำ: บริษัท + ลำดับแถวแรกของกลุ่ม */
  key: string;
  company: string;
  /** ชื่อตามที่เขียนในไฟล์ (บรรทัดแรกของกลุ่ม) */
  label: string;
  items: PendingItem[];
  total: number;
}

/**
 * จัดกลุ่มรายการรอตรวจตามบริษัท โดยรวมเฉพาะรายการที่อยู่ติดกันในไฟล์ (ตามลำดับไฟล์ Consol)
 * บริษัทเดียวกันที่โผล่อีกช่วงหนึ่งของไฟล์ = ใบอีกแผ่น จึงเป็นอีกกลุ่ม
 * ทำให้ปุ่ม "ตรงทั้งชุด" ยืนยันได้ทีละแผ่น ไม่เผลอยืนยันข้ามแผ่น
 */
export function groupPending(items: PendingItem[]): PendingGroup[] {
  const groups: PendingGroup[] = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last && last.company === item.company) {
      last.items.push(item);
      last.total += item.amount;
    } else {
      groups.push({ key: `${item.company}#${item.order}`, company: item.company, label: item.consignee, items: [item], total: item.amount });
    }
  }
  return groups;
}
