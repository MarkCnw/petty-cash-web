/**
 * อ่านไฟล์ Consol (.xlsx / .xls / .csv) เป็นแถว Payment List
 * หาแถวหัวตารางเอง (แถวที่มีคำว่า HAWB หรือ Cost Amount) แล้วจับคอลัมน์จากชื่อหัว
 */
import * as XLSX from "xlsx";
import { dateKey } from "./dates";
import { sameAmount, formatAmount } from "./normalize";
import type { PaymentRow } from "./types";

export { dateKey };

/** จำนวนแถวที่แม่แบบ Excel รองรับ (แถว 5–2004) */
export const MAX_ROWS = 2000;
const HEADER_SCAN_ROWS = 30;

type Field = keyof PaymentRow;

// ลำดับสำคัญ: แต่ละหัวคอลัมน์ไปเข้าช่องแรกที่ตรงและยังว่าง
const FIELDS: [Field, RegExp, string][] = [
  ["date", /^date/i, "Date"],
  ["payTo", /pay\s*to/i, "Pay to"],
  ["description", /^desc/i, "Description"],
  ["consignee", /consignee|customer/i, "Consignee / Customer"],
  ["hawbRaw", /hawb|mawb/i, "HAWB # / MAWB #"],
  ["jobRaw", /job/i, "Job #"],
  ["flightNo", /flight/i, "Flight No."],
  ["consolNo", /^consol\b/i, "Consol #"],
  ["costAmount", /cost/i, "Cost Amount"],
  ["inputVat", /vat/i, "Input VAT"],
  ["wht", /wht|withholding/i, "WHT"],
  ["netPaid", /net/i, "Net Paid (-ve)"],
  ["balanceAmount", /balance/i, "Balance Amount"],
  ["consolStatus", /^status/i, "Status"],
];
const NUMERIC = new Set<Field>(["costAmount", "inputVat", "wht", "netPaid", "balanceAmount"]);
const OPTIONAL = new Set<Field>(["balanceAmount", "consolStatus"]);
/** เลขอ้างอิง: ต้องเป็นข้อความเสมอ และคงเลข 0 นำหน้าตามรูปแบบตัวเลขของเซลล์ */
const CODES = new Set<Field>(["hawbRaw", "jobRaw", "consolNo", "flightNo"]);
/** แถวสรุปยอด เช่น Total, Grand Total, รวม, ยอดรวม */
const SUMMARY_LABEL = /^((grand|sub)\s*)?total\b|^(ยอด)?รวม/i;
const HEADER_HINT = /hawb|cost\s*amount/i;

export class ImportError extends Error {
  name = "ImportError";
}

export interface ImportResult {
  sheetName: string;
  sheetNames: string[];
  /** เลขแถวหัวตารางใน Excel (นับจาก 1) */
  headerRow: number;
  /** ตัวอักษรคอลัมน์ที่จับได้ เช่น { hawbRaw: "E" } */
  columns: Partial<Record<Field, string>>;
  rows: PaymentRow[];
  warnings: string[];
}

/** Excel serial date → DD/MM/YYYY */
export function excelDate(serial: number, date1904 = false): string {
  const d = XLSX.SSF.parse_date_code(serial, { date1904 });
  if (!d || !d.y) return String(serial);
  return `${String(d.d).padStart(2, "0")}/${String(d.m).padStart(2, "0")}/${d.y}`;
}

function toText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

/** ตัวเลข หรือ null ถ้าว่าง; NaN ถ้าเป็นข้อความที่ไม่ใช่ตัวเลข */
function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return value;
  let text = String(value).replace(/[,\s ฿]/g, "");
  if (text === "" || text === "-") return null;
  if (/^\(.*\)$/.test(text)) text = "-" + text.slice(1, -1);
  const n = Number(text);
  return Number.isFinite(n) ? n : NaN;
}

