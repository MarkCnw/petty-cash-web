"use client";

import { ClipboardPaste, FileUp, Loader2, Upload } from "lucide-react";
import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { filterRows, ImportError, importFacets, MAX_ROWS, parsePastedExcelText, readConsol, type ImportFilter, type ImportResult } from "@/lib/importer";
import { withEarlierClaims } from "@/lib/extra-checks";
import { duplicateHawbs } from "@/lib/hawb-duplicates";
import { importDiff, looksLikeNewPeriod, staleVoucherCount } from "@/lib/period";
import type { PaymentRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { usePettyCashStore } from "@/store/usePettyCashStore";

/** ไฟล์ล่าสุดที่วาง (ไว้เลือกชีตอื่นได้โดยไม่ต้องลากใหม่) */
export interface LoadedFile {
  name: string;
  data: Uint8Array;
  sheetNames: string[];
  /** ข้อความที่วางจาก Excel (แทนไฟล์) — ใช้เปิดหน้าต่างเลือกงวดใหม่ได้ */
  text?: string;
}

const ACCEPT = ".xlsx,.xls,.xlsm,.csv";

/** ผลอ่านไฟล์ที่รอผู้ใช้เลือกงวดก่อนนำเข้า */
export interface PendingImport {
  id: number;
  file: LoadedFile;
  result: ImportResult;
  facets: ReturnType<typeof importFacets>;
}

export function useConsolImport(onLoaded?: (file: LoadedFile) => void) {
  const applyImport = usePettyCashStore((s) => s.applyImport);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [newPeriod, setNewPeriod] = useState<{ file: LoadedFile; full: ImportResult; rows: PaymentRow[]; filterText?: string; stale: number; total: number } | null>(null);

  /** ใบ Voucher ของงวดก่อนค้างอยู่ → ถามก่อน ไม่งั้นจะถูกเอาไปเทียบกับไฟล์ใหม่ */
  function apply(file: LoadedFile, full: ImportResult, rows: PaymentRow[], filterText?: string) {
    const { vouchers, settings } = usePettyCashStore.getState();
    const stale = staleVoucherCount(rows, vouchers, settings);
    if (looksLikeNewPeriod(stale, vouchers.length)) setNewPeriod({ file, full, rows, filterText, stale, total: vouchers.length });
    else commitImport(file, full, rows, filterText);
  }

  function answerNewPeriod(startNew: boolean) {
    if (!newPeriod) return;
    if (startNew) usePettyCashStore.getState().startNewPeriod();
    commitImport(newPeriod.file, newPeriod.full, newPeriod.rows, newPeriod.filterText);
    setNewPeriod(null);
  }

  function commitImport(file: LoadedFile, full: ImportResult, rows: PaymentRow[], filterText?: string) {
    // คำเตือนเกิน 2,000 แถวคิดจากทั้งไฟล์ — ตัดทิ้งเมื่อแถวที่เลือกอยู่ในขีดจำกัดแล้ว
    const result = rows.length <= MAX_ROWS ? { ...full, warnings: full.warnings.filter((w) => !w.includes("แถวที่แม่แบบ Excel รองรับ")) } : full;
    const before = usePettyCashStore.getState().payments;
    applyImport(result, file.name, rows, filterText);
    onLoaded?.(file);
    toast.success(`นำเข้า ${rows.length.toLocaleString()} แถว จากชีต "${result.sheetName}"`, {
      description: [filterText, ...result.warnings].filter(Boolean).join(" • ") || `หัวตารางอยู่แถว ${result.headerRow} — ตรวจผลให้แล้ว`,
    });
    const list5 = (codes: string[]) => codes.slice(0, 5).join(", ") + (codes.length > 5 ? ` และอีก ${(codes.length - 5).toLocaleString()} เลข` : "");
    // ไฟล์งวดเดิมที่ส่งแก้มา: บอกว่าอะไรเปลี่ยน โดยเฉพาะ HAWB ที่หายไป
    const diff = importDiff(before, rows);
    if (diff && diff.gone.length + diff.added.length + diff.changed.length > 0) {
      const text = [
        diff.gone.length && `หายไป ${diff.gone.length}: ${list5(diff.gone)}`,
        diff.added.length && `เพิ่ม ${diff.added.length}: ${list5(diff.added)}`,
        diff.changed.length && `แก้ไข ${diff.changed.length}: ${list5(diff.changed)}`,
      ].filter(Boolean).join(" • ");
      (diff.gone.length ? toast.warning : toast.info)("เทียบกับไฟล์ก่อนหน้า (นับเป็น HAWB)", { description: text, duration: 15000 });
    }
    const results = usePettyCashStore.getState().results.payments;
    const paid = results.filter((r) => r.duplicateCheck.startsWith("✗ HAWB นี้เบิกไปแล้วในงวดที่ปิด")).length;
    if (paid * 2 > results.length)
      toast.warning("ไฟล์นี้เหมือนงวดที่ปิดไปแล้ว", {
        description: `${paid.toLocaleString()} แถวเคยเบิกแล้ว • ถ้าปิดงวดก่อนเวลา ให้ลบงวดนั้นในประวัติรายงวดที่หน้า Dashboard ผลจะตรวจใหม่ให้เอง`,
        duration: 15000,
      });
    // HAWB ต้องไม่ซ้ำ — เตือนทันทีหลังนำเข้า
    const dups = duplicateHawbs(results);
    if (dups.size) {
      const list = [...dups].slice(0, 5).map(([hawb, r]) => `${hawb} (${r.length} แถว)`).join(", ");
      toast.warning(`พบ HAWB ซ้ำ ${dups.size.toLocaleString()} เลข`, {
        description: `${list}${dups.size > 5 ? ` และอีก ${dups.size - 5} เลข` : ""} — HAWB ต้องมีแถวเดียว กดตัวกรอง "HAWB ซ้ำ" ในหน้า Payment List เพื่อดูแถวที่ซ้ำคู่กัน`,
        duration: 10000,
      });
    }
  }

  /** อ่าน → (ถ้ามีหลายงวด) เปิดหน้าต่างเลือกงวด → นำเข้า; อ่านไม่ได้ = แจ้งเตือนเฉยๆ ไม่แตะข้อมูลเดิม */
  async function load(parse: () => { file: LoadedFile; result: ImportResult }, failTitle: string, fallback: string) {
    setBusy(true);
    await new Promise((r) => setTimeout(r, 30)); // ให้ spinner แสดงก่อนอ่านไฟล์ใหญ่
    try {
      const { file, result } = parse();
      const facets = importFacets(result.rows);
      // มีหลายวันที่หรือหลายสถานะ → ให้เลือกงวดก่อน
      if (facets.dates.length > 1 || facets.statuses.length > 1) setPending({ id: Date.now(), file, result, facets });
      else apply(file, result, result.rows);
      return true;
    } catch (error) {
      toast.error(failTitle, { description: error instanceof ImportError ? error.message : fallback });
      return false;
    } finally {
      setBusy(false);
    }
  }

  const read = (name: string, data: Uint8Array, sheetName?: string) =>
    load(() => {
      const result = readConsol(data, { sheetName });
      return { file: { name, data, sheetNames: result.sheetNames }, result };
    }, "นำเข้าไฟล์ไม่สำเร็จ", "ไฟล์อาจเสียหายหรือไม่ใช่ไฟล์ Excel");

  const readText = (text: string, name = pasteSourceName()) =>
    load(() => {
      const result = parsePastedExcelText(text);
      return { file: { name, data: new Uint8Array(), sheetNames: [], text }, result };
    }, "วางข้อมูลไม่สำเร็จ", "อ่านข้อมูลที่วางไม่ได้");

  return {
    busy,
    pending,
    importFile: async (file: File) => read(file.name, new Uint8Array(await file.arrayBuffer())),
    /** วางจาก Excel — คืน true เมื่อพบตาราง Payment List */
    importText: (text: string) => readText(text),
    reimport: (file: LoadedFile, sheetName: string) =>
      file.text !== undefined ? readText(file.text, file.name) : read(file.name, file.data, sheetName),
    confirm: (filter: ImportFilter, filterText?: string) => {
      if (!pending) return;
      apply(pending.file, pending.result, withEarlierClaims(pending.result.rows, filterRows(pending.result.rows, filter)), filterText);
      setPending(null);
    },
    cancel: () => setPending(null),
    newPeriod,
    answerNewPeriod,
    cancelNewPeriod: () => setNewPeriod(null),
  };
}

/** ชื่อแหล่งข้อมูลเมื่อวางจากคลิปบอร์ด: วางจาก Excel (DD/MM/YYYY HH:mm) */
export function pasteSourceName(now = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `วางจาก Excel (${p(now.getDate())}/${p(now.getMonth() + 1)}/${now.getFullYear()} ${p(now.getHours())}:${p(now.getMinutes())})`;
}

/** ปุ่มรอง: อ่านคลิปบอร์ดแล้วนำเข้า */
export function PasteButton({ onClick, busy, className }: { onClick: () => void; busy: boolean; className?: string }) {
  return (
    <Button variant="outline" size="sm" disabled={busy} onClick={onClick} className={className}
      title="เปิดไฟล์จากเมล → Ctrl+A → Ctrl+C แล้วกดปุ่มนี้ หรือกด Ctrl+V ที่หน้านี้">
      <ClipboardPaste />วางจาก Excel (Ctrl+V)
    </Button>
  );
}

export const PASTE_TIP = "เปิดไฟล์จากเมล → Ctrl+A → Ctrl+C → กด Ctrl+V วางที่นี่ได้ทันที";

function useDrop(onFile: (file: File) => void) {
  const [over, setOver] = useState(false);
  return {
    over,
    handlers: {
      onDragOver: (e: DragEvent) => { e.preventDefault(); setOver(true); },
      onDragLeave: () => setOver(false),
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        setOver(false);
        const file = e.dataTransfer.files[0];
        if (file) onFile(file);
      },
    },
  };
}

