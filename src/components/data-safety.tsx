"use client";

import { DatabaseIcon as DatabaseBackup, DownloadSimpleIcon as Download, WarningOctagonIcon as OctagonAlert, XIcon as X } from "@phosphor-icons/react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { downloadBackup, useLastBackup } from "@/components/backup-card";
import { Button } from "@/components/ui/button";
import { usePettyCashStore, useSaveStatus } from "@/store/usePettyCashStore";

const DAYS = 7;
/** งานที่กรอกด้วยมือมากพอที่หายแล้วเสียดาย (Payment List นำเข้าไฟล์ใหม่ได้) */
const WORTH = 10;

/** กันข้อมูลหาย: บันทึกลงเครื่องไม่ได้ต้องรู้ทันที และเตือนให้สำรองเมื่อมีงานที่ยังไม่เคยสำรองเกิน 7 วัน */
export function DataSafety() {
  const failed = useSaveStatus((s) => s.failed);
  const work = usePettyCashStore((s) => s.vouchers.length + s.errorLog.length);
  const last = useLastBackup();
  const [now] = useState(() => Date.now());
  const [later, setLater] = useState(false);
  // เตือนสำรองเฉพาะหน้า Dashboard ไม่บังหน้าที่ทำงาน (บันทึกไม่สำเร็จยังเตือนทุกหน้า)
  const onDashboard = usePathname() === "/";

  // ขอให้เบราว์เซอร์ไม่ลบข้อมูลของเว็บนี้เองเมื่อพื้นที่เครื่องใกล้เต็ม
  const hasWork = work > 0;
  useEffect(() => { if (hasWork) void navigator.storage?.persist?.().catch(() => false); }, [hasWork]);

  const age = last ? Math.floor((now - Date.parse(last)) / 86_400_000) : null;
  const due = onDashboard && work >= WORTH && !later && (age === null || age >= DAYS);
  if (!failed && !due) return null;
  return (
    <div className="mb-4 space-y-2">
      {failed && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300">
          <OctagonAlert className="size-4 shrink-0" />
          <span className="min-w-0 flex-1"><b>บันทึกลงเครื่องนี้ไม่สำเร็จ</b> ถ้าปิดหน้านี้ข้อมูลล่าสุดจะหาย ดาวน์โหลดไฟล์สำรองไว้ก่อน แล้วดูว่าพื้นที่เครื่องเต็มหรือเปิดแบบไม่ระบุตัวตนอยู่หรือไม่</span>
          <Button size="sm" variant="outline" onClick={downloadBackup}><Download />ดาวน์โหลดไฟล์สำรอง</Button>
        </div>
      )}
      {due && !failed && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-4 py-2 text-sm">
          <DatabaseBackup className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1">{age === null ? "ยังไม่เคยสำรองข้อมูล" : `สำรองข้อมูลล่าสุดเมื่อ ${age.toLocaleString()} วันก่อน`}</span>
          <Button size="sm" variant="outline" onClick={downloadBackup}><Download />สำรองตอนนี้</Button>
          <Button size="icon-sm" variant="ghost" aria-label="เตือนครั้งหน้า" title="เตือนครั้งหน้า" onClick={() => setLater(true)}><X /></Button>
        </div>
      )}
    </div>
  );
}