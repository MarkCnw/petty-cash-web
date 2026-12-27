/**
 * ค่าใช้จ่ายตาม Description และจำนวนใบเสร็จที่แนบมากับใบ (กฎจากงานจริง ไม่มีในสูตร Excel)
 * ใบเสร็จ 1 ใบ: Customs (EDI) 200 (รวม Checker Fee), OT 200 หรือ 150, DG 321 (300 + VAT)
 * ไฟล์จริงเขียนหลายหมวดรวมกันด้วย + และหมวดหนึ่งมีได้หลายใบ เช่น Customs+OT 800 = Customs 3 ใบ + OT 200 1 ใบ
 */
import { sameAmount } from "./normalize";

/** ใบเสร็จ 4 แบบ ลำดับเดียวกับปุ่มเลือก Description (Alt+1 ถึง Alt+4) */
export const SLIP_KINDS = [
  { label: "Customs", amount: 200 }, { label: "DG", amount: 321 }, { label: "OT", amount: 150 }, { label: "OT", amount: 200 },
] as const;
/** จำนวนใบเสร็จแต่ละแบบ ตามลำดับ SLIP_KINDS */
export type Slips = readonly [customs: number, dg: number, ot150: number, ot200: number];

export const CATEGORY_ORDER = ["Customs", "OT", "DG"];
/** ลำดับที่ใช้เขียนยอดและข้อความ: Customs, OT, DG */
export const SLIP_ORDER = CATEGORY_ORDER.flatMap((label) => SLIP_KINDS.flatMap((k, i) => (k.label === label ? [i] : [])));

/** ยอดที่ควรเป็นเมื่อมีใบเสร็จหมวดละใบ (เรียงมากไปน้อย) หรือ null ถ้าว่าง / มีหมวดที่ไม่รู้จัก / หมวดซ้ำ */
export function expectedByDescription(description: string): { label: string; amounts: number[] } | null {
  const parts = description.toUpperCase().replace(/\s+/g, "").split("+").filter(Boolean);
  const labels = CATEGORY_ORDER.filter((l) => parts.includes(l.toUpperCase()));
  if (!parts.length || labels.length !== parts.length) return null;
  let totals = [0];
  for (const label of labels)
    totals = totals.flatMap((t) => SLIP_KINDS.filter((k) => k.label === label).map((k) => t + k.amount));
  return { label: labels.join("+"), amounts: totals.sort((a, b) => b - a) };
}

/** หมวดใน Description เรียงแบบมาตรฐาน เช่น "dg + customs" → Customs+DG หรือ null ถ้าว่าง / มีหมวดที่ไม่รู้จัก */
export const descriptionLabel = (description: string): string | null => expectedByDescription(description)?.label ?? null;

/**
 * ยอดนี้ (ค่าบวก) ประกอบจากใบเสร็จของทุกหมวดใน Description ได้อย่างไร หรือ null ถ้าไม่ลงตัว
 * ได้หลายแบบ (Customs กับ OT 200 ยอดเท่ากัน) เลือกแบบที่ DG กับ OT น้อยใบที่สุด ที่เหลือเป็น Customs
 */
export function slipsFor(description: string, amount: number): Slips | null {
  const labels = descriptionLabel(description)?.split("+");
  const total = Math.round(amount);
  if (!labels || total <= 0 || !sameAmount(total, amount)) return null;
  const [customs, ot, dg] = CATEGORY_ORDER.map((l) => labels.includes(l));
  const [{ amount: CUSTOMS }, { amount: DG }, { amount: OT150 }] = SLIP_KINDS;
  for (let d = dg ? 1 : 0; d * DG <= total && (dg || d === 0); d++) {
    // OT 150 เกิน 3 ใบไม่ต้องลอง เพราะ 4 ใบ = OT 200 3 ใบ
    for (let a = 0; a <= (ot ? 3 : 0); a++) {
      const rest = total - d * DG - a * OT150;
      if (rest < 0 || rest % CUSTOMS !== 0) continue;
      const n = rest / CUSTOMS; // ใบละ 200 ทั้งหมด (Customs หรือ OT 200)
      const ot200 = !ot ? 0 : !customs ? n : a ? 0 : 1;
      const c = n - ot200;
      if (customs ? c >= 1 : c === 0 && (!ot || a + ot200 >= 1)) return [c, d, a, ot200];
    }
  }
  return null;
}

export const slipCount = (slips: Slips) => slips.reduce((t, n) => t + n, 0);
export const slipTotal = (slips: Slips) => slips.reduce((t, n, i) => t + n * SLIP_KINDS[i].amount, 0);
/** ใบเสร็จของแถวที่มีหมวดใดหมวดหนึ่งเกิน 1 ใบ (ต้องนับ) หรือ null ถ้าหมวดละใบหรือไม่ลงตัว */
export function manySlips(description: string, amount: number): Slips | null {
  const slips = slipsFor(description, amount);
  return slips && slipCount(slips) > slipLabel(slips).split("+").length ? slips : null;
}
/** Description ของใบเสร็จชุดนี้ เช่น Customs+OT */
export const slipLabel = (slips: Slips) => CATEGORY_ORDER.filter((l) => slips.some((n, i) => n > 0 && SLIP_KINDS[i].label === l)).join("+");
/** ยอดในช่องกรอก แยกตามหมวด เช่น 600+200 */
export const slipCost = (slips: Slips) => SLIP_ORDER.filter((i) => slips[i]).map((i) => slips[i] * SLIP_KINDS[i].amount).join("+");
/** เช่น Customs 200×3 + OT 200×1 */
export const slipText = (slips: Slips) =>
  SLIP_ORDER.filter((i) => slips[i]).map((i) => `${SLIP_KINDS[i].label} ${SLIP_KINDS[i].amount}×${slips[i]}`).join(" + ");

const SLIP_CHECK = "⚠ นับใบเสร็จ";
/** เตือนให้ผู้ตรวจนับใบเสร็จ ไม่ใช่ข้อผิดพลาดของไฟล์ */
export const isSlipCheck = (text: string) => text.startsWith(SLIP_CHECK);
export const slipCheckText = (slips: Slips) => {
  // Customs กับ OT ปนกันแบ่งใบได้หลายแบบ จึงบอกเป็นตัวอย่าง
  const mixed = slips[0] > 0 && slips[2] + slips[3] > 0;
  return `${SLIP_CHECK}ให้ครบ ${slipCount(slips)} ใบ (${mixed ? "เช่น " : ""}${slipText(slips)})`;
};
