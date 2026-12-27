/**
 * จุดที่สูตรในแม่แบบ Excel ไม่ได้ตรวจ แต่ใช้งานจริงแล้วพลาดได้
 * ทุกข้อปิดพร้อมกันได้ด้วย settings.extraChecks = false (ผลจะเหลือเท่าสูตร Excel)
 */
import { descriptionLabel } from "./charges";
import { dayNumber } from "./dates";
import { knownHawbKind } from "./hawb-kinds";
import { formatAmount, isDigits, normCode, oneSlip, sameAmount } from "./normalize";
import type { HawbType, PaymentRow, PeriodSummary, PriorClaim, Settings } from "./types";

export const extraOn = (settings: Settings) => settings.extraChecks !== false;

/** แถวที่มีข้อมูลรายการ แต่ไม่มีทั้ง HAWB และยอดเงิน */
export const lostRow = (row: PaymentRow) =>
  !row.hawbRaw.trim() && row.costAmount === null && Boolean(row.consignee.trim()) && Boolean(row.description.trim() || row.jobRaw.trim());

/** HAWB ที่สูตรเดิมบอกแค่ว่า "ตรวจเอง" ทั้งที่น่าจะพิมพ์ผิด ("" = ไม่พบปัญหา) */
export function hawbProblem(w: string, x: string, type: HawbType, settings: Settings): string {
  const job6 = /^SBKKA(\d{6})$/.exec(x)?.[1];
  if (type === "MAWB") {
    // หลักสุดท้ายของ MAWB = เลข 7 หลักก่อนหน้า หาร 7 เหลือเศษ (มาตรฐาน IATA)
    const last = Number(w.slice(3, 10)) % 7;
    return w.length !== 11 || last === Number(w[10]) ? "" : `⚠ เลข MAWB พิมพ์ผิด (${w.slice(0, 10)}_ ต้องลงท้ายด้วย ${last})`;
  }
  if (type === "BKK") {
    const full = "BKKA" + w.slice(3);
    return job6 && full === settings.hawbPrefix + job6 ? `⚠ HAWB ตกตัว A (น่าจะเป็น ${full})` : "";
  }
  if (type !== "อื่นๆ") return "";
  if (knownHawbKind(w, settings.hawbKinds)) {
    const letter = /^K\d/.test(w) ? /[A-Z]/.exec(w.slice(1)) : /(?<=\d)[OIL]/.exec(w);
    return letter ? `⚠ มีตัวอักษร ${letter[0]} ปนในเลข HAWB` : "";
  }
  const near = job6 && (w.slice(-6) === job6 || oneSlip(w.slice(-6), job6)) ? ` น่าจะเป็น ${settings.hawbPrefix}${job6}` : "";
  if (isDigits(w)) return `⚠ HAWB เป็นตัวเลขล้วน ${w.length} หลัก (MAWB ต้องมี ${settings.lengths.mawb} หลัก)${near}`;
  return `⚠ HAWB ขึ้นต้นไม่ตรงแบบที่รู้จัก${near ? ` (${near.trim()})` : ""}`;
}

/** ยอดเงินที่สูตรเดิมข้ามไป: ว่าง อ่านไม่ได้ เป็น 0 หรือเป็นบวกทั้งที่มี HAWB */
export function amountProblem(row: PaymentRow): string {
  const { costAmount: cost, costRaw } = row;
  if (lostRow(row)) return "✗ ไม่มีทั้ง HAWB และยอดเงิน";
  if (!row.hawbRaw.trim()) return costRaw ? `✗ ยอดเงินอ่านไม่ได้ (ในไฟล์: ${costRaw})` : "";
  if (cost === null) return costRaw ? `✗ ยอดเงินอ่านไม่ได้ (ในไฟล์: ${costRaw})` : "✗ ไม่มียอดเงิน";
  if (cost === 0) return "✗ ยอดเงินเป็น 0";
  return cost > 0 ? "⚠ ยอดเงินเป็นบวกทั้งที่มี HAWB (รายจ่ายต้องติดลบ)" : "";
}

