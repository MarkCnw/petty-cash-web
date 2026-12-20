/** ตัดเฉพาะช่องว่าง ขีด และ non-breaking space ตามสูตรคอลัมน์ W/X */
export function normCode(value: string): string {
  return value.replace(/[  -]/g, "").toUpperCase();
}

// ลำดับสำคัญ และ " LIMITED" / " LTD" ต้องมีช่องว่างนำหน้า ตามสูตรคอลัมน์ AF
const COMPANY_NOISE = [
  "CO.,LTD.", "CO., LTD.", "CO.,LTD", "CO., LTD", "COMPANY LIMITED", " LIMITED", " LTD", ".", ",", " ",
];

export function stripCompany(value: string): string {
  return COMPANY_NOISE.reduce(
    (text, noise) => text.split(noise).join(""),
    value.toUpperCase().replace(/ /g, " "),
  );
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
