/** ข้อมูลหนึ่งแถวของชีต Payment List (คอลัมน์ A–L) — เก็บแถวว่างไว้ด้วยเพื่อให้ตำแหน่งตรงกับ Excel */
export interface PaymentRow {
  date: string;
  payTo: string;
  description: string;
  consignee: string;
  hawbRaw: string;
  jobRaw: string;
  flightNo: string;
  consolNo: string;
  costAmount: number | null;
  inputVat: number | null;
  wht: number | null;
  netPaid: number | null;
  /** คอลัมน์ Z (ไม่บังคับ) ใช้ตรวจยอดคงเหลือต่อเนื่อง */
  balanceAmount?: number | null;
  /** คอลัมน์ AA (ไม่บังคับ) สถานะจากไฟล์ Consol — เก็บไว้แสดง/Export ไม่ใช้ตรวจ */
  consolStatus?: string;
}

/** ใบ Expenses Voucher ที่คีย์ (คอลัมน์ B, C, D, N) */
export interface VoucherRow {
  hawbInput: string;
  consigneeInput: string;
  costAmountInput: number | null;
  jobInput: string;
}

export interface ErrorLogRow {
  foundDate: string; // YYYY-MM-DD
  batchName: string;
  hawb: string;
  errorType: string;
  detail: string;
  notifiedDate: string;
  resolvedDate: string;
  rejectRounds: number | null;
  period: "ก่อน" | "หลัง" | "";
}

export interface Settings {
  hawbPrefix: string;
  standardRates: number[];
  errorTypes: string[];
  companyAliases: Record<string, string>;
  lengths: { bkka: number; s: number; bkk: number; mawb: number; sbkka: number; b0: number };
}

export type HawbType = "BKKA" | "BKK" | "S" | "MAWB" | "อื่นๆ" | "";
export type RowStatus = "OK" | "ตรวจ" | "";

/** ข้อความผลตรวจตรงกับที่สูตร Excel แสดง ("" = ไม่ตรวจข้อนั้น) */
export interface PaymentResult {
  w: string;
  x: string;
  hawbFormat: string;
  hawbType: HawbType;
  jobFormat: string;
  hawbJobMatch: string;
  conflictCheck: string;
  duplicateCheck: string;
  amountCheck: string;
  voucherMatch: string;
  balanceCheck: string;
  status: RowStatus;
  issueText: string;
  companyKey: string;
}

export interface VoucherResult {
  expandedHawb: string;
  expandedJob: string;
  excelConsignee: string;
  excelAmount: number | null;
  excelJob: string;
  hawbResult: string;
  consigneeResult: string;
  costResult: string;
  jobResult: string;
  summary: string;
  suggestion: string;
}
