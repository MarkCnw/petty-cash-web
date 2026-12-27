/** เลขไทยและตัวเต็มความกว้าง (จากการคัดลอก) เป็นตัวปกติ ตัดช่องว่างที่มองไม่เห็น */
const plain = (value: string) =>
  value.normalize("NFKC").replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0e50)).replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, "");

/** ตัดช่องว่างและขีดทุกแบบ ตามสูตรคอลัมน์ W/X (รวมอักขระที่มองไม่เห็นซึ่งติดมาจากการคัดลอก) */
export function normCode(value: string): string {
  return plain(value).replace(/[\s\u2010-\u2015\u2212-]/g, "").toUpperCase();
}

// ลำดับสำคัญ และ " LIMITED" / " LTD" ต้องมีช่องว่างนำหน้า ตามสูตรคอลัมน์ AF
const COMPANY_NOISE = [
  "CO.,LTD.", "CO., LTD.", "CO.,LTD", "CO., LTD", "COMPANY LIMITED", " LIMITED", " LTD", ".", ",", " ",
];

export function stripCompany(value: string): string {
  return COMPANY_NOISE.reduce(
    (text, noise) => text.split(noise).join(""),
    value.toUpperCase().replace(/\u00a0/g, " "),
  );
}

const COMPANY_TAIL = new Set(["CO", "LTD", "LIMITED", "COMPANY", "จำกัด".normalize("NFKC")]);

/** ชื่อบริษัทที่ไม่สนเครื่องหมาย วงเล็บ และคำลงท้าย เช่น "ALPHA (TH) CO. LTD" = "Alpha TH Company Limited" */
export function looseCompany(value: string): string {
  const words = plain(value).toUpperCase().replace(/&/g, " AND ").split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  if (words.length > 1 && words[0] === "บริษัท") words.shift();
  while (words.length > 1 && COMPANY_TAIL.has(words[words.length - 1])) words.pop();
  return words.join("");
}

/** ชื่อมาตรฐานสำหรับเทียบ (ตัดคำลงท้ายแล้วแทนด้วยชื่อในตาราง alias ถ้ามี) */
export function companyNormalizer(aliases: Record<string, string>): (value: string) => string {
  const table = new Map<string, string>();
  for (const [from, to] of Object.entries(aliases)) {
    const key = stripCompany(from);
    if (key && !table.has(key)) table.set(key, stripCompany(to));
  }
  return (value) => {
    const key = stripCompany(value);
    return table.get(key) ?? key;
  };
}

export const isDigits = (value: string) => /^\d+$/.test(value);
export const sameAmount = (a: number, b: number) => Math.round((a - b) * 100) === 0;
export const formatAmount = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const isFlag = (result: string) => result.startsWith("✗") || result.startsWith("⚠");

/** สองเลขต่างกันแค่พิมพ์พลาดครั้งเดียว: ผิด 1 ตัว สลับตัวติดกัน ตกไป 1 ตัว หรือเกินมา 1 ตัว */
export function oneSlip(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (x: string, n: number) => x.slice(i + n);
  if (a.length > b.length) return rest(a, 1) === rest(b, 0);
  if (a.length < b.length) return rest(a, 0) === rest(b, 1);
  return rest(a, 1) === rest(b, 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(a, 2) === rest(b, 2));
}