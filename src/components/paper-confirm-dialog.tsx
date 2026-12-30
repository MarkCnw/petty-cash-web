"use client";

import { Checkmark as Check, ListChecked as CheckCheck, Edit as Pencil, WarningAlt as TriangleAlert } from "@carbon/icons-react";
import { TEXT_TONES, toneOf } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { pointText } from "@/lib/point-text";
import { cn } from "@/lib/utils";

export interface PaperAsk {
  title: string;
  /** HAWB ที่มีจุดเตือน พร้อมข้อมูลในไฟล์ไว้เทียบกับใบ */
  items: { hawb: string; detail: string; points: string[]; /** ใบตรงก็ยังไม่ผ่าน ต้องแก้ที่ไฟล์ */ fixFile?: boolean }[];
  confirmLabel: string;
  onConfirm: () => void;
  /** ตรงทั้งแผ่น: บันทึกเฉพาะ HAWB ที่ไม่มีจุดเตือน */
  clean?: { count: number; onConfirm: () => void };
  /** ไม่ตรงกับใบ: ไปแก้ในฟอร์ม */
  onEdit?: () => void;
}

/** ก่อนบันทึกว่า "ตรง" ในแถวที่ไฟล์มีจุดเตือน: ให้ดูจุดนั้นกับใบกระดาษก่อน กันกดผ่านโดยไม่ทันเห็น */
export function PaperConfirmDialog({ ask, onClose }: { ask: PaperAsk | null; onClose: () => void }) {
  const run = (action: () => void) => () => { onClose(); action(); };
  return (
    <Dialog open={ask !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-xl">
        {ask && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 pr-8 leading-snug"><TriangleAlert className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />{ask.title}</DialogTitle>
              <DialogDescription>ดูจุดเหล่านี้กับใบกระดาษก่อน ถ้าใบเขียนตามนี้จริงจึงกดบันทึก</DialogDescription>
            </DialogHeader>
            <ul className="max-h-[50vh] space-y-2 overflow-auto">
              {ask.items.map((item) => (
                <li key={item.hawb} className="rounded-lg border border-border p-3">
                  <p className="font-semibold tabular-nums">{item.hawb}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">{item.detail}</p>
                  <ul className="mt-1.5 space-y-1">
                    {item.points.map((text) => (
                      <li key={text} className="flex gap-1.5 text-sm"><span className={cn("font-semibold", TEXT_TONES[toneOf(text)])}>{text.slice(0, 1)}</span><span className="min-w-0">{pointText(text)}</span></li>
                    ))}
                  </ul>
                  {item.fixFile && <p className="mt-1.5 text-xs text-muted-foreground">บันทึกแล้วแถวนี้ยังขึ้น “ตรวจ” จนกว่าทีม Consol จะแก้ไฟล์</p>}
                </li>
              ))}
            </ul>
            <DialogFooter className="sm:flex-wrap">
              <Button variant="ghost" className="sm:mr-auto" onClick={onClose}>กลับไปดูใบ</Button>
              {ask.onEdit && <Button variant="outline" onClick={run(ask.onEdit)}><Pencil />ไม่ตรง แก้ในฟอร์ม</Button>}
              {ask.clean && ask.clean.count > 0 && <Button variant="outline" onClick={run(ask.clean.onConfirm)}><Check />บันทึกเฉพาะที่ไม่มีจุดเตือน ({ask.clean.count.toLocaleString()} HAWB)</Button>}
              <Button onClick={run(ask.onConfirm)}><CheckCheck />{ask.confirmLabel}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}