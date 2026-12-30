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
  /** เลขแถวจริงในไฟล์ Excel ที่นำเข้า (ข้อมูลที่บันทึกก่อนมีช่องนี้ = ไม่มี) */
  sheetRow?: number;
  /** ข้อความเดิมในช่อง Cost Amount เมื่ออ่านเป็นตัวเลขไม่ได้ เช่น #N/A */
  costRaw?: string;
  /** รายจ่ายของ HAWB เดียวกันที่อยู่ในไฟล์เดียวกันแต่ไม่ได้เลือกนำเข้า (งวดก่อน) */
  prior?: PriorClaim;
}

/** รายการของ HAWB เดียวกันที่เคยเบิกไปแล้ว */
export interface PriorClaim {
  /** เบิกไว้ที่ไหน เช่น "ในงวดที่ปิด 01/12/2026" */
  where: string;
  /** ยอด (ค่าบวก) */
  amount: number;
  description: string;
}

/** ใบ Expenses Voucher ที่คีย์ (คอลัมน์ B, C, D, N) */
export interface VoucherRow {
  hawbInput: string;
  consigneeInput: string;
  costAmountInput: number | null;
  jobInput: string;
  /** หมวดค่าใช้จ่ายตามใบ เช่น Customs+DG (ใบที่บันทึกก่อนมีช่องนี้ = ไม่มี จึงไม่เทียบ) */
  descriptionInput?: string;
  /** จุดเตือนของแถวในไฟล์ที่ผู้ตรวจดูกับใบแล้วยืนยันว่าถูกต้อง (ข้อความเดียวกับผลตรวจ) */
  confirmed?: string[];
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

/** สรุปตัวเลขของงวดที่ปิดไปแล้ว (เก็บตอนเริ่มงวดใหม่) */
export interface PeriodSummary {
  closedAt: string; // ISO
  name: string;
  rows: number;
  flagged: number;
  vouchers: number;
  vouchersBad: number;
  expenseTotal: number;
  difference: number;
  /** รายจ่ายที่มีใบแล้วของงวดนี้ ใช้จับการเบิกซ้ำข้ามงวด (งวดที่ปิดก่อนมีช่องนี้ = ไม่มี) */
  claims?: [hawb: string, job: string, amount: number, description: string][];
}

export interface Settings {
  hawbPrefix: string;
  /** HAWB แบบ BKKA ต้องขึ้นต้นด้วยรหัสนำหน้าตามด้วย 0 (เช่น BKKA260) — false = ตรวจแค่ความยาวแบบสูตร Excel เดิม */
  hawbLeadingZero?: boolean;
  standardRates: number[];
  /** ตรวจยอดตาม Description (Customs 200, DG 321, Customs+DG 521) — false = ตรวจตามอัตรามาตรฐานอย่างเดียวแบบสูตร Excel เดิม */
  descriptionRates?: boolean;
  /** ตรวจจุดที่สูตร Excel ไม่ได้ดู (extra-checks.ts) — false = เหลือเท่าสูตร Excel เดิม */
  extraChecks?: boolean;
  /** ช่วงต้นปี: ยอมรับ HAWB ที่ขึ้นต้นด้วยปีก่อนหน้าด้วย */
  hawbPrevYear?: boolean;
  /** รหัสขึ้นต้น HAWB แบบพิเศษที่ผู้ใช้ยืนยันว่าถูกต้อง (นอกจากรายการใน hawb-kinds.ts) */
  hawbKinds?: string[];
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
  /** Description ของรายจ่ายต้องเป็น Customs / OT / DG (กฎเพิ่มจากงานจริง ไม่มีในสูตร Excel) */
  descriptionCheck: string;
  amountCheck: string;
  voucherMatch: string;
  balanceCheck: string;
  /** ชื่อบริษัทและวันที่ในแถว (กฎเพิ่ม ไม่มีในสูตร Excel) */
  rowCheck: string;
  /** ใบกระดาษของ HAWB นี้ที่บันทึกแล้วไม่ตรงกับไฟล์ (กฎเพิ่ม ไม่มีในสูตร Excel) */
  paperCheck: string;
  status: RowStatus;
  issueText: string;
  companyKey: string;
}

export interface VoucherResult {
  expandedHawb: string;
  expandedJob: string;
  excelConsignee: string;
  excelDescription: string;
  excelAmount: number | null;
  excelJob: string;
  hawbResult: string;
  consigneeResult: string;
  descriptionResult: string;
  costResult: string;
  jobResult: string;
  /** ช่องที่ยังไม่ได้กรอกตามใบ (กฎเพิ่ม ไม่มีในสูตร Excel) */
  missingResult: string;
  summary: string;
  suggestion: string;
}

/** ครั้งที่เว็บเตือนตอนพิมพ์จากใบ: เลขไม่มีในแผ่น หรือยอดไม่ตรงกับไฟล์ */
export interface PaperAlert {
  kind: "hawb" | "amount";
  company: string;
  typed: string;
  /** ผู้ตรวจดูซ้ำแล้วยืนยันว่าใบเขียนแบบนั้นจริง */
  onPaper: boolean;
}

/** เวลาที่ใช้ตรวจใบของงวด (มิลลิวินาที) */
export interface CheckTime {
  activeMs: number;
  lastAt: number;
}
