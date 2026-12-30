/** ไฟล์สำรองข้อมูลทั้งหมดของแอป (JSON) — ใช้ย้ายเครื่อง หรือกู้คืนเมื่อข้อมูลในเบราว์เซอร์หาย */
import type { PersistedData } from "@/store/usePettyCashStore";

const APP = "petty-cash-checker";
const VERSION = 1;

export class BackupError extends Error {}

export function makeBackup(data: PersistedData, savedAt = new Date()): string {
  return JSON.stringify({ app: APP, version: VERSION, savedAt: savedAt.toISOString(), data });
}

export function backupFileName(savedAt = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `petty-cash-backup-${savedAt.getFullYear()}-${p(savedAt.getMonth() + 1)}-${p(savedAt.getDate())}-${p(savedAt.getHours())}${p(savedAt.getMinutes())}.json`;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** ทุกแถวต้องเป็น object และช่องข้อความที่หน้าจอใช้ต้องเป็นข้อความจริง */
function rows(data: Record<string, unknown>, key: string, texts: string[], required = true, optional: string[] = []) {
  const list = data[key];
  if (list === undefined && !required) return;
  if (!Array.isArray(list) || !list.every((row) => isObject(row) && texts.every((t) => typeof row[t] === "string") &&
    optional.every((t) => row[t] === undefined || typeof row[t] === "string"))) {
    throw new BackupError(`ข้อมูลส่วน ${key} ในไฟล์สำรองเสียหาย`);
  }
}

export function parseBackup(text: string): { savedAt: string; data: PersistedData } {
  let file: unknown;
  try {
    file = JSON.parse(text.trim()); // trim ตัด BOM ออกด้วย
  } catch {
    throw new BackupError("อ่านไฟล์ไม่ได้ — ไม่ใช่ไฟล์สำรองของเว็บนี้");
  }
  if (!isObject(file) || file.app !== APP || !isObject(file.data)) throw new BackupError("ไม่ใช่ไฟล์สำรองของเว็บนี้");
  if (file.version !== VERSION) throw new BackupError("ไฟล์สำรองมาจากเว็บรุ่นอื่น เปิดไม่ได้");
  const data = file.data;
  rows(data, "payments", ["consignee", "hawbRaw", "jobRaw", "description", "date"]);
  rows(data, "vouchers", ["hawbInput", "consigneeInput", "jobInput"], true, ["descriptionInput"]);
  rows(data, "errorLog", ["hawb", "errorType", "detail"]);
  rows(data, "history", ["closedAt", "name"], false);
  rows(data, "paperAlerts", ["kind", "company", "typed"], false);
  if (data.checkTime != null && !isObject(data.checkTime)) throw new BackupError("ข้อมูลเวลาตรวจในไฟล์สำรองเสียหาย");
  if (data.settings !== undefined && !isObject(data.settings)) throw new BackupError("ข้อมูลตั้งค่าในไฟล์สำรองเสียหาย");
  if (data.source != null && !isObject(data.source)) throw new BackupError("ข้อมูลแหล่งไฟล์ในไฟล์สำรองเสียหาย");
  return { savedAt: typeof file.savedAt === "string" ? file.savedAt : "", data: data as unknown as PersistedData };
}