/** Net Paid ต้องเท่ากับ Cost บวกหรือหัก VAT / WHT (รับได้ทุกเครื่องหมาย) */
export function netProblem({ costAmount: cost, netPaid: net, inputVat, wht }: PaymentRow): string {
  if (cost === null || net === null) return "";
  const signs = [-1, 0, 1];
  const fits = signs.some((v) => signs.some((t) => sameAmount(Math.abs(net), Math.abs(cost + v * (inputVat ?? 0) + t * (wht ?? 0)))));
  return fits ? "" : `⚠ Net Paid ไม่เท่ากับ Cost Amount (${formatAmount(net)} กับ ${formatAmount(cost)})`;
}

const FAR_DAYS = 60;

/** ตรวจวันที่เทียบกับแถวอื่นในงวดเดียวกัน (ไฟล์ที่ไม่มีคอลัมน์วันที่ หรือรวมหลายเดือน ไม่ตรวจส่วนนั้น) */
export function dateChecker(rows: PaymentRow[]): (row: PaymentRow) => string {
  const days = rows.map((r) => dayNumber(r.date)).filter((d) => d !== null).sort((a, b) => a - b);
  if (!days.length) return () => "";
  const middle = days[days.length >> 1];
  const near = days.filter((d) => Math.abs(d - middle) <= FAR_DAYS).length;
  const onePeriod = days.length >= 5 && near / days.length >= 0.8;
  return ({ date }) => {
    if (!date.trim()) return "⚠ ไม่มีวันที่";
    const day = dayNumber(date);
    if (day === null) return `⚠ วันที่อ่านไม่ได้ (${date.trim()})`;
    const gap = Math.abs(day - middle);
    return onePeriod && gap > FAR_DAYS ? `⚠ วันที่ผิดงวด (${date.trim()} ห่างจากแถวอื่น ${gap.toLocaleString()} วัน)` : "";
  };
}

/** MAWB ใช้ร่วมกันหลาย Job ได้ จึงนับว่าเป็นรายการเดียวกันเมื่อ Job # ตรงกันด้วย */
const claimKey = (w: string, x: string) => (/^\d{11}$/.test(w) ? `${w}|${x}` : w);

/** รายการที่เบิกไปแล้วในงวดที่ปิด (เก็บไว้ในประวัติรายงวด) */
export function pastClaims(history: readonly PeriodSummary[]): Map<string, PriorClaim> {
  const map = new Map<string, PriorClaim>();
  for (const period of history) {
    const closed = new Date(period.closedAt);
    const where = `ในงวดที่ปิด ${closed.toLocaleDateString("en-GB")}`;
    for (const [hawb, job, amount, description] of period.claims ?? []) map.set(claimKey(hawb, job), { where, amount, description });
  }
  return map;
}

export const findClaim = (claims: Map<string, PriorClaim>, w: string, x: string) => claims.get(claimKey(w, x));

/** HAWB นี้เคยเบิกแล้ว: ยอดและ Description เดิม = เบิกซ้ำ (✗) ต่างกัน = อาจเป็นค่าใช้จ่ายคนละรายการ (⚠) */
export function priorProblem(row: PaymentRow, prior: PriorClaim | undefined): string {
  if (!prior || (row.costAmount ?? 0) >= 0) return "";
  const label = (text: string) => descriptionLabel(text) ?? text.trim().toUpperCase();
  const same = sameAmount(prior.amount, -(row.costAmount ?? 0)) && label(prior.description) === label(row.description);
  const what = [prior.description.trim(), formatAmount(prior.amount)].filter(Boolean).join(" ");
  return same ? `✗ HAWB นี้เบิกไปแล้ว${prior.where} (${what})` : `⚠ HAWB นี้เคยเบิก${prior.where} (${what}) ดูว่าคนละใบกันไหม`;
}

