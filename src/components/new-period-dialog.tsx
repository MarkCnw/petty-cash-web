"use client";

import { CalendarPlusIcon as CalendarPlus } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** ไฟล์ที่กำลังจะนำเข้าดูเป็นงวดใหม่ ขณะที่ยังมีใบ Voucher ของงวดเดิมค้างอยู่ */
export function NewPeriodDialog({ ask, onStartNew, onKeep, onCancel }: {
  ask: { stale: number; total: number } | null;
  onStartNew: () => void;
  onKeep: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog open={ask !== null} onOpenChange={(open) => { if (!open) onCancel(); }}>
      <DialogContent>
        {ask && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><CalendarPlus className="size-4 text-brand" />ไฟล์นี้ดูเป็นงวดใหม่</DialogTitle>
              <DialogDescription>
                ใบ Voucher ที่บันทึกไว้ <span className="tabular-nums">{ask.stale.toLocaleString()}</span> จาก <span className="tabular-nums">{ask.total.toLocaleString()}</span> ใบ ไม่มี HAWB อยู่ในไฟล์ที่กำลังนำเข้า
              </DialogDescription>
            </DialogHeader>
            <ul className="space-y-1.5 rounded-lg border border-border bg-muted/50 p-3 text-xs leading-5 text-muted-foreground">
              <li><span className="font-medium text-foreground">เริ่มงวดใหม่:</span> เก็บสรุปงวดเดิมลงประวัติ ล้างใบ Voucher เดิม แล้วนำเข้าไฟล์นี้ (Error Log ยังอยู่)</li>
              <li><span className="font-medium text-foreground">เก็บใบเดิมไว้:</span> ใช้เมื่อเป็นงวดเดียวกัน</li>
            </ul>
            <DialogFooter>
              <Button variant="ghost" onClick={onCancel}>ยกเลิกการนำเข้า</Button>
              <Button variant="outline" onClick={onKeep}>เก็บใบเดิมไว้</Button>
              <Button onClick={onStartNew}>เริ่มงวดใหม่</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
