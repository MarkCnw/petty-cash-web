"use client";

import { DatabaseBackup, Download, Upload } from "lucide-react";
import { useRef, useState, useSyncExternalStore, type ChangeEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BackupError, backupFileName, makeBackup, parseBackup } from "@/lib/backup";
import { persistedData, usePettyCashStore, type PersistedData } from "@/store/usePettyCashStore";

const LAST_KEY = "pcc:last-backup";
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
function readLast() {
  try { return localStorage.getItem(LAST_KEY); } catch { return null; }
}

/** เวลาที่สำรองล่าสุดจากเบราว์เซอร์นี้ (null = ยังไม่เคย) */
export const useLastBackup = () => useSyncExternalStore(subscribe, readLast, () => null);

const dateTime = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "ไม่ทราบเวลา" : d.toLocaleString("th-TH", { calendar: "gregory", dateStyle: "medium", timeStyle: "short" });
};

/** ดาวน์โหลดข้อมูลทั้งหมดเป็นไฟล์ .json */
export function downloadBackup() {
  const now = new Date();
  const url = URL.createObjectURL(new Blob([makeBackup(persistedData(usePettyCashStore.getState()), now)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = backupFileName(now);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  try { localStorage.setItem(LAST_KEY, now.toISOString()); } catch { /* ไม่จำเวลาก็ได้ */ }
  listeners.forEach((cb) => cb());
  toast.success("ดาวน์โหลดไฟล์สำรองแล้ว", { description: a.download });
}

const counts = (d: PersistedData) => [
  ["Payment List", d.payments.length],
  ["ใบ Voucher", d.vouchers.length],
  ["Error Log", d.errorLog.length],
  ["ประวัติงวด", d.history?.length ?? 0],
] as const;

export function BackupCard() {
  const restoreData = usePettyCashStore((s) => s.restoreData);
  const last = useLastBackup();
  const fileRef = useRef<HTMLInputElement>(null);
  const [incoming, setIncoming] = useState<{ name: string; savedAt: string; data: PersistedData } | null>(null);

  async function choose(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // เลือกไฟล์เดิมซ้ำได้
    if (!file) return;
    try {
      setIncoming({ name: file.name, ...parseBackup(await file.text()) });
    } catch (error) {
      toast.error("กู้คืนไม่ได้", { description: error instanceof BackupError ? error.message : "อ่านไฟล์ไม่สำเร็จ" });
    }
  }

  function restore() {
    if (!incoming) return;
    const before = persistedData(usePettyCashStore.getState());
    try {
      restoreData(incoming.data);
    } catch {
      toast.error("กู้คืนไม่ได้", { description: "ข้อมูลในไฟล์ไม่ครบ ข้อมูลเดิมยังอยู่" });
      return;
    }
    setIncoming(null);
    toast.success("กู้คืนข้อมูลแล้ว", { duration: 10000, action: { label: "เลิกทำ", onClick: () => restoreData(before) } });
  }

  const current = incoming ? counts(persistedData(usePettyCashStore.getState())) : [];

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm"><DatabaseBackup className="size-4 text-brand" />สำรอง / กู้คืนข้อมูล</CardTitle>
        <CardDescription className="text-xs leading-5">
          ข้อมูลอยู่ในเบราว์เซอร์เครื่องนี้เท่านั้น ถ้าล้างข้อมูลเบราว์เซอร์จะหาย — ดาวน์โหลดไฟล์สำรองเก็บไว้ (ใช้ย้ายไปเครื่องอื่นได้)
          <br />ไฟล์สำรองมีข้อมูลบริษัท เก็บไว้ในที่ปลอดภัย
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={downloadBackup}><Download />ดาวน์โหลดไฟล์สำรอง</Button>
        <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}><Upload />กู้คืนจากไฟล์สำรอง</Button>
        <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={choose} aria-label="เลือกไฟล์สำรอง" />
        <span className="text-xs text-muted-foreground tabular-nums">{last ? `สำรองล่าสุด ${dateTime(last)}` : "ยังไม่เคยสำรองจากเบราว์เซอร์นี้"}</span>
      </CardContent>

      <Dialog open={incoming !== null} onOpenChange={(open) => { if (!open) setIncoming(null); }}>
        <DialogContent>
          {incoming && (
            <>
              <DialogHeader>
                <DialogTitle>กู้คืนจากไฟล์สำรอง?</DialogTitle>
                <DialogDescription>{incoming.name} • สำรองเมื่อ {dateTime(incoming.savedAt)}</DialogDescription>
              </DialogHeader>
              <table className="w-full text-sm tabular-nums">
                <thead><tr className="border-b border-border text-xs text-muted-foreground"><th className="py-1.5 text-left font-medium">ข้อมูล</th><th className="text-right font-medium">ตอนนี้</th><th className="text-right font-medium">ในไฟล์</th></tr></thead>
                <tbody>
                  {counts(incoming.data).map(([label, n], i) => (
                    <tr key={label} className="border-b border-border/60 last:border-0">
                      <td className="py-1.5">{label}</td><td className="text-right">{current[i][1].toLocaleString()}</td><td className="text-right font-semibold">{n.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-xs text-rose-600 dark:text-rose-400">ข้อมูลตอนนี้จะถูกแทนที่ด้วยข้อมูลในไฟล์ รวมถึงการตั้งค่า</p>
              <DialogFooter>
                <Button variant="outline" onClick={() => setIncoming(null)}>ยกเลิก</Button>
                <Button onClick={restore}>กู้คืน (แทนที่ข้อมูลตอนนี้)</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
