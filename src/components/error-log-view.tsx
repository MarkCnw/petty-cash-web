"use client";

import { createColumnHelper } from "@tanstack/react-table";
import { Copy, Mail, NotebookPen, Plus, Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { EmptyState, PageHeader, Pill, todayIso, type Tone } from "@/components/common";
import { DataTable, type Align, type Features } from "@/components/data-table";
import { DateField, displayDate } from "@/components/date-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { autoIssue, consolEmail, errorTypeFor, waitDays } from "@/lib/error-log";
import type { ErrorLogRow } from "@/lib/types";
import { usePettyCashStore } from "@/store/usePettyCashStore";

interface Entry { index: number; row: ErrorLogRow; wait: number | null; issue: string }

const helper = createColumnHelper<Features, Entry>();
const ALIGN: Record<string, Align> = { wait: "right", rounds: "center", period: "center", issue: "center", type: "left", del: "right" };
const blankForm = (batch: string): ErrorLogRow => ({
  foundDate: todayIso(), batchName: batch, hawb: "", errorType: "", detail: "", notifiedDate: todayIso(),
  resolvedDate: "", rejectRounds: null, period: "หลัง",
});
const average = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);
const days = (n: number | null) => (n === null ? "–" : `${n.toFixed(1)} วัน`);

/** สถานะอัตโนมัติจาก Payment List */
function autoStatus(issue: string): { tone: Tone; label: string } {
  if (issue.startsWith("ไม่พบปัญหา")) return { tone: "ok", label: "✓ แก้แล้ว" };
  if (issue.startsWith("ไม่พบ HAWB")) return { tone: "neutral", label: "ไม่อยู่ในไฟล์" };
  return { tone: issue.includes("✗") ? "bad" : "warn", label: "ยังมีปัญหา" };
}

