"use client";

import { CalendarDotsIcon as CalendarDays, FunnelIcon as Filter, WarningIcon as TriangleAlert } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import type { PendingImport } from "@/components/file-drop";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { dayNumber } from "@/lib/dates";
import { filterRows, MAX_ROWS, type Facet, type ImportFilter } from "@/lib/importer";
import { cn } from "@/lib/utils";

const label = (value: string, empty: string) => value || empty;
/** วันที่ล่วงหน้าเกิน 1 เดือน = พิมพ์ปีหรือเดือนผิด ห้ามใช้เป็น "วันล่าสุด" */
const tooFar = (day: number) => day > Date.now() / 86_400_000 + 31;

function Chips({ facets, selected, onToggle, empty }: { facets: Facet[]; selected: Set<string>; onToggle: (value: string) => void; empty: string }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {facets.map((f) => {
        const on = selected.has(f.value);
        return (
          <button key={f.value} type="button" aria-pressed={on} onClick={() => onToggle(f.value)}
            className={cn("flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring",
              on ? "border-brand bg-brand/10 font-medium text-foreground" : "border-border bg-muted text-muted-foreground hover:text-foreground")}>
            <span className="tabular-nums">{label(f.value, empty)}</span>
            <span className={cn("text-xs tabular-nums", on ? "text-brand" : "text-faint")}>{f.count.toLocaleString()}</span>
          </button>
        );
      })}
    </div>
  );
}

function summary(values: string[], all: number, empty: string) {
  if (values.length === all) return null;
  const shown = values.slice(0, 3).map((v) => label(v, empty)).join(", ");
  return values.length > 3 ? `${shown} (+${values.length - 3})` : shown;
}