/** ข้อความที่ Excel แสดง เช่น 75877 ที่จัดรูปแบบ "000000" → "075877" */
function toCode(value: unknown, cell: XLSX.CellObject | undefined): string {
  if (typeof value !== "number") return toText(value);
  const format = cell?.z;
  if (cell && typeof format === "string" && format !== "General") {
    try {
      const shown = XLSX.utils.format_cell({ ...cell, w: undefined }).trim();
      // เลขยาว (MAWB) ในช่องแคบถูกย่อเป็น 2.18E+10 ต้องใช้เลขเต็ม
      if (!/\dE\+\d/i.test(shown)) return shown;
    } catch {
      /* ใช้ค่าดิบด้านล่าง */
    }
  }
  return Number.isInteger(value) ? BigInt(value).toString() : String(value);
}

function toDate(value: unknown, date1904: boolean): string {
  if (typeof value === "number") return excelDate(value, date1904);
  if (value instanceof Date)
    return `${String(value.getDate()).padStart(2, "0")}/${String(value.getMonth() + 1).padStart(2, "0")}/${value.getFullYear()}`;
  return toText(value);
}

function mapHeader(row: unknown[]): Map<Field, number> {
  const map = new Map<Field, number>();
  row.forEach((cell, col) => {
    const text = toText(cell);
    if (!text) return;
    const hit = FIELDS.find(([field, pattern]) => !map.has(field) && pattern.test(text));
    if (hit) map.set(hit[0], col);
  });
  return map;
}

/** แถวหัวตาราง = แถวที่มีคำ HAWB / Cost Amount และจับคอลัมน์ได้มากที่สุดใน 30 แถวแรก */
function findHeader(grid: unknown[][]): { index: number; map: Map<Field, number> } | null {
  let best: { index: number; map: Map<Field, number> } | null = null;
  grid.slice(0, HEADER_SCAN_ROWS).forEach((row, index) => {
    if (!row.some((cell) => HEADER_HINT.test(toText(cell)))) return;
    const map = mapHeader(row);
    if (!best || map.size > best.map.size) best = { index, map };
  });
  return best;
}

function readSheet(name: string, ws: XLSX.WorkSheet, sheetNames: string[], date1904: boolean): ImportResult | null {
  if (!ws["!ref"]) return null;
  const origin = XLSX.utils.decode_range(ws["!ref"]).s;
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null, blankrows: true });
  const dense = (ws as { "!data"?: (XLSX.CellObject | undefined)[][] })["!data"];
  return readGrid(grid, { name, sheetNames, date1904, origin, cellAt: (r, c) => dense?.[r]?.[c] });
}

interface GridSource {
  name: string;
  sheetNames: string[];
  date1904: boolean;
  /** มุมซ้ายบนของข้อมูลในชีต (ไว้คำนวณเลขแถว/ตัวอักษรคอลัมน์) */
  origin: { r: number; c: number };
  /** เซลล์ต้นฉบับ (มีรูปแบบตัวเลข) — ไม่มีเมื่อวางจากคลิปบอร์ด */
  cellAt?: (r: number, c: number) => XLSX.CellObject | undefined;
  /** วันที่เป็นข้อความที่ Excel แสดง เช่น 8/Dec/26 → แปลงเป็น DD/MM/YYYY */
  textDates?: boolean;
}