/** ไฟล์สะสมหลายงวด: ใส่หมายเหตุให้แถวที่เลือก ถ้า HAWB เดียวกันมีรายจ่ายอยู่ในแถวที่ไม่ได้เลือก */
export function withEarlierClaims(all: readonly PaymentRow[], picked: PaymentRow[]): PaymentRow[] {
  if (picked.length >= all.length) return picked;
  const chosen = new Set(picked.map((r) => r.sheetRow));
  const earlier = new Map<string, PriorClaim>();
  for (const row of all) {
    const w = normCode(row.hawbRaw);
    if (!w || chosen.has(row.sheetRow) || (row.costAmount ?? 0) >= 0) continue;
    earlier.set(claimKey(w, normCode(row.jobRaw)), {
      where: `ในไฟล์เดียวกัน แถว ${row.sheetRow}${row.date ? ` วันที่ ${row.date}` : ""}`, amount: -row.costAmount!, description: row.description,
    });
  }
  if (!earlier.size) return picked;
  return picked.map((row) => {
    const prior = findClaim(earlier, normCode(row.hawbRaw), normCode(row.jobRaw));
    return prior ? { ...row, prior } : row;
  });
}

/** จุดเตือนที่ใบกระดาษตัดสินได้ว่าไฟล์ไม่ผิด (ข้ออื่นต้องแก้ที่ไฟล์เท่านั้น) */
const SETTLED_BY_PAPER = [/^⚠ HAWB ขึ้นต้นไม่ตรงแบบที่รู้จัก$/, /^⚠ มีตัวอักษร . ปนในเลข HAWB$/, /^⚠ HAWB นี้เคยเบิก/, /^⚠ วันที่ผิดงวด/];
export const settledByPaper = (text: string) => SETTLED_BY_PAPER.some((p) => p.test(text));

/** ตัดจุดเตือนที่ผู้ตรวจยืนยันกับใบแล้วออกจากผลตรวจหนึ่งช่อง */
export function settle(result: string, confirmed: readonly string[]): string {
  const left = result.split(" • ").filter((text) => !(settledByPaper(text) && confirmed.includes(text)));
  return left.length ? left.join(" • ") : "✓ (ยืนยันกับใบแล้ว)";
}

/** ขึ้นปีใหม่: ไฟล์มี HAWB ของปีถัดไป (เช่น BKKA270) มากพอที่ไม่น่าใช่พิมพ์ผิด */
export function nextYearPrefix(codes: readonly string[], settings: Settings): { prefix: string; rows: number } | null {
  const m = /^BKKA(\d{2})$/.exec(settings.hawbPrefix);
  if (!m) return null;
  const prefix = "BKKA" + String((Number(m[1]) + 1) % 100).padStart(2, "0");
  const bkka = codes.filter((w) => w.length === settings.lengths.bkka && w.startsWith("BKKA"));
  const rows = bkka.filter((w) => w.startsWith(prefix + "0")).length;
  return rows >= 3 || (rows > 0 && rows * 2 > bkka.length) ? { prefix, rows } : null;
}

/** ข้อตรวจที่ถูกปิดหรือถูกแก้ใน Settings (ต้องเห็นบนหน้าตรวจ ไม่งั้นคิดว่าตรวจครบแล้ว) */
export function settingsWarnings(settings: Settings, defaults: Settings): string[] {
  const list: string[] = [];
  if (!extraOn(settings)) list.push("ปิดการตรวจเพิ่มจากสูตร Excel");
  if (settings.descriptionRates === false) list.push("ปิดการตรวจยอดตาม Description");
  if (settings.hawbLeadingZero === false) list.push("ปิดการตรวจเลขขึ้นต้น HAWB");
  else if (!/^BKKA\d{2}$/.test(settings.hawbPrefix)) list.push(`รหัสนำหน้า "${settings.hawbPrefix}" ไม่ใช่ BKKA ตามด้วยปี 2 หลัก จึงไม่ตรวจเลขขึ้นต้น`);
  if (Object.entries(defaults.lengths).some(([key, n]) => settings.lengths[key as keyof Settings["lengths"]] !== n)) list.push("ความยาวรูปแบบเลขถูกแก้จากค่าเริ่มต้น");
  return list;
}