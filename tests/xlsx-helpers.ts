import * as XLSX from "xlsx";

export const CONSOL_HEADER = [
  "Date", "Pay to", "Description", "Consignee / Customer", "HAWB # / MAWB #", "Job #",
  "Flight No.", "Consol #", "Cost Amount", "Input VAT", "WHT", "Net Paid (-ve)",
];

/** สร้างไฟล์ .xlsx ในหน่วยความจำ */
export function makeBook(sheets: Record<string, unknown[][]>, bookType: XLSX.BookType = "xlsx"): Uint8Array {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType }));
}

/** Excel serial ของวันที่ (ระบบ 1900) */
export const serial = (y: number, m: number, d: number) => (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000;