/** ตาราง 2 มิติ (จากชีตหรือจากข้อความที่วาง) → แถว Payment List */
function readGrid(grid: unknown[][], { name, sheetNames, date1904, origin, cellAt, textDates }: GridSource): ImportResult | null {
  const header = findHeader(grid);
  if (!header) return null;

  const headerRow = origin.r + header.index + 1;
  const { map } = header;
  const missing = FIELDS.filter(([field]) => (field === "hawbRaw" || field === "costAmount") && !map.has(field));
  if (missing.length)
    throw new ImportError(
      `ชีต "${name}" แถว ${headerRow}: ไม่พบคอลัมน์ ${missing.map(([, , label]) => label).join(", ")}`,
    );

  const cells = (row: unknown[]) => [...map.values()].map((col) => row[col]);
  const blank = (row: unknown[]) => cells(row).every((v) => toText(v) === "");
  const at = (row: unknown[], field: Field) => (map.has(field) ? toText(row[map.get(field)!]) : "");
  const summaryRow = (row: unknown[]) =>
    row.some((v) => typeof v === "string" && SUMMARY_LABEL.test(v.trim())) && !at(row, "date") && !at(row, "hawbRaw");
  const body = grid.slice(header.index + 1);
  let end = body.length;
  let summaries = 0;
  let fileTotal: number | null = null;
  for (;;) {
    const last = body[end - 1] ?? [];
    if (end > 0 && blank(last)) end--;
    else if (end > 0 && summaryRow(last)) {
      const n = toNumber(last[map.get("costAmount")!]);
      if (n !== null && !Number.isNaN(n)) fileTotal = n; // แถวบนสุดของกลุ่มสรุป = ยอดรวมของตาราง
      end--;
      summaries++;
    }
    else break;
  }
  if (end === 0) throw new ImportError(`ชีต "${name}" (หัวตารางแถว ${headerRow}) ยังไม่มีข้อมูลรายการ`);

  const badNumbers = new Map<Field, number>();
  const rows = body.slice(0, end).map((raw = [], i) => {
    const row: Record<string, unknown> = {};
    for (const [field] of FIELDS) {
      const value = map.has(field) ? raw[map.get(field)!] : null;
      if (field === "date") row[field] = textDates ? normalizeDateText(toText(value)) : toDate(value, date1904);
      else if (CODES.has(field)) {
        const r = origin.r + header.index + 1 + i;
        row[field] = toCode(value, map.has(field) ? cellAt?.(r, origin.c + map.get(field)!) : undefined);
      }
      else if (NUMERIC.has(field)) {
        const n = toNumber(value);
        if (Number.isNaN(n)) badNumbers.set(field, (badNumbers.get(field) ?? 0) + 1);
        row[field] = Number.isNaN(n) ? null : n;
        if (field === "costAmount" && Number.isNaN(n)) row.costRaw = toText(value).slice(0, 40);
      } else row[field] = toText(value);
    }
    row.sheetRow = headerRow + 1 + i;
    return row as unknown as PaymentRow;
  });

  const warnings: string[] = [];
  const absent = FIELDS.filter(([field]) => !map.has(field) && !OPTIONAL.has(field)).map(([, , label]) => label);
  if (absent.length) warnings.push(`ไม่พบคอลัมน์ ${absent.join(", ")} (ปล่อยว่างไว้)`);
  for (const [field, count] of badNumbers)
    warnings.push(`คอลัมน์ ${FIELDS.find(([f]) => f === field)![2]} มีค่าที่ไม่ใช่ตัวเลข ${count} แถว (ถือเป็นช่องว่าง)`);
  if (summaries) warnings.push(`ตัดแถวสรุปยอดท้ายตาราง ${summaries} แถว`);
  if (fileTotal !== null) {
    const costs = rows.map((r) => r.costAmount ?? 0);
    const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
    const total = sum(costs);
    const fits = [total, sum(costs.filter((c) => c < 0)), sum(costs.filter((c) => c > 0))].some((n) => sameAmount(Math.abs(n), Math.abs(fileTotal!)));
    if (!fits) warnings.push(`ยอดรวมท้ายไฟล์ ${formatAmount(fileTotal)} ไม่เท่ากับผลรวมทุกแถว ${formatAmount(total)}`);
  }
  const alike = sheetNames.filter((n) => n !== name && /payment\s*list/i.test(n));
  if (alike.length) warnings.push(`ไฟล์นี้มีชีต ${alike.join(", ")} ด้วย ดูว่าเลือกชีตถูกไหม (กำลังใช้ "${name}")`);
  if (rows.length > MAX_ROWS)
    warnings.push(`มี ${rows.length.toLocaleString()} แถว เกิน ${MAX_ROWS.toLocaleString()} แถวที่แม่แบบ Excel รองรับ`);

  const columns = Object.fromEntries(
    [...map].map(([field, col]) => [field, XLSX.utils.encode_col(origin.c + col)]),
  ) as ImportResult["columns"];
  return { sheetName: name, sheetNames, headerRow, columns, rows, warnings };
}

