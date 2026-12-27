import type { Settings } from "./types";

export const ERROR_TYPES = [
  "HAWB ผิด", "Job # ผิด", "Description ผิด", "ยอดเงินผิด", "ชื่อบริษัทไม่ตรง", "HAWB ซ้ำ",
  "ไม่มีใบ Voucher", "มีใบ Voucher แต่ไม่ลงใน Excel", "เบิกรายการที่ไม่ควรเบิก",
  "เอกสารผิดชุด", "อื่นๆ",
];

/** จำนวนสูงสุดในหน้า Settings (ตามจำนวนช่องในแม่แบบ Excel เดิม) */
export const LIMITS = { standardRates: 20, aliases: 200 };

export const DEFAULT_SETTINGS: Settings = {
  hawbPrefix: "BKKA26",
  standardRates: [150, 200, 321, 350, 400, 471, 521, 600, 800],
  errorTypes: ERROR_TYPES,
  companyAliases: {},
  lengths: { bkka: 12, s: 11, bkk: 11, mawb: 11, sbkka: 11, b0: 9 },
};
