"use client";

import { createColumnHelper } from "@tanstack/react-table";
import { Eye, EyeOff, FileSpreadsheet, Filter, Plus, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Dash, formatMoney, PageHeader, paymentTags, Pill, Tags, todayIso } from "@/components/common";
import { DataTable, type Align, type Features } from "@/components/data-table";
import { FileDrop, PASTE_TIP, PasteButton, UploadToolbar } from "@/components/file-drop";
import { useImport } from "@/components/import-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { errorTypeFor } from "@/lib/error-log";
import { duplicateHawbs, duplicateTitle } from "@/lib/hawb-duplicates";
import { manualHawbLabel } from "@/lib/hawb-kinds";
import { normCode } from "@/lib/normalize";
import type { PaymentResult, PaymentRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { usePettyCashStore } from "@/store/usePettyCashStore";

interface Line {
  index: number;
  /** แถวทั้งหมดของ HAWB นี้ เมื่อ HAWB ซ้ำในไฟล์ */
  dupRows?: number[];
  row: PaymentRow;
  result: PaymentResult;
  logged: boolean;
}
type Filter = "all" | "check" | "ok";

const helper = createColumnHelper<Features, Line>();
const ALIGN: Record<string, Align> = { row: "right", cost: "right", vat: "right", wht: "right", net: "right", status: "right" };
const money = (v: number | null) => (v === null ? <Dash /> : formatMoney(v));

export function PaymentListView() {
  const payments = usePettyCashStore((s) => s.payments);
  const results = usePettyCashStore((s) => s.results.payments);
  const errorLog = usePettyCashStore((s) => s.errorLog);
  const source = usePettyCashStore((s) => s.source);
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

  const duplicates = useMemo(() => duplicateHawbs(results), [results]);
  const lines = useMemo<Line[]>(() => {
    const logged = new Set(errorLog.map((e) => `${normCode(e.hawb)}|${e.detail}`));
    return payments.map((row, index) => {
      const result = results[index];
      return { index, row, result, dupRows: duplicates.get(result.w), logged: logged.has(`${result.w}|${result.issueText}`) };
    });
  }, [payments, results, errorLog, duplicates]);

  const counts = useMemo(() => ({
    all: lines.length,
    check: lines.filter((l) => l.result.status === "ตรวจ").length,
    ok: lines.filter((l) => l.result.status === "OK").length,
  }), [lines]);

  const visible = useMemo(() => {
    const q = normCode(query);
    const text = query.trim().toUpperCase();
    return lines.filter((l) =>
      (filter === "all" || (filter === "check" ? l.result.status === "ตรวจ" : l.result.status === "OK")) &&
      (!q || l.result.w.includes(q) || l.result.x.includes(q) || l.row.consignee.toUpperCase().includes(text)));
  }, [lines, filter, query]);

  const columns = useMemo(() => {
    function sendToLog(line: Line) {
      addErrorLog({
        foundDate: todayIso(), batchName: source?.fileName ?? "", hawb: line.row.hawbRaw || line.result.w,
        errorType: errorTypeFor(line.result), detail: line.result.issueText, notifiedDate: "", resolvedDate: "",
        rejectRounds: null, period: "หลัง",
      });
      toast.success(`ส่ง ${line.row.hawbRaw || "แถว " + (line.index + 5)} เข้า Error Log เรียบร้อย`, {
        description: errorTypeFor(line.result),
        action: { label: "เปิด Error Log", onClick: () => router.push("/error-log") },
      });
    }
    const statusCell = (line: Line) => {
      const { result, row } = line;
      if (!result.status) return null;
      const income = (row.costAmount ?? 0) > 0;
      return (
        <div className="flex items-center justify-end gap-2">
          {income ? <Pill tone="neutral" title="รายการรับเงิน / เติมเงินสดย่อย — ไม่ต้องมีใบ Voucher">– รายรับ</Pill>
            : result.status === "OK" ? <Pill tone="ok">✓ OK</Pill> : <Pill tone="warn">⚠ ตรวจ</Pill>}
          {result.status === "ตรวจ" && (line.logged
            ? <span className="w-[86px] text-xs whitespace-nowrap text-muted-foreground">ใน Error Log แล้ว</span>
            : <Button size="xs" variant="outline" className="w-[86px]" onClick={() => sendToLog(line)} aria-label={`ส่ง ${row.hawbRaw || "แถวนี้"} เข้า Error Log`}><Plus />Error Log</Button>)}
          {result.status !== "ตรวจ" && <span className="w-[86px]" aria-hidden />}
        </div>
      );
    };
    return [
      helper.accessor((l) => l.index + 5, { id: "row", header: "แถว", cell: (c) => <span className="text-muted-foreground tabular-nums">{c.getValue()}</span> }),
      helper.accessor((l) => l.row.date, { id: "date", header: "วันที่", enableSorting: false, cell: (c) => <span className="whitespace-nowrap tabular-nums">{c.getValue() || <Dash />}</span> }),
      helper.accessor((l) => l.row.consignee, { id: "consignee", header: "Consignee", cell: (c) => <span className="block max-w-[160px] truncate" title={c.getValue()}>{c.getValue() || <Dash />}</span> }),
      helper.accessor((l) => l.row.hawbRaw, { id: "hawb", header: "HAWB / MAWB", cell: (c) => <span className="font-medium whitespace-nowrap tabular-nums">{c.getValue() || <Dash />}</span> }),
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
        const { result, dupRows, row } = c.row.original;
        const manual = manualHawbLabel(result.w, result.hawbType);
        return (
          <div className="flex min-w-36 flex-wrap items-center gap-1">
            {dupRows && <Pill tone="bad" title={duplicateTitle(row.hawbRaw || result.w, dupRows)}>⚠ HAWB ซ้ำ {dupRows.length} แถว</Pill>}
            {result.status === "ตรวจ" && <Tags tags={paymentTags(result)} compact />}
            {manual && <Pill tone="neutral" title={`${manual} — สูตรไม่มีกฎตรวจรูปแบบ ให้เทียบกับเอกสารเอง (ไม่นับเป็นข้อผิดพลาด)`}>– ตรวจเอง</Pill>}
          </div>
        );
      } }),
      helper.accessor((l) => l.result.status, { id: "status", header: "สถานะ", cell: (c) => statusCell(c.row.original) }),
    ];
  }, [addErrorLog, router, source?.fileName, showTax]);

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
  const SEGMENTS: [Filter, string, number][] = [["all", "ทั้งหมด", counts.all], ["check", "ต้องตรวจ (⚠/✗)", counts.check], ["ok", "ผ่าน (OK)", counts.ok]];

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
          {duplicates.size > 0 && <Pill tone="bad" className="h-auto py-0.5 whitespace-normal" title={[...duplicates.keys()].join(", ")}>⚠ HAWB ซ้ำ {duplicates.size.toLocaleString()} เลข</Pill>}
          {source?.warnings.map((w) => <Pill key={w} tone="warn" className="h-auto py-0.5 whitespace-normal">⚠ {w}</Pill>)}
        </UploadToolbar>
        {pasteTip}

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหา HAWB, Job # หรือ Consignee" className="h-9 pl-9" aria-label="ค้นหา" />
          </div>
          <div role="radiogroup" aria-label="กรองสถานะ" className="inline-flex rounded-lg border border-border bg-muted p-0.5">
            {SEGMENTS.map(([key, label, n]) => (
              <button key={key} type="button" role="radio" aria-checked={filter === key} onClick={() => setFilter(key)}
                className={cn("flex h-8 items-center gap-1.5 rounded-md px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                  filter === key ? "bg-card font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                {label}<span className="text-xs text-faint tabular-nums">{n.toLocaleString()}</span>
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
          rowClassName={(l) => (l.result.status === "ตรวจ" ? "bg-amber-500/[0.04]" : undefined)}
          empty={filter === "check" && !query ? "ไม่มีแถวที่ต้องตรวจ 🎉" : "ไม่พบแถวที่ตรงกับเงื่อนไข"} />
      </div>
    </>
  );
}