/**
 * อ่านไฟล์ Consol ถ้าไม่ระบุชีต: ใช้ชีต "Payment List" ถ้ามี ไม่งั้นใช้ชีตแรกที่หาหัวตารางเจอ
 */
export function readConsol(data: ArrayBuffer | Uint8Array, options: { sheetName?: string } = {}): ImportResult {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let sheetNames: string[];
  try {
    sheetNames = XLSX.read(bytes, { type: "array", bookSheets: true }).SheetNames;
  } catch {
    throw new ImportError("อ่านไฟล์ไม่ได้ — ต้องเป็นไฟล์ Excel (.xlsx, .xls) หรือ .csv");
  }
  if (options.sheetName && !sheetNames.includes(options.sheetName))
    throw new ImportError(`ไม่พบชีต "${options.sheetName}" ในไฟล์`);

  const wanted = options.sheetName ?? (sheetNames.includes("Payment List") ? "Payment List" : undefined);
  const wb = XLSX.read(bytes, {
    type: "array",
    dense: true,
    raw: true, // CSV: ไม่ให้แปลงวันที่แบบ US เอง
    cellFormula: false,
    cellHTML: false,
    cellText: false,
    cellNF: true, // เก็บรูปแบบตัวเลข เพื่อคงเลข 0 นำหน้าของ HAWB / Job #
    ...(wanted ? { sheets: wanted } : {}),
  });
  const date1904 = Boolean(wb.Workbook?.WBProps?.date1904);

  for (const name of wanted ? [wanted] : sheetNames) {
    const result = wb.Sheets[name] && readSheet(name, wb.Sheets[name], sheetNames, date1904);
    if (result) return result;
  }
  throw new ImportError(
    wanted
      ? `ชีต "${wanted}" ไม่มีแถวหัวตารางที่มีคำว่า HAWB หรือ Cost Amount`
      : "ไม่พบแถวหัวตารางที่มีคำว่า HAWB หรือ Cost Amount ในชีตใดเลย",
  );
}

// ---------- วางตารางจาก Excel (Ctrl+V) ----------

export const PASTE_SHEET = "วางจาก Excel";
export const PASTE_HINT = "ไม่พบตาราง Payment List ในข้อมูลที่วาง (ลองกด Ctrl+A → Ctrl+C ใน Excel แล้ววางใหม่)";

/**
 * ข้อความ TSV ที่ Excel คัดลอก → ตาราง 2 มิติ
 * คอลัมน์คั่นด้วย Tab แถวคั่นด้วย CRLF/LF; เซลล์ที่มี Tab/ขึ้นบรรทัด/" ถูกครอบด้วย "…" และ " ข้างในเป็น ""
 * อ่านแบบสแกนสตริงรอบเดียว (ไม่สร้าง DOM) รองรับหลายหมื่นแถว
 */
export function parseTsv(text: string): string[][] {
  const rows: string[][] = [];
  if (!text.includes('"')) {
    for (const line of text.split(/\r\n|\n|\r/)) rows.push(line.split("\t"));
  } else {
    let row: string[] = [];
    let i = 0;
    const n = text.length;
    for (;;) {
      let cell = "";
      if (text[i] === '"') {
        i++;
        for (;;) {
          const q = text.indexOf('"', i);
          if (q === -1) { cell += text.slice(i); i = n; break; }
          cell += text.slice(i, q);
          if (text[q + 1] === '"') { cell += '"'; i = q + 2; } else { i = q + 1; break; }
        }
      }
      // ส่วนที่เหลือจนถึง Tab / ขึ้นบรรทัด (ปกติว่างหลังปิดเครื่องหมายคำพูด)
      let j = i;
      while (j < n && text[j] !== "\t" && text[j] !== "\n" && text[j] !== "\r") j++;
      cell += text.slice(i, j);
      row.push(cell);
      if (j >= n) { rows.push(row); break; }
      if (text[j] === "\t") { i = j + 1; continue; }
      rows.push(row);
      row = [];
      i = text[j] === "\r" && text[j + 1] === "\n" ? j + 2 : j + 1;
      if (i >= n) break;
    }
  }
  // Excel ใส่ขึ้นบรรทัดท้ายสุดเสมอ
  while (rows.length && rows[rows.length - 1].every((c) => c === "")) rows.pop();
  return rows;
}

