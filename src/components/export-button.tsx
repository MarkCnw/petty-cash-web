"use client";

import { Download, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { downloadExport, ExportError } from "@/lib/exporter";
import { usePettyCashStore } from "@/store/usePettyCashStore";

export function ExportButton({ className, variant = "default" }: { className?: string; variant?: "default" | "outline" }) {
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    await new Promise((r) => setTimeout(r, 30)); // ให้ spinner แสดงก่อนเริ่มงานหนัก
    try {
      const { payments, vouchers, errorLog, settings } = usePettyCashStore.getState();
      const { fileName, size } = await downloadExport({ payments, vouchers, errorLog, settings });
      toast.success("ดาวน์โหลดไฟล์ Excel แล้ว", {
        description: `${fileName} (${(size / 1024 / 1024).toFixed(1)} MB) • เปิดใน Excel แล้วสูตรจะคำนวณใหม่อัตโนมัติ`,
      });
    } catch (error) {
      toast.error("Export ไม่สำเร็จ", { description: error instanceof ExportError ? error.message : "ลองใหม่อีกครั้ง" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button onClick={run} disabled={busy} variant={variant} className={className} aria-busy={busy}>
      {busy ? <Loader2 className="animate-spin" /> : <Download />}
      {busy ? "กำลังสร้างไฟล์…" : "Export Excel"}
    </Button>
  );
}
