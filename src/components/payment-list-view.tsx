"use client";

import { createColumnHelper } from "@tanstack/react-table";
import { CalendarClock, CopyX, Eye, EyeOff, FileSpreadsheet, Filter, Plus, Search, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";
import { Dash, formatMoney, PageHeader, paymentTags, Pill, Tags, todayIso, TONES } from "@/components/common";
import { DataTable, type Align, type Features } from "@/components/data-table";
import { FileDrop, PASTE_TIP, PasteButton, UploadToolbar } from "@/components/file-drop";
import { useImport } from "@/components/import-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { autoErrorLog } from "@/lib/error-log";
import { nextYearPrefix, settingsWarnings } from "@/lib/extra-checks";
import { duplicateDiffText, duplicateHawbs, duplicateInfo, otherRowsText, type DuplicateInfo } from "@/lib/hawb-duplicates";
import { manualHawbLabel } from "@/lib/hawb-kinds";
import { isFlag, normCode } from "@/lib/normalize";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { sheetRow } from "@/lib/sheet-row";
import type { PaymentResult, PaymentRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { usePettyCashStore } from "@/store/usePettyCashStore";

interface Line {
  index: number;
  /** เลขแถวจริงในไฟล์ Excel */
  rowNo: number;
  /** เมื่อ HAWB นี้ขึ้นในไฟล์มากกว่า 1 แถว: ซ้ำกับแถวไหน ต่างกันตรงไหน */
  dup?: DuplicateInfo;
  /** มุมมอง "HAWB ซ้ำ": สลับสีพื้นทีละกลุ่ม ให้เห็นว่าแถวไหนเป็นคู่กัน */
  band?: boolean;
  row: PaymentRow;
  result: PaymentResult;
  logged: boolean;
}
type Filter = "all" | "check" | "ok" | "dup";

const DUP_TEXT = "text-rose-700 dark:text-rose-400";

const helper = createColumnHelper<Features, Line>();
const ALIGN: Record<string, Align> = { row: "right", cost: "right", vat: "right", wht: "right", net: "right", status: "right" };
const money = (v: number | null) => (v === null ? <Dash /> : formatMoney(v));

export function PaymentListView() {
  const payments = usePettyCashStore((s) => s.payments);
  const { payments: results, vouchers: voucherResults } = usePettyCashStore((s) => s.results);
  const errorLog = usePettyCashStore((s) => s.errorLog);
  const source = usePettyCashStore((s) => s.source);
  const settings = usePettyCashStore((s) => s.settings);
  const updateSettings = usePettyCashStore((s) => s.updateSettings);
  const addErrorLog = usePettyCashStore((s) => s.addErrorLog);
  const router = useRouter();
  const { busy, importFile, reimport, file, pasteFromClipboard } = useImport();
  const pasteTip = <p className="text-sm text-slate-600 dark:text-zinc-300">{PASTE_TIP}</p>;
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  // คอลัมน์ภาษี: ซ่อนเองเมื่อทั้งงวดเป็น 0 / ว่าง ผู้ใช้กดเปิดดูเองได้
  const hasTax = useMemo(() => payments.some((p) => (p.inputVat ?? 0) !== 0 || (p.wht ?? 0) !== 0), [payments]);
  const [taxToggle, setTaxToggle] = useState<boolean | null>(null);
  const showTax = taxToggle ?? hasTax;
  const newYear = useMemo(() => nextYearPrefix(results.map((r) => r.w), settings), [results, settings]);
  const switchedOff = useMemo(() => settingsWarnings(settings, DEFAULT_SETTINGS), [settings]);

  const duplicates = useMemo(() => duplicateHawbs(results), [results]);
  const lines = useMemo<Line[]>(() => {
    const details = new Map<string, string[]>();
    for (const e of errorLog) details.set(normCode(e.hawb), [...(details.get(normCode(e.hawb)) ?? []), e.detail]);
    const isLogged = (r: PaymentResult) => {
      const saved = details.get(r.w);
      return Boolean(saved && r.issueText) && saved!.includes(autoErrorLog(r.w, results, voucherResults, r).detail);
    };
    return payments.map((row, index) => {
      const result = results[index];
      const rows = duplicates.get(result.w);
      return { index, rowNo: sheetRow(payments, index), row, result, dup: rows && duplicateInfo(rows, index, payments), logged: isLogged(result) };
    });
  }, [payments, results, voucherResults, errorLog, duplicates]);

  const counts = useMemo(() => ({
    all: lines.length,
    check: lines.filter((l) => l.result.status === "ตรวจ").length,
    ok: lines.filter((l) => l.result.status === "OK").length,
    dup: lines.filter((l) => l.dup).length,
  }), [lines]);

  const visible = useMemo(() => {
    const q = normCode(query);
    const text = query.trim().toUpperCase();
    const keep = (l: Line) =>
      filter === "all" ? true : filter === "dup" ? Boolean(l.dup) : filter === "check" ? l.result.status === "ตรวจ" : l.result.status === "OK";
    const picked = lines.filter((l) =>
      keep(l) && (!q || l.result.w.includes(q) || l.result.x.includes(q) || l.row.consignee.toUpperCase().includes(text)));
    if (filter !== "dup") return picked;
    // มุมมองแถวซ้ำ: เรียงแถวของเลขเดียวกันให้อยู่ติดกัน (ตามลำดับที่พบในไฟล์) แล้วสลับสีพื้นทีละกลุ่ม
    const first = new Map<string, number>();
    for (const l of picked) if (!first.has(l.result.w)) first.set(l.result.w, first.size);
    return [...picked]
      .sort((a, b) => first.get(a.result.w)! - first.get(b.result.w)! || a.index - b.index)
      .map((l) => ({ ...l, band: first.get(l.result.w)! % 2 === 1 }));
  }, [lines, filter, query]);

  /** กดป้าย "ซ้ำกับแถว…" → แสดงเฉพาะแถวของเลขนั้นคู่กัน */
  const showDuplicate = useCallback((w: string) => { setFilter("dup"); setQuery(w); }, []);

  const columns = useMemo(() => {
    function sendToLog(line: Line) {
      const auto = autoErrorLog(line.result.w, results, voucherResults, line.result);
      addErrorLog({
        foundDate: todayIso(), batchName: source?.fileName ?? "", hawb: line.row.hawbRaw || line.result.w,
        errorType: auto.errorType, detail: auto.detail, notifiedDate: "", resolvedDate: "",
        rejectRounds: null, period: "หลัง",
      });
      toast.success(`ส่ง ${line.row.hawbRaw || "แถว " + line.rowNo} เข้า Error Log เรียบร้อย`, {
        description: auto.errorType,
        action: { label: "เปิด Error Log", onClick: () => router.push("/error-log") },
      });
    }
    const statusCell = (line: Line) => {
      const { result, row } = line;
      if (!result.status) return null;
      const income = (row.costAmount ?? 0) > 0;
      return (
        <div className="flex items-center justify-end gap-2">
          {income && result.status === "OK" ? <Pill tone="neutral" title="รายการรับเงิน / เติมเงินสดย่อย — ไม่ต้องมีใบ Voucher">– รายรับ</Pill>
            : result.status === "OK" ? <Pill tone="ok">✓ OK</Pill> : <Pill tone="warn">⚠ ตรวจ</Pill>}
          {result.status === "ตรวจ" && (line.logged
            ? <span className="w-[86px] text-xs whitespace-nowrap text-muted-foreground">ใน Error Log แล้ว</span>
            : <Button size="xs" variant="outline" className="w-[86px]" onClick={() => sendToLog(line)} aria-label={`ส่ง ${row.hawbRaw || "แถวนี้"} เข้า Error Log`}><Plus />Error Log</Button>)}
          {result.status !== "ตรวจ" && <span className="w-[86px]" aria-hidden />}
        </div>
      );
    };
    return [
      helper.accessor((l) => l.rowNo, { id: "row", header: () => <span title="เลขแถวในไฟล์ Excel ที่นำเข้า">แถว</span>, cell: (c) => <span className="text-muted-foreground tabular-nums">{c.getValue()}</span> }),
      helper.accessor((l) => l.row.date, { id: "date", header: "วันที่", enableSorting: false, cell: (c) => <span className="whitespace-nowrap tabular-nums">{c.getValue() || <Dash />}</span> }),
      helper.accessor((l) => l.row.payTo, { id: "payTo", header: "Pay to", cell: (c) => <span className="block max-w-[140px] truncate" title={c.getValue()}>{c.getValue() || <Dash />}</span> }),
      helper.accessor((l) => l.row.description, { id: "description", header: "Description", cell: (c) => {
        const { descriptionCheck } = c.row.original.result;
        const bad = isFlag(descriptionCheck);
        return <span title={bad ? descriptionCheck : undefined} className={cn("whitespace-nowrap", bad && "font-medium text-amber-700 dark:text-amber-400")}>{c.getValue().trim() || (bad ? "ไม่ระบุ" : <Dash />)}</span>;
      } }),
      helper.accessor((l) => l.row.consignee, { id: "consignee", header: "Consignee", cell: (c) => <span className="block max-w-[160px] truncate" title={c.getValue()}>{c.getValue() || <Dash />}</span> }),
      helper.accessor((l) => l.row.hawbRaw, { id: "hawb", header: "HAWB / MAWB", cell: (c) => {
        const { dup } = c.row.original;
        return (
          <span className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap tabular-nums">
            <span className={cn(dup && DUP_TEXT)}>{c.getValue() || <Dash />}</span>
            {dup && (
              <span title={`เลขนี้มี ${dup.rows.length} แถวในไฟล์`}
                className="rounded bg-rose-100 px-1 text-[10px] leading-4 font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                ×{dup.rows.length}
              </span>
            )}
          </span>
        );
      } }),
      helper.accessor((l) => l.row.jobRaw, { id: "job", header: "Job #", cell: (c) => <span className="whitespace-nowrap text-muted-foreground tabular-nums">{c.getValue() || <Dash />}</span> }),
      helper.accessor((l) => l.row.costAmount, { id: "cost", header: "Cost Amount", sortFn: "basic", sortUndefined: "last", cell: (c) => {
        const v = c.getValue();
        return <span className={cn("font-medium whitespace-nowrap tabular-nums", v !== null && v > 0 && "text-slate-600 dark:text-zinc-300")}>{v !== null && v > 0 ? "+" : ""}{money(v)}</span>;
      } }),
      ...(showTax ? [
        helper.accessor((l) => l.row.inputVat, { id: "vat", header: "Input VAT", sortFn: "basic", sortUndefined: "last", cell: (c) => <span className="whitespace-nowrap text-muted-foreground tabular-nums">{money(c.getValue())}</span> }),
        helper.accessor((l) => l.row.wht, { id: "wht", header: "WHT", sortFn: "basic", sortUndefined: "last", cell: (c) => <span className="whitespace-nowrap text-muted-foreground tabular-nums">{money(c.getValue())}</span> }),
      ] : []),
      helper.accessor((l) => l.row.netPaid, { id: "net", header: "Net Paid", sortFn: "basic", sortUndefined: "last", cell: (c) => <span className="whitespace-nowrap text-muted-foreground tabular-nums">{money(c.getValue())}</span> }),
      helper.display({ id: "issues", header: "สาเหตุ", cell: (c) => {
        const { result, dup, row } = c.row.original;
        const manual = manualHawbLabel(result.w, result.hawbType);
        // ป้าย "ซ้ำกับแถว…" อธิบายแทนป้าย "ลงซ้ำ" ของสูตรแล้ว ไม่ต้องขึ้นสองที่
        const tags = result.status === "ตรวจ" ? paymentTags(result).filter((t) => !(dup && t.label === "ลงซ้ำ")) : [];
        const kind = result.hawbType === "MAWB" ? "MAWB" : "HAWB";
        return (
          <div className="flex min-w-60 flex-col items-start gap-1">
            {dup && (
              <button type="button" onClick={() => showDuplicate(row.hawbRaw || result.w)}
                title={`${kind} ${row.hawbRaw || result.w} มี ${dup.rows.length} แถวในไฟล์ — ${kind} ต้องมีแถวเดียว ตรวจกับทีม Consol\nคลิกเพื่อดูแถวที่ซ้ำคู่กัน`}
                className={cn("inline-flex h-6 cursor-pointer items-center gap-1 rounded-full border px-2 text-xs font-medium whitespace-nowrap transition-colors hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-ring dark:hover:bg-rose-500/25", TONES.bad)}>
                <CopyX className="size-3 shrink-0" />
                <span>{kind} ซ้ำกับ{otherRowsText(dup.others)}</span>
                <span className="font-normal opacity-80">· {duplicateDiffText(dup)}</span>
              </button>
            )}
            {(tags.length > 0 || manual) && (
              <div className="flex flex-wrap items-center gap-1">
                {tags.length > 0 && <Tags tags={tags} compact />}
                {manual && <Pill tone="neutral" title={`${manual} — สูตรไม่มีกฎตรวจรูปแบบ ให้เทียบกับเอกสารเอง (ไม่นับเป็นข้อผิดพลาด)`}>– ตรวจเอง</Pill>}
              </div>
            )}
          </div>
        );
      } }),
      helper.accessor((l) => l.result.status, { id: "status", header: "สถานะ", cell: (c) => statusCell(c.row.original) }),
    ];
  }, [addErrorLog, router, source?.fileName, showTax, showDuplicate, results, voucherResults]);

  if (!payments.length) {
    return (
      <>
        <PageHeader title="Payment List" description="ไฟล์จากทีม Consol • ระบบตรวจทุกแถวตามสูตรในแม่แบบ Excel" />
        <div className="mx-auto max-w-3xl space-y-3">
          <FileDrop onFile={importFile} busy={busy} />
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <PasteButton onClick={pasteFromClipboard} busy={busy} />
            {pasteTip}
          </div>
        </div>
      </>
    );
  }

  const filtered = filter !== "all" || query !== "";
  const SEGMENTS: [Filter, string, number][] = [
    ["all", "ทั้งหมด", counts.all], ["check", "ต้องตรวจ (⚠/✗)", counts.check], ["ok", "ผ่าน (OK)", counts.ok],
    ...(counts.dup || filter === "dup" ? [["dup", `HAWB ซ้ำ ${duplicates.size.toLocaleString()} เลข`, counts.dup] as [Filter, string, number]] : []),
  ];

  return (
    <>
      <PageHeader title="Payment List" description="ไฟล์จากทีม Consol • ระบบตรวจทุกแถวตามสูตรในแม่แบบ Excel" />
      <div className="space-y-3">
        <UploadToolbar onFile={importFile} busy={busy}>
          <PasteButton onClick={pasteFromClipboard} busy={busy} />
          {source && (
            <span className="flex min-w-0 items-center gap-2 text-sm">
              <FileSpreadsheet className="size-4 shrink-0 text-brand" />
              <span className="truncate font-medium" title={source.fileName}>{source.fileName}</span>
              <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">หัวตารางแถว {source.headerRow} • {payments.length.toLocaleString()} แถว</span>
            </span>
          )}
          {source && file && file.name === source.fileName && file.sheetNames.length > 1 && (
            <Select value={source.sheetName} onValueChange={(v) => v && v !== source.sheetName && reimport(file, String(v))}>
              <SelectTrigger size="sm" className="min-w-40" aria-label="เลือกชีต"><SelectValue /></SelectTrigger>
              <SelectContent>{file.sheetNames.map((n) => <SelectItem key={n} value={n}>ชีต: {n}</SelectItem>)}</SelectContent>
            </Select>
          )}
          {source?.filter && <Pill tone="info" className="h-auto py-0.5 whitespace-normal" title="ตัวกรองตอนนำเข้า"><Filter className="size-3" />{source.filter}</Pill>}
          {source && file && file.name === source.fileName && (
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => reimport(file, source.sheetName)}><Filter />เปลี่ยนงวด</Button>
          )}
          {source?.warnings.map((w) => <Pill key={w} tone="warn" className="h-auto py-0.5 whitespace-normal">⚠ {w}</Pill>)}
        </UploadToolbar>
        {pasteTip}

        {newYear && (
          <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-l-4 border-border border-l-blue-500 bg-card px-4 py-2.5 text-sm">
            <CalendarClock className="size-4 shrink-0 text-blue-600 dark:text-blue-400" />
            <span className="min-w-0 flex-1">ไฟล์มี HAWB ขึ้นต้น <b className="tabular-nums">{newYear.prefix}0</b> อยู่ {newYear.rows.toLocaleString()} แถว แต่ระบบยังตรวจเป็นปีเดิม ({settings.hawbPrefix}0) ถ้าขึ้นปีใหม่แล้วให้กดเปลี่ยน เลขของปีเดิมที่ค้างอยู่ยังใช้ได้</span>
            <Button size="sm" onClick={() => {
              const old = { hawbPrefix: settings.hawbPrefix, hawbPrevYear: settings.hawbPrevYear };
              updateSettings({ hawbPrefix: newYear.prefix, hawbPrevYear: true });
              toast.success(`เปลี่ยนรหัสนำหน้าเป็น ${newYear.prefix} แล้ว`, { action: { label: "เลิกทำ", onClick: () => updateSettings(old) } });
            }}>เปลี่ยนเป็น {newYear.prefix}</Button>
          </div>
        )}
        {switchedOff.length > 0 && (
          <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-l-4 border-border border-l-amber-500 bg-card px-4 py-2.5 text-sm">
            <TriangleAlert className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="min-w-0 flex-1">ตอนนี้ตรวจไม่ครบทุกข้อ: {switchedOff.join(" • ")}</span>
            <Link href="/settings" className="text-brand underline-offset-4 hover:underline">เปิด Settings</Link>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหา HAWB, Job # หรือ Consignee" className="h-9 pl-9" aria-label="ค้นหา" />
          </div>
          <div role="radiogroup" aria-label="กรองสถานะ" className="inline-flex rounded-lg border border-border bg-muted p-0.5">
            {SEGMENTS.map(([key, label, n]) => (
              <button key={key} type="button" role="radio" aria-checked={filter === key} onClick={() => setFilter(key)}
                title={key === "dup" ? "แสดงเฉพาะแถวที่ HAWB ซ้ำ เรียงคู่ที่ซ้ำกันไว้ติดกัน" : undefined}
                className={cn("flex h-8 items-center gap-1.5 rounded-md px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                  filter === key ? "bg-card font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  key === "dup" && DUP_TEXT)}>
                {key === "dup" && <CopyX className="size-3.5" />}
                {label}<span className={cn("text-xs tabular-nums", key === "dup" ? "opacity-70" : "text-faint")}>{key === "dup" ? `${n.toLocaleString()} แถว` : n.toLocaleString()}</span>
              </button>
            ))}
          </div>
          {filtered && <Button variant="ghost" size="sm" onClick={() => { setFilter("all"); setQuery(""); }}><X />ล้างตัวกรอง</Button>}
          <Button variant={showTax ? "secondary" : "ghost"} size="sm" aria-pressed={showTax} onClick={() => setTaxToggle(!showTax)}
            title={hasTax ? "แสดง/ซ่อน Input VAT และ WHT" : "ทั้งงวดไม่มีภาษี (เป็น 0) จึงซ่อนไว้"}>
            {showTax ? <Eye /> : <EyeOff />}คอลัมน์ภาษี (VAT)
          </Button>
          <span className="ml-auto text-xs text-muted-foreground tabular-nums">แสดง {visible.length.toLocaleString()} แถว</span>
        </div>

        <DataTable columns={columns} data={visible} align={ALIGN} stickyRight="status"
          rowClassName={(l) => filter === "dup"
            ? (l.band ? "bg-muted/70" : undefined)
            : l.result.status === "ตรวจ" ? "bg-amber-500/[0.04]" : undefined}
          empty={filter === "check" && !query ? "ไม่มีแถวที่ต้องตรวจ 🎉" : filter === "dup" && !query ? "ไม่มี HAWB ซ้ำในไฟล์ ✓" : "ไม่พบแถวที่ตรงกับเงื่อนไข"} />
      </div>
    </>
  );
}