function Body({ pending, onConfirm, onCancel }: { pending: PendingImport; onConfirm: (filter: ImportFilter, text?: string) => void; onCancel: () => void }) {
  const { facets, result } = pending;
  const { latest, odd } = useMemo(() => {
    const days = facets.dates.map((f) => ({ f, day: dayNumber(f.value) }));
    const real = days.filter((d) => d.day !== null && !tooFar(d.day));
    return {
      latest: (real.length ? real : days.filter((d) => d.day !== null)).at(-1)?.f.value,
      // วันที่ว่าง อ่านไม่ออก หรืออยู่ไกลเกินไป: ไม่อยู่ในงวดไหนเลย จึงตกหล่นง่าย
      odd: days.filter((d) => d.day === null || tooFar(d.day)).map((d) => d.f),
    };
  }, [facets]);
  const expenses = facets.statuses.filter((f) => /expense/i.test(f.value)).map((f) => f.value);
  const [dates, setDates] = useState<Set<string>>(() => new Set(latest !== undefined ? [latest] : facets.dates.map((f) => f.value)));
  const [statuses, setStatuses] = useState<Set<string>>(() => new Set(expenses.length ? expenses : facets.statuses.map((f) => f.value)));
  const hasBalance = Boolean(result.columns.balanceAmount);
  const [dropBalance, setDropBalance] = useState(true);
  const toggle = (set: Set<string>, value: string) => { const next = new Set(set); if (next.has(value)) next.delete(value); else next.add(value); return next; };

  const filter: ImportFilter = useMemo(() => ({
    dates: dates.size === facets.dates.length ? null : [...dates],
    statuses: statuses.size === facets.statuses.length ? null : [...statuses],
  }), [dates, statuses, facets]);
  const partial = filter.dates !== null || filter.statuses !== null;
  const count = useMemo(() => filterRows(result.rows, filter).length, [result.rows, filter]);
  const total = result.rows.length;
  const oddLeft = odd.filter((f) => !dates.has(f.value));
  const oddRows = oddLeft.reduce((n, f) => n + f.count, 0);

  function confirm() {
    const parts = [
      filter.dates && `Date: ${summary(facets.dates.filter((f) => dates.has(f.value)).map((f) => f.value), facets.dates.length, "(ไม่มีวันที่)")}`,
      filter.statuses && `Status: ${summary(facets.statuses.filter((f) => statuses.has(f.value)).map((f) => f.value), facets.statuses.length, "(ว่าง)")}`,
    ].filter(Boolean);
    const text = partial ? `${parts.join(" • ")} (${count.toLocaleString()} จาก ${total.toLocaleString()} แถว${oddRows ? ` • ไม่รวม ${oddRows.toLocaleString()} แถวที่วันที่ผิดหรือว่าง` : ""})` : undefined;
    onConfirm({ ...filter, dropBalance: partial && hasBalance && dropBalance }, text);
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2"><Filter className="size-4 text-brand" />เลือกงวดที่จะตรวจ</DialogTitle>
        <DialogDescription>
          {pending.file.name} • ชีต {result.sheetName} • หัวตารางแถว {result.headerRow} • ทั้งไฟล์ <span className="tabular-nums">{total.toLocaleString()}</span> แถว
        </DialogDescription>
      </DialogHeader>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-medium"><CalendarDays className="size-4 text-muted-foreground" />Date</h3>
          <span className="text-xs text-faint tabular-nums">เลือก {dates.size} จาก {facets.dates.length} วัน • ล่าสุดอยู่บนสุด</span>
          <div className="ml-auto flex gap-1">
            {latest !== undefined && <Button size="xs" variant="ghost" onClick={() => setDates(new Set([latest]))}>วันล่าสุด</Button>}
            <Button size="xs" variant="ghost" onClick={() => setDates(new Set(facets.dates.map((f) => f.value)))}>ทั้งหมด</Button>
            <Button size="xs" variant="ghost" onClick={() => setDates(new Set())}>ล้าง</Button>
          </div>
        </div>
        <div className="max-h-52 overflow-auto rounded-lg border border-border p-2">
          {/* วันล่าสุดอยู่บนสุด (งวดที่จะตรวจมักเป็นวันล่าสุด) */}
          <Chips facets={[...facets.dates].reverse()} selected={dates} onToggle={(v) => setDates((s) => toggle(s, v))} empty="(ไม่มีวันที่)" />
        </div>
      </section>

      {facets.statuses.length > 1 || facets.statuses[0]?.value ? (
        <section className="space-y-2">
          <h3 className="text-sm font-medium">Status</h3>
          <Chips facets={facets.statuses} selected={statuses} onToggle={(v) => setStatuses((s) => toggle(s, v))} empty="(ว่าง)" />
        </section>
      ) : null}

      {partial && hasBalance && (
        <label className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-sm">
          <input type="checkbox" checked={dropBalance} onChange={(e) => setDropBalance(e.target.checked)} className="mt-0.5 size-4 accent-[var(--brand)]" />
          <span>ไม่ตรวจยอดคงเหลือต่อเนื่อง (Balance Amount)
            <span className="block text-xs text-muted-foreground">แนะนำเมื่อดึงมาบางแถว เพราะยอดคงเหลือจะข้ามแถวที่ไม่ได้เลือกและถูกเตือนว่าไม่ต่อเนื่องทุกแถว</span>
          </span>
        </label>
      )}

      {oddRows > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
          <TriangleAlert className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">มี {oddRows.toLocaleString()} แถวที่วันที่ว่างหรือผิด ({oddLeft.slice(0, 3).map((f) => label(f.value, "ว่าง")).join(", ")}{oddLeft.length > 3 ? "…" : ""}) ยังไม่ได้เลือก อาจเป็นของงวดนี้</span>
          <Button size="xs" variant="outline" onClick={() => setDates((s) => new Set([...s, ...oddLeft.map((f) => f.value)]))}>เลือกด้วย</Button>
        </div>
      )}

      {count > MAX_ROWS && (
        <p className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400"><TriangleAlert className="size-4" />เลือก {count.toLocaleString()} แถว เกิน {MAX_ROWS.toLocaleString()} แถวที่แม่แบบ Excel รองรับ</p>
      )}

      <DialogFooter className="items-center">
        <span className="mr-auto text-sm text-muted-foreground">จะนำเข้า <span className="font-semibold text-foreground tabular-nums">{count.toLocaleString()}</span> จาก <span className="tabular-nums">{total.toLocaleString()}</span> แถว</span>
        <Button variant="outline" onClick={onCancel}>ยกเลิก</Button>
        <Button onClick={confirm} disabled={!count}>นำเข้า {count.toLocaleString()} แถว</Button>
      </DialogFooter>
    </>
  );
}

/** ขั้นกรองงวดก่อนนำเข้า (Date / Status) สำหรับไฟล์สะสมหลายพันแถว */
export function ImportFilterDialog({ pending, onConfirm, onCancel }: {
  pending: PendingImport | null;
  onConfirm: (filter: ImportFilter, text?: string) => void;
  onCancel: () => void;
}) {
  return (
    <Dialog open={pending !== null} onOpenChange={(open) => { if (!open) onCancel(); }}>
      <DialogContent className="sm:max-w-2xl">
        {pending && <Body key={pending.id} pending={pending} onConfirm={onConfirm} onCancel={onCancel} />}
      </DialogContent>
    </Dialog>
  );
}
