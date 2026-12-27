"use client";

import { CalendarDotsIcon as CalendarDays, XIcon as X } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

/** YYYY-MM-DD → DD/MM/YYYY (รูปแบบเดียวกับหน้า Payment List) */
export const displayDate = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split("-").reverse().join("/") : iso);

/**
 * ช่องวันที่ที่แสดงเป็น DD/MM/YYYY เสมอ (ไม่ขึ้นกับภาษาของเบราว์เซอร์)
 * ใช้ <input type="date"> จริงซ้อนอยู่ด้านบนแบบโปร่งใส คลิกแล้วเปิดปฏิทิน
 */
export function DateField({ id, value, onChange, label, clearable, compact }: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  label: string;
  clearable?: boolean;
  compact?: boolean;
}) {
  return (
    <div className={cn("relative flex items-center rounded-md border border-input bg-field focus-within:ring-2 focus-within:ring-blue-500/60",
      compact ? "h-7 w-[7.75rem] px-2 text-xs" : "h-9 px-2.5 text-sm")}>
      <CalendarDays className={cn("shrink-0 text-faint", compact ? "mr-1.5 size-3.5" : "mr-2 size-4")} />
      <span className={cn("tabular-nums", !value && "text-faint")}>{value ? displayDate(value) : "วว/ดด/ปปปป"}</span>
      <input id={id} type="date" value={value} aria-label={label} title={value ? `${label}: ${displayDate(value)}` : label}
        onChange={(e) => onChange(e.target.value)}
        onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* บางเบราว์เซอร์ไม่รองรับ */ } }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
      {clearable && value && (
        <button type="button" onClick={() => onChange("")} aria-label={`ล้าง${label}`}
          className="relative z-10 ml-auto rounded-sm p-0.5 text-faint hover:text-foreground">
          <X className="size-3" />
        </button>
      )}
    </div>
  );
}