function HiddenInput({ inputRef, onFile }: { inputRef: React.RefObject<HTMLInputElement | null>; onFile: (file: File) => void }) {
  return <input ref={inputRef} type="file" hidden accept={ACCEPT} onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />;
}

/** กล่องวางไฟล์ขนาดใหญ่ (ตอนยังไม่มีข้อมูล) */
export function FileDrop({ onFile, busy }: { onFile: (file: File) => void; busy: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const { over, handlers } = useDrop(onFile);
  return (
    <button type="button" disabled={busy} onClick={() => input.current?.click()} {...handlers}
      className={cn(
        "flex w-full flex-col items-center justify-center gap-4 rounded-xl border-2 border-dashed border-border bg-card px-6 py-20 text-center transition-colors",
        "hover:border-brand/60 hover:bg-brand/[0.03] focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-wait",
        over && "border-brand bg-brand/[0.06]",
      )}>
      <span className="grid size-14 place-items-center rounded-full bg-brand/10 text-brand">
        {busy ? <Loader2 className="size-6 animate-spin" /> : <FileUp className="size-6" />}
      </span>
      <span>
        <span className="block text-base font-semibold">{busy ? "กำลังอ่านและตรวจไฟล์…" : over ? "ปล่อยไฟล์ได้เลย" : "ลากไฟล์ Consol มาวางที่นี่"}</span>
        <span className="mt-1 block text-sm text-muted-foreground">หรือคลิกเพื่อเลือกไฟล์ • .xlsx, .xls, .csv</span>
      </span>
      <span className="max-w-md text-xs text-faint">ระบบหาแถวหัวตาราง (HAWB / Cost Amount) ให้เอง ตรวจทุกแถวทันที และบันทึกไว้ในเครื่องนี้</span>
      <HiddenInput inputRef={input} onFile={onFile} />
    </button>
  );
}

/** แถบอัปโหลดแบบกะทัดรัด (ตอนมีข้อมูลแล้ว) — ลากไฟล์มาวางบนแถบนี้ได้ด้วย */
export function UploadToolbar({ onFile, busy, children }: { onFile: (file: File) => void; busy: boolean; children?: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const { over, handlers } = useDrop(onFile);
  return (
    <div {...handlers} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border bg-card px-3 py-2", over && "border-brand ring-2 ring-brand/30")}>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <Loader2 className="animate-spin" /> : <Upload />}{busy ? "กำลังอ่าน…" : "อัปโหลดไฟล์ใหม่"}
      </Button>
      {children}
      <span className="ml-auto hidden text-xs text-faint md:inline">{over ? "ปล่อยไฟล์เพื่อแทนที่" : "ลากไฟล์มาวางบนแถบนี้ก็ได้"}</span>
      <HiddenInput inputRef={input} onFile={onFile} />
    </div>
  );
}