export function ErrorLogView() {
  const payments = usePettyCashStore((s) => s.payments);
  const vouchers = usePettyCashStore((s) => s.vouchers);
  const results = usePettyCashStore((s) => s.results);
  const errorLog = usePettyCashStore((s) => s.errorLog);
  const errorTypes = usePettyCashStore((s) => s.settings.errorTypes);
  const source = usePettyCashStore((s) => s.source);
  const addErrorLog = usePettyCashStore((s) => s.addErrorLog);
  const updateErrorLog = usePettyCashStore((s) => s.updateErrorLog);
  const removeErrorLog = usePettyCashStore((s) => s.removeErrorLog);
  const insertErrorLog = usePettyCashStore((s) => s.insertErrorLog);
  const [form, setForm] = useState<ErrorLogRow>(() => blankForm(source?.fileName ?? ""));
  const set = (patch: Partial<ErrorLogRow>) => setForm((f) => ({ ...f, ...patch }));

  const problemHawbs = useMemo(() => {
    const map = new Map<string, string>();
    results.payments.forEach((r, i) => { if (r.status === "ตรวจ" && r.w && !map.has(r.w)) map.set(r.w, payments[i].consignee); });
    results.vouchers.forEach((v, i) => {
      if (v.expandedHawb && v.summary && !v.summary.startsWith("✓") && !map.has(v.expandedHawb)) map.set(v.expandedHawb, vouchers[i].consigneeInput);
    });
    return [...map].map(([hawb, consignee]) => ({ hawb, consignee }));
  }, [results, payments, vouchers]);

  function chooseHawb(hawb: string) {
    const row = results.payments.find((r) => r.w === hawb);
    const voucherIssue = results.vouchers.find((v) => v.expandedHawb === hawb && !v.summary.startsWith("✓"));
    set({
      hawb,
      errorType: form.errorType || (row ? errorTypeFor(row) : voucherIssue ? "มีใบ Voucher แต่ไม่ลงใน Excel" : ""),
      detail: form.detail || row?.issueText || voucherIssue?.summary || "",
    });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!form.hawb || !form.errorType) { toast.error("เลือก HAWB และประเภทข้อผิดพลาดก่อน"); return; }
    addErrorLog(form);
    toast.success(`บันทึก ${form.hawb} ลง Error Log แล้ว`);
    setForm(blankForm(form.batchName));
  }

  const email = useMemo(() => consolEmail(payments, results.payments, vouchers, results.vouchers), [payments, vouchers, results]);
  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(email);
      toast.success("คัดลอกข้อความแล้ว", { description: "วางในอีเมลถึงทีม Consol ได้เลย" });
    } catch {
      toast.error("คัดลอกอัตโนมัติไม่ได้", { description: "เลือกข้อความในกล่องแล้วกด Ctrl/Cmd + C" });
    }
  }

  const entries = useMemo<Entry[]>(() => errorLog.map((row, index) => ({
    index, row, wait: waitDays(row.notifiedDate, row.resolvedDate), issue: autoIssue(row.hawb, results.payments),
  })).reverse(), [errorLog, results.payments]);
  const stats = useMemo(() => {
    const waits = (period?: string) => entries.filter((e) => e.wait !== null && (!period || e.row.period === period)).map((e) => e.wait!);
    return { open: entries.filter((e) => !e.row.resolvedDate).length, all: average(waits()), before: average(waits("ก่อน")), after: average(waits("หลัง")) };
  }, [entries]);

  const columns = useMemo(() => [
    helper.accessor((e) => e.row.foundDate, { id: "found", header: "วันที่พบ", cell: (c) => <span className="whitespace-nowrap tabular-nums">{displayDate(c.getValue())}</span> }),
    helper.accessor((e) => e.row.hawb, { id: "hawb", header: "HAWB", cell: (c) => (
      <div className="py-0.5"><div className="font-medium whitespace-nowrap tabular-nums">{c.getValue()}</div><div className="max-w-44 truncate text-xs text-muted-foreground" title={c.row.original.row.batchName}>{c.row.original.row.batchName}</div></div>) }),
    helper.accessor((e) => e.row.errorType, { id: "type", header: "ประเภท", cell: (c) => <Pill tone="info">{c.getValue()}</Pill> }),
    helper.accessor((e) => e.row.detail, { id: "detail", header: "รายละเอียด", enableSorting: false, cell: (c) => <p className="line-clamp-2 max-w-72 text-xs text-muted-foreground" title={c.getValue()}>{c.getValue()}</p> }),
    helper.display({ id: "dates", header: "แจ้ง Consol → แก้เสร็จ", cell: (c) => {
      const { index, row } = c.row.original;
      return <div className="flex items-center gap-1">
        <DateField compact label="วันที่แจ้ง Consol" value={row.notifiedDate} onChange={(v) => updateErrorLog(index, { notifiedDate: v })} />
        <span className="text-faint">→</span>
        <DateField compact clearable label="วันที่แก้เสร็จ" value={row.resolvedDate} onChange={(v) => updateErrorLog(index, { resolvedDate: v })} />
      </div>;
    } }),
    helper.accessor((e) => e.wait, { id: "wait", header: "วันที่รอ", sortFn: "basic", sortUndefined: "last",
      cell: (c) => c.getValue() === null ? <Pill tone="warn">รอแก้</Pill> : <span className="tabular-nums">{c.getValue()} วัน</span> }),
    helper.display({ id: "rounds", header: "ตีกลับ", cell: (c) => {
      const { index, row } = c.row.original;
      return <Input type="number" min={0} placeholder="1" aria-label="จำนวนรอบตีกลับ" value={row.rejectRounds ?? ""} className="mx-auto h-7 w-14 px-2 text-center text-xs tabular-nums"
        onChange={(e) => updateErrorLog(index, { rejectRounds: e.target.value === "" ? null : Number(e.target.value) })} />;
    } }),
    helper.accessor((e) => e.row.period, { id: "period", header: "ช่วง", cell: (c) => c.getValue() ? <Pill tone="neutral">{c.getValue()}</Pill> : null }),
    helper.accessor((e) => e.issue, { id: "issue", header: "สถานะอัตโนมัติ", enableSorting: false, cell: (c) => {
      const s = autoStatus(c.getValue());
      return <Pill tone={s.tone} title={c.getValue()}>{s.label}</Pill>;
    } }),
    helper.display({ id: "del", header: "", cell: (c) => {
      const { index, row } = c.row.original;
      return <Button size="icon-sm" variant="ghost" aria-label={`ลบบันทึก HAWB ${row.hawb}`} onClick={() => {
        removeErrorLog(index);
        toast(`ลบบันทึก ${row.hawb} แล้ว`, { action: { label: "เลิกทำ", onClick: () => insertErrorLog(index, row) } });
      }}><Trash2 /></Button>;
    } }),
  ], [updateErrorLog, removeErrorLog, insertErrorLog]);

  const emailLines = email.split("\n");
  const emailCount = emailLines.filter((l) => /^\d+\. /.test(l)).length;
  const canCopy = Boolean(email) && errorLog.length > 0;

  return (
    <>
      <PageHeader title="Error Log" description="บันทึกทุกครั้งที่แจ้งทีม Consol แก้ไข • ใช้สรุปสถิติก่อน/หลังใช้เครื่องมือ"
        actions={
          <Dialog>
            <DialogTrigger render={<Button disabled={!canCopy} className="disabled:cursor-not-allowed disabled:opacity-50"
              title={!errorLog.length ? "บันทึกปัญหาใน Error Log ก่อน แล้วจึงคัดลอกสรุปส่งอีเมล" : !email ? "ไม่มีรายการผิดให้แจ้ง" : undefined} />}>
              <Mail />คัดลอกสรุปส่งอีเมล Consol (<span className="tabular-nums">{canCopy ? emailCount : 0}</span>)
            </DialogTrigger>
            <DialogContent className="sm:max-w-2xl">
              <DialogHeader>
                <DialogTitle>สรุปรายการผิดสำหรับทีม Consol</DialogTitle>
                <DialogDescription>สร้างจากผลตรวจปัจจุบัน • ตรวจทานก่อนส่งทุกครั้ง</DialogDescription>
              </DialogHeader>
              <div className="max-h-[55vh] overflow-auto rounded-lg border border-border bg-muted/50 p-4 text-sm leading-7" aria-label="ตัวอย่างข้อความอีเมล">
                {emailLines.map((line, i) =>
                  !line ? <div key={i} className="h-3" />
                    : /^\d+\. /.test(line) ? <p key={i} className="pl-6 -indent-6 tabular-nums"><span className="text-faint">{line.match(/^\d+\./)![0]}</span>{line.replace(/^\d+\./, "")}</p>
                      : <p key={i} className={i === 0 || line.endsWith("ตรวจเพิ่ม") ? "font-semibold" : undefined}>{line}</p>)}
              </div>
              <DialogFooter>
                <Button onClick={copyEmail} className="w-full sm:w-auto"><Copy />คัดลอกข้อความ</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        } />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">บันทึกปัญหาใหม่</CardTitle>
            <CardDescription className="text-xs">เลือกได้เฉพาะ HAWB ที่ระบบพบปัญหา (<span className="tabular-nums">{problemHawbs.length.toLocaleString()}</span> รายการ)</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="grid gap-1.5 sm:col-span-2">
                <Label>HAWB ที่มีปัญหา</Label>
                <Select value={form.hawb || null} onValueChange={(v) => v && chooseHawb(String(v))} disabled={!problemHawbs.length}>
                  <SelectTrigger className="h-9 w-full tabular-nums"><SelectValue placeholder={problemHawbs.length ? "เลือก HAWB" : "ไม่มี HAWB ที่มีปัญหา"} /></SelectTrigger>
                  <SelectContent className="max-h-72">
                    {problemHawbs.map(({ hawb, consignee }) => (
                      <SelectItem key={hawb} value={hawb}><span className="font-medium tabular-nums">{hawb}</span><span className="ml-2 text-muted-foreground">{consignee}</span></SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>ประเภทข้อผิดพลาด</Label>
                <Select value={form.errorType || null} onValueChange={(v) => set({ errorType: String(v ?? "") })}>
                  <SelectTrigger className="h-9 w-full"><SelectValue placeholder="เลือกประเภท" /></SelectTrigger>
                  <SelectContent>{errorTypes.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5 sm:col-span-2 lg:col-span-3">
                <Label htmlFor="el-detail">รายละเอียด</Label>
                <Input id="el-detail" value={form.detail} onChange={(e) => set({ detail: e.target.value })} className="h-9" />
              </div>
              <div className="grid gap-1.5"><Label htmlFor="el-found">วันที่พบ</Label><DateField id="el-found" label="วันที่พบ" value={form.foundDate} onChange={(v) => set({ foundDate: v })} /></div>
              <div className="grid gap-1.5"><Label htmlFor="el-notified">วันที่แจ้ง Consol</Label><DateField id="el-notified" label="วันที่แจ้ง Consol" value={form.notifiedDate} onChange={(v) => set({ notifiedDate: v })} /></div>
              <div className="grid gap-1.5"><Label htmlFor="el-resolved">วันที่แก้เสร็จ</Label><DateField id="el-resolved" label="วันที่แก้เสร็จ" clearable value={form.resolvedDate} onChange={(v) => set({ resolvedDate: v })} /></div>
              <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="el-batch">งวด / ไฟล์</Label><Input id="el-batch" value={form.batchName} title={form.batchName} onChange={(e) => set({ batchName: e.target.value })} className="h-9" /></div>
              <div className="grid gap-1.5"><Label htmlFor="el-rounds">จำนวนรอบตีกลับ</Label><Input id="el-rounds" type="number" min={0} placeholder="1" value={form.rejectRounds ?? ""} onChange={(e) => set({ rejectRounds: e.target.value === "" ? null : Number(e.target.value) })} className="h-9 tabular-nums" /></div>
              <div className="grid gap-1.5">
                <Label>ช่วง</Label>
                <Select value={form.period || null} onValueChange={(v) => set({ period: (v ?? "") as ErrorLogRow["period"] })}>
                  <SelectTrigger className="h-9 w-full"><SelectValue placeholder="เลือก" /></SelectTrigger>
                  <SelectContent><SelectItem value="ก่อน">ก่อนใช้เครื่องมือ</SelectItem><SelectItem value="หลัง">หลังใช้เครื่องมือ</SelectItem></SelectContent>
                </Select>
              </div>
              <Button type="submit" className="h-9 sm:col-span-2 lg:col-span-3"><Plus />บันทึกลง Error Log</Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm">สถิติ</CardTitle><CardDescription className="text-xs">จากวันที่แจ้ง → วันที่แก้เสร็จ</CardDescription></CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border">
              {[["บันทึกทั้งหมด", errorLog.length.toLocaleString()], ["รอแก้", stats.open.toLocaleString()], ["วันรอเฉลี่ย", days(stats.all)],
                ["ก่อน → หลัง", `${days(stats.before)} → ${days(stats.after)}`]].map(([label, value]) => (
                <div key={label} className="bg-card p-3"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 text-base font-semibold tabular-nums">{value}</dd></div>
              ))}
            </dl>
          </CardContent>
        </Card>
      </div>

      <section className="mt-5">
        {errorLog.length ? <DataTable columns={columns} data={entries} align={ALIGN} empty="ไม่มีบันทึก" />
          : <EmptyState icon={<NotebookPen />} title="ยังไม่มีบันทึก">กดปุ่ม <span className="font-medium text-foreground">+ Error Log</span> ที่แถวในหน้า Payment List หรือเลือก HAWB ที่มีปัญหาในฟอร์มด้านบน</EmptyState>}
      </section>
    </>
  );
}
