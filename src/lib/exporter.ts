/**
 * Export ลงแม่แบบ PettyCash_Checker_Pro.xlsx โดยแก้ XML ในไฟล์ .xlsx ตรง ๆ
 * - ไม่แตะไฟล์อื่นในแพ็กเกจ (กราฟ, drawings, styles, Dropdown, Conditional Formatting คงเดิมทุกไบต์)
 * - เขียนเฉพาะช่อง Input และปฏิเสธถ้าเซลล์นั้นมีสูตร
 * - ไฟล์แม่แบบไม่ถูกแก้: ทำงานบนสำเนาใน memory แล้วสร้างไฟล์ใหม่สำหรับดาวน์โหลด
 */
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import type { ErrorLogRow, PaymentRow, Settings, VoucherRow } from "./types";

export const TEMPLATE_URL = "/templates/PettyCash_Checker_Pro.xlsx";
const FIRST_ROW = 5;
/** จำนวนแถวที่สูตรในแม่แบบรองรับ */
export const LIMITS = { payments: 2000, vouchers: 2000, errorLog: 500, standardRates: 20, aliases: 200 };

export class ExportError extends Error {
  name = "ExportError";
}

export interface ExportData {
  payments: PaymentRow[];
  vouchers: VoucherRow[];
  errorLog: ErrorLogRow[];
  settings: Settings;
}

type Value = string | number | null;
/** แถว → คอลัมน์ → ค่า */
type Edits = Map<number, Map<string, Value>>;

// ---------- ค่าในเซลล์ ----------

const EXCEL_EPOCH = Date.UTC(1899, 11, 30);
const serialOf = (y: number, m: number, d: number) => {
  const t = Date.UTC(y, m - 1, d);
  const back = new Date(t);
  return back.getUTCFullYear() === y && back.getUTCMonth() === m - 1 && back.getUTCDate() === d
    ? (t - EXCEL_EPOCH) / 86_400_000
    : null;
};

/** "DD/MM/YYYY" หรือ "YYYY-MM-DD" → Excel serial (เซลล์ในแม่แบบจัดรูปแบบ dd/mm/yyyy ไว้แล้ว) ไม่ใช่วันที่ → ข้อความเดิม */
export function dateValue(text: string): Value {
  const t = text.trim();
  if (!t) return null;
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (m) return serialOf(+m[3], +m[2], +m[1]) ?? t;
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) return serialOf(+m[1], +m[2], +m[3]) ?? t;
  return t;
}

const text = (v: string | undefined | null): Value => (v && v.trim() !== "" ? v : null);
const num = (v: number | null | undefined): Value => (typeof v === "number" && Number.isFinite(v) ? v : null);

const escapeXml = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "")
    .slice(0, 32767)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const unescapeXml = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