/** วันที่ข้อความ เช่น 8/Dec/26, 2/Dec/26, 08/12/2026 → DD/MM/YYYY (อ่านไม่ออก = คงไว้ตามเดิม) */
function normalizeDateText(text: string): string {
  const key = dateKey(text);
  if (key === null) return text;
  const y = Math.floor(key / 10000), m = Math.floor(key / 100) % 100, d = key % 100;
  if (d < 1 || d > 31) return text;
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}

/**
 * ข้อความที่วางจาก Excel → ผลนำเข้าแบบเดียวกับ readConsol
 * ไม่ใช่ตาราง / หาหัวคอลัมน์ไม่เจอ → โยน ImportError (ยังไม่แตะข้อมูลเดิม)
 */
export function parsePastedExcelText(text: string): ImportResult {
  if (!text || !text.includes("\t")) throw new ImportError(PASTE_HINT);
  const grid = parseTsv(text);
  if (grid.length < 2) throw new ImportError(PASTE_HINT);
  let result: ImportResult | null;
  try {
    result = readGrid(grid, { name: PASTE_SHEET, sheetNames: [PASTE_SHEET], date1904: false, origin: { r: 0, c: 0 }, textDates: true });
  } catch (error) {
    if (error instanceof ImportError) throw new ImportError(`${error.message} — ${PASTE_HINT}`);
    throw error;
  }
  if (!result) throw new ImportError(PASTE_HINT);
  return result;
}

// ---------- กรองงวดก่อนนำเข้า (ไฟล์สะสมหลายพันแถว) ----------

export interface Facet {
  value: string;
  count: number;
}

/** ค่าที่มีในคอลัมน์ Date และ Status พร้อมจำนวนแถว (วันที่เรียงตามปฏิทิน) */
export function importFacets(rows: PaymentRow[]): { dates: Facet[]; statuses: Facet[] } {
  const count = (pick: (row: PaymentRow) => string) => {
    const map = new Map<string, number>();
    for (const row of rows) map.set(pick(row), (map.get(pick(row)) ?? 0) + 1);
    return [...map].map(([value, n]) => ({ value, count: n }));
  };
  const order = (f: Facet) => (f.value === "" ? Infinity : dateKey(f.value) ?? Infinity - 1);
  const dates = count((r) => r.date).map((f, i) => ({ f, i })).sort((a, b) => order(a.f) - order(b.f) || a.i - b.i).map(({ f }) => f);
  const statuses = count((r) => r.consolStatus ?? "").sort((a, b) => b.count - a.count);
  return { dates, statuses };
}

export interface ImportFilter {
  /** null = ไม่กรอง */
  dates: string[] | null;
  statuses: string[] | null;
  /** ล้าง Balance Amount เมื่อดึงมาบางแถว (ยอดคงเหลือข้ามแถวที่ถูกตัดออกจะไม่ต่อเนื่อง) */
  dropBalance?: boolean;
}

/** เลือกเฉพาะแถวของงวดที่จะตรวจ คงลำดับเดิมในไฟล์ */
export function filterRows(rows: PaymentRow[], filter: ImportFilter): PaymentRow[] {
  const dates = filter.dates && new Set(filter.dates);
  const statuses = filter.statuses && new Set(filter.statuses);
  const picked = rows.filter((r) => (!dates || dates.has(r.date)) && (!statuses || statuses.has(r.consolStatus ?? "")));
  return filter.dropBalance ? picked.map((r) => ({ ...r, balanceAmount: null })) : picked;
}