function cellXml(ref: string, attrs: string, value: Value): string {
  const style = /\bs="(\d+)"/.exec(attrs);
  const s = style ? ` s="${style[1]}"` : "";
  if (value === null || value === "") return `<c r="${ref}"${s}/>`;
  if (typeof value === "number") return `<c r="${ref}"${s}><v>${value}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

const colIndex = (col: string) => [...col].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const ROW_RE = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
const CELL_RE = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;

interface CellPart {
  col: string;
  attrs: string;
  inner: string;
  xml: string;
}

/** ใส่ค่าลงเซลล์ในชีต (ไม่แก้ส่วนอื่นของ XML) */
export function applyEdits(xml: string, edits: Edits, sheetName: string): string {
  if (!edits.size) return xml;
  const pending = new Set(edits.keys());
  const out = xml.replace(ROW_RE, (rowXml, rowAttrs: string, content: string | undefined) => {
    const rowNo = Number(/\br="(\d+)"/.exec(rowAttrs)?.[1]);
    const rowEdits = edits.get(rowNo);
    if (!rowEdits) return rowXml;
    pending.delete(rowNo);

    const cells: CellPart[] = [];
    for (const m of (content ?? "").matchAll(CELL_RE)) {
      const col = /\br="([A-Z]+)\d+"/.exec(m[1])?.[1];
      if (!col) throw new ExportError(`ชีต ${sheetName} แถว ${rowNo}: เซลล์ไม่มีตำแหน่ง`);
      cells.push({ col, attrs: m[1], inner: m[2] ?? "", xml: m[0] });
    }
    let inserted = false;
    for (const [col, value] of rowEdits) {
      const ref = `${col}${rowNo}`;
      const existing = cells.find((c) => c.col === col);
      if (existing) {
        if (/<f[\s>/]/.test(existing.inner)) throw new ExportError(`ไม่เขียนทับสูตร: ${sheetName}!${ref}`);
        existing.xml = cellXml(ref, existing.attrs, value);
      } else if (value !== null) {
        cells.push({ col, attrs: "", inner: "", xml: cellXml(ref, "", value) });
        inserted = true;
      }
    }
    cells.sort((a, b) => colIndex(a.col) - colIndex(b.col));
    const attrs = inserted ? rowAttrs.replace(/\sspans="[^"]*"/, "") : rowAttrs;
    return `<row${attrs}>${cells.map((c) => c.xml).join("")}</row>`;
  });
  if (pending.size) throw new ExportError(`แม่แบบไม่มีแถว ${[...pending].sort((a, b) => a - b)[0]} ในชีต ${sheetName}`);
  return out;
}

/** อ่านค่าเซลล์จาก XML ของชีต (ใช้ดูอัตรามาตรฐานเดิมในแม่แบบ) */
export function readCells(xml: string, refs: Set<string>): Map<string, Value> {
  const found = new Map<string, Value>();
  for (const m of xml.matchAll(CELL_RE)) {
    const ref = /\br="([A-Z]+\d+)"/.exec(m[1])?.[1];
    if (!ref || !refs.has(ref)) continue;
    const inner = m[2] ?? "";
    const str = /<t\b[^>]*>([\s\S]*?)<\/t>/.exec(inner);
    const v = /<v>([\s\S]*?)<\/v>/.exec(inner);
    found.set(ref, str ? unescapeXml(str[1]) : v && v[1] !== "" ? (/\bt="(s|str|inlineStr)"/.test(m[1]) ? unescapeXml(v[1]) : Number(v[1])) : null);
  }
  return found;
}

// ---------- แพ็กเกจ .xlsx ----------

function sheetPaths(files: Record<string, Uint8Array>): Map<string, string> {
  const workbook = strFromU8(files["xl/workbook.xml"]);
  const rels = strFromU8(files["xl/_rels/workbook.xml.rels"]);
  const targets = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /\bId="([^"]+)"/.exec(m[0])?.[1];
    const target = /\bTarget="([^"]+)"/.exec(m[0])?.[1];
    if (id && target) targets.set(id, target.startsWith("/") ? target.slice(1) : `xl/${target}`);
  }
  const paths = new Map<string, string>();
  for (const m of workbook.matchAll(/<sheet\b[^>]*>/g)) {
    const name = /\bname="([^"]+)"/.exec(m[0])?.[1];
    const id = /\br:id="([^"]+)"/.exec(m[0])?.[1];
    if (name && id && targets.has(id)) paths.set(unescapeXml(name), targets.get(id)!);
  }
  return paths;
}

/** สั่งให้ Excel คำนวณใหม่ทั้งหมดเมื่อเปิดไฟล์ */
function forceRecalc(workbookXml: string): string {
  const calcPr = /<calcPr\b[^>]*?\/?>/.exec(workbookXml);
  if (calcPr) {
    const tag = calcPr[0];
    const next = /\bfullCalcOnLoad="[^"]*"/.test(tag)
      ? tag.replace(/\bfullCalcOnLoad="[^"]*"/, 'fullCalcOnLoad="1"')
      : tag.replace(/<calcPr\b/, '<calcPr fullCalcOnLoad="1"');
    return workbookXml.replace(tag, next);
  }
  const anchor = workbookXml.includes("</definedNames>") ? "</definedNames>" : "</sheets>";
  return workbookXml.replace(anchor, `${anchor}<calcPr fullCalcOnLoad="1"/>`);
}

/** ลบค่าที่คำนวณไว้เดิมในเซลล์สูตร เพื่อไม่ให้เห็นผลเก่าก่อน Excel คำนวณใหม่ */
const clearCachedValues = (xml: string) =>
  xml.replace(/<c\b([^>]*?)>(<f\b[\s\S]*?)<\/c>/g, (_, attrs: string, inner: string) =>
    `<c${attrs.replace(/\st="(?:str|n|b|e)"/, "")}>${inner.replace(/<v>[\s\S]*?<\/v>|<v\/>/g, "")}</c>`);

function rowsToEdits<T>(items: T[], columns: [string, (item: T) => Value][]): Edits {
  const edits: Edits = new Map();
  items.forEach((item, i) => {
    const row = new Map<string, Value>();
    for (const [col, pick] of columns) {
      const value = pick(item);
      if (value !== null) row.set(col, value);
    }
    if (row.size) edits.set(FIRST_ROW + i, row);
  });
  return edits;
}

function settingsEdits(settings: Settings, sheetXml: string): Edits {
  const edits: Edits = new Map();
  const put = (row: number, col: string, value: Value) => {
    if (!edits.has(row)) edits.set(row, new Map());
    edits.get(row)!.set(col, value);
  };
  put(3, "B", settings.hawbPrefix);
  const { lengths } = settings;
  [lengths.bkka, lengths.s, lengths.bkk, lengths.mawb, lengths.sbkka, lengths.b0].forEach((n, i) => put(5 + i, "I", n));

  // อัตรามาตรฐาน A7:A26 เขียนเฉพาะเมื่อชุดตัวเลขต่างจากแม่แบบ และคงคำอธิบาย (B) ของอัตราเดิมไว้
  const refs = new Set(Array.from({ length: 20 }, (_, i) => [`A${7 + i}`, `B${7 + i}`]).flat());
  const cells = readCells(sheetXml, refs);
  const original: { rate: number; note: Value }[] = [];
  for (let r = 7; r <= 26; r++) {
    const rate = cells.get(`A${r}`);
    if (typeof rate === "number") original.push({ rate, note: cells.get(`B${r}`) ?? null });
  }
  const key = (rates: number[]) => [...new Set(rates)].sort((a, b) => a - b).join(",");
  if (key(settings.standardRates) !== key(original.map((o) => o.rate))) {
    settings.standardRates.forEach((rate, i) => {
      put(7 + i, "A", rate);
      put(7 + i, "B", original.find((o) => o.rate === rate)?.note ?? null);
    });
    for (let i = settings.standardRates.length; i < 20; i++) { put(7 + i, "A", null); put(7 + i, "B", null); }
  }

  Object.entries(settings.companyAliases).forEach(([from, to], i) => {
    put(5 + i, "Z", from);
    put(5 + i, "AA", to);
  });
  return edits;
}

function checkLimits(data: ExportData) {
  const over = (count: number, limit: number, what: string) => {
    if (count > limit) throw new ExportError(`${what} มี ${count.toLocaleString()} รายการ เกินที่แม่แบบรองรับ (${limit.toLocaleString()})`);
  };
  over(data.payments.length, LIMITS.payments, "Payment List");
  over(data.vouchers.length, LIMITS.vouchers, "Voucher Check");
  over(data.errorLog.length, LIMITS.errorLog, "Error Log");
  over(data.settings.standardRates.length, LIMITS.standardRates, "อัตรามาตรฐาน");
  over(Object.keys(data.settings.companyAliases).length, LIMITS.aliases, "ตารางชื่อบริษัท");
}

/** สร้างไฟล์ Export จากสำเนาของแม่แบบ (template ไม่ถูกแก้) */
export function buildExport(template: Uint8Array, data: ExportData): Uint8Array {
  checkLimits(data);
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(template);
  } catch {
    throw new ExportError("ไฟล์แม่แบบเสียหาย");
  }
  const paths = sheetPaths(files);
  const path = (name: string) => {
    const p = paths.get(name);
    if (!p || !files[p]) throw new ExportError(`แม่แบบไม่มีชีต ${name}`);
    return p;
  };

  const sheets: [string, (xml: string) => Edits][] = [
    ["Payment List", () => rowsToEdits(data.payments, [
      ["A", (r) => dateValue(r.date)], ["B", (r) => text(r.payTo)], ["C", (r) => text(r.description)],
      ["D", (r) => text(r.consignee)], ["E", (r) => text(r.hawbRaw)], ["F", (r) => text(r.jobRaw)],
      ["G", (r) => text(r.flightNo)], ["H", (r) => text(r.consolNo)], ["I", (r) => num(r.costAmount)],
      ["J", (r) => num(r.inputVat)], ["K", (r) => num(r.wht)], ["L", (r) => num(r.netPaid)],
      ["Z", (r) => num(r.balanceAmount)], ["AA", (r) => text(r.consolStatus)],
    ])],
    ["Voucher Check", () => rowsToEdits(data.vouchers, [
      ["B", (v) => text(v.hawbInput)], ["C", (v) => text(v.consigneeInput)],
      ["D", (v) => num(v.costAmountInput)], ["N", (v) => text(v.jobInput)],
    ])],
    ["Error Log", () => rowsToEdits(data.errorLog, [
      ["A", (e) => dateValue(e.foundDate)], ["B", (e) => text(e.batchName)], ["C", (e) => text(e.hawb)],
      ["D", (e) => text(e.errorType)], ["E", (e) => text(e.detail)], ["F", (e) => dateValue(e.notifiedDate)],
      ["G", (e) => dateValue(e.resolvedDate)], ["I", (e) => num(e.rejectRounds)], ["J", (e) => text(e.period)],
    ])],
    ["ตั้งค่า", (xml) => settingsEdits(data.settings, xml)],
  ];

  const changed = new Map<string, Uint8Array>();
  for (const [name, makeEdits] of sheets) {
    const p = path(name);
    const xml = strFromU8(files[p]);
    changed.set(p, strToU8(applyEdits(xml, makeEdits(xml), name)));
  }
  for (const p of paths.values()) {
    if (!files[p]) continue;
    const xml = strFromU8(changed.get(p) ?? files[p]);
    const cleared = clearCachedValues(xml);
    if (cleared !== xml) changed.set(p, strToU8(cleared));
  }
  changed.set("xl/workbook.xml", strToU8(forceRecalc(strFromU8(files["xl/workbook.xml"]))));

  // calcChain เก่าอาจชี้เซลล์ผิดหลังแก้ไข: ลบทิ้งให้ Excel สร้างใหม่
  const dropped = new Set<string>();
  if (files["xl/calcChain.xml"]) {
    dropped.add("xl/calcChain.xml");
    changed.set("[Content_Types].xml", strToU8(strFromU8(files["[Content_Types].xml"]).replace(/<Override\b[^>]*calcChain[^>]*\/>/, "")));
    changed.set("xl/_rels/workbook.xml.rels", strToU8(strFromU8(files["xl/_rels/workbook.xml.rels"]).replace(/<Relationship\b[^>]*calcChain[^>]*\/>/, "")));
  }

  const out: Zippable = {};
  for (const name of Object.keys(files)) {
    if (!dropped.has(name)) out[name] = changed.get(name) ?? files[name];
  }
  return zipSync(out, { level: 6 });
}

export function exportFileName(date = new Date()): string {
  const ymd = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  return `PettyCash_Checker_Export_${ymd}.xlsx`;
}

/** (เบราว์เซอร์) โหลดแม่แบบ → สร้างไฟล์ใหม่ → ดาวน์โหลด */
export async function downloadExport(data: ExportData): Promise<{ fileName: string; size: number }> {
  const response = await fetch(TEMPLATE_URL, { cache: "no-cache" });
  if (!response.ok) throw new ExportError(`โหลดไฟล์แม่แบบไม่ได้ (${response.status})`);
  const bytes = buildExport(new Uint8Array(await response.arrayBuffer()), data);
  const fileName = exportFileName();
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { fileName, size: bytes.length };
}
