"use client";

import { PlusIcon as Plus, ArrowCounterClockwiseIcon as RotateCcw, TrashIcon as Trash2, WarningIcon as TriangleAlert, XIcon as X } from "@phosphor-icons/react";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { BackupCard, downloadBackup } from "@/components/backup-card";
import { PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseAmount } from "@/lib/error-log";
import { MANUAL_HAWB_KINDS } from "@/lib/hawb-kinds";
import { stripCompany } from "@/lib/normalize";
import { DEFAULT_SETTINGS, LIMITS } from "@/lib/settings";
import type { Settings } from "@/lib/types";
import { usePettyCashStore } from "@/store/usePettyCashStore";

const LENGTHS: [keyof Settings["lengths"], string][] = [
  ["bkka", "HAWB แบบ BKKA"], ["s", "HAWB แบบ S"], ["bkk", "HAWB แบบ BKK"], ["mawb", "MAWB"], ["sbkka", "Job # แบบ SBKKA"], ["b0", "Job # แบบ B0"],
];
const CONFIRM_WORD = "ล้างข้อมูล";

function Section({ title, description, children, className }: { title: string; description?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="text-sm">{title}</CardTitle>
        {description && <CardDescription className="text-xs">{description}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

export function SettingsView() {
  const settings = usePettyCashStore((s) => s.settings);
  const paymentCount = usePettyCashStore((s) => s.payments.length);
  const voucherCount = usePettyCashStore((s) => s.vouchers.length);
  const errorLogCount = usePettyCashStore((s) => s.errorLog.length);
  const updateSettings = usePettyCashStore((s) => s.updateSettings);
  const startNewPeriod = usePettyCashStore((s) => s.startNewPeriod);
  const [rate, setRate] = useState("");
  const [kind, setKind] = useState("");
  const [alias, setAlias] = useState({ from: "", to: "" });
  const [resetStep, setResetStep] = useState<1 | 2>(1);
  const [confirmText, setConfirmText] = useState("");

  function addRate(e: FormEvent) {
    e.preventDefault();
    const value = parseAmount(rate);
    if (value === null || value <= 0) { toast.error("ใส่ยอดเป็นตัวเลขบวก"); return; }
    if (settings.standardRates.includes(value)) { toast("มีอัตรานี้อยู่แล้ว"); return; }
    if (settings.standardRates.length >= LIMITS.standardRates) { toast.error(`ใส่ได้สูงสุด ${LIMITS.standardRates} อัตรา (ตามแม่แบบ Excel)`); return; }
    updateSettings({ standardRates: [...settings.standardRates, value].sort((a, b) => a - b) });
    setRate("");
  }

  function addKind(e: FormEvent) {
    e.preventDefault();
    const value = kind.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (value.length < 2 || !/[A-Z]/.test(value)) { toast.error("ใส่รหัสขึ้นต้นอย่างน้อย 2 ตัว และต้องมีตัวอักษร เช่น HIF"); return; }
    if (value.startsWith("BKKA") || "BKKA".startsWith(value)) { toast.error("เลขแบบ BKKA ระบบตรวจให้อยู่แล้ว เพิ่มไม่ได้"); return; }
    if (!settings.hawbKinds?.includes(value)) updateSettings({ hawbKinds: [...(settings.hawbKinds ?? []), value] });
    setKind("");
  }

  function addAlias(e: FormEvent) {
    e.preventDefault();
    const from = alias.from.trim(), to = alias.to.trim();
    if (!from || !to) return;
    const clash = Object.keys(settings.companyAliases).find((k) => stripCompany(k) === stripCompany(from));
    const next = { ...settings.companyAliases };
    if (clash) delete next[clash];
    next[from] = to;
    if (Object.keys(next).length > LIMITS.aliases) { toast.error(`ใส่ได้สูงสุด ${LIMITS.aliases} ชื่อ`); return; }
    updateSettings({ companyAliases: next });
    setAlias({ from: "", to: "" });
    toast.success(clash ? `แทนที่ "${clash}" แล้ว` : "เพิ่มชื่อแล้ว — ตรวจผลใหม่ให้แล้ว");
  }

  function removeAlias(key: string) {
    const next = { ...settings.companyAliases };
    delete next[key];
    updateSettings({ companyAliases: next });
  }

  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="รหัสนำหน้า HAWB">
          <div className="grid gap-1.5">
            <Label htmlFor="prefix">รหัสนำหน้า</Label>
            <Input id="prefix" value={settings.hawbPrefix} maxLength={10} className="h-10 w-44 text-base font-semibold uppercase tabular-nums"
              onChange={(e) => updateSettings({ hawbPrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })} />
          </div>
          <label className="flex items-start gap-2.5 text-sm">
            <input type="checkbox" checked={settings.hawbLeadingZero !== false} className="mt-0.5 size-4 accent-primary"
              onChange={(e) => updateSettings({ hawbLeadingZero: e.target.checked })} />
            <span className="tabular-nums">HAWB แบบ BKKA ต้องขึ้นต้นด้วย <span className="font-semibold">{settings.hawbPrefix}0</span>
            </span>
          </label>
          {!/^BKKA\d{2}$/.test(settings.hawbPrefix) && (
            <p className="text-xs text-amber-700 dark:text-amber-400">⚠ รหัสนำหน้าควรเป็น BKKA ตามด้วยปี 2 หลัก เช่น BKKA26 ตอนนี้ระบบจึงไม่ตรวจเลขขึ้นต้นของ HAWB</p>
          )}
          <label className="flex items-start gap-2.5 text-sm">
            <input type="checkbox" checked={Boolean(settings.hawbPrevYear)} className="mt-0.5 size-4 accent-primary"
              onChange={(e) => updateSettings({ hawbPrevYear: e.target.checked })} />
            <span>รับ HAWB ของปีก่อนหน้าด้วย</span>
          </label>
          <label className="flex items-start gap-2.5 text-sm">
            <input type="checkbox" checked={settings.extraChecks !== false} className="mt-0.5 size-4 accent-primary"
              onChange={(e) => updateSettings({ extraChecks: e.target.checked })} />
            <span>ตรวจเพิ่มจากสูตร Excel</span>
          </label>
          <details className="rounded-lg border border-border px-3 py-2 text-sm">
            <summary className="cursor-pointer text-muted-foreground">ความยาวรูปแบบเลข (ขั้นสูง)</summary>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {LENGTHS.map(([key, label]) => (
                <label key={key} className="grid gap-1 text-xs text-muted-foreground">{label}
                  <Input type="number" min={1} max={30} value={settings.lengths[key]} className="h-8 tabular-nums"
                    onChange={(e) => { const n = Number(e.target.value); if (n > 0) updateSettings({ lengths: { ...settings.lengths, [key]: n } }); }} />
                </label>
              ))}
            </div>
          </details>
          <details className="rounded-lg border border-border px-3 py-2 text-sm">
            <summary className="cursor-pointer text-muted-foreground">HAWB ที่ระบบให้ &quot;ตรวจเอง&quot; (ไม่ขึ้นสีแดง)</summary>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {MANUAL_HAWB_KINDS.map((k) => <li key={k.prefix} title={k.label} className="rounded-md border border-border bg-muted px-2 py-0.5 text-xs font-medium tabular-nums">{k.prefix}</li>)}
              <li className="rounded-md border border-border bg-muted px-2 py-0.5 text-xs text-muted-foreground">BKK… (ไม่มี A)</li>
              {(settings.hawbKinds ?? []).map((k) => (
                <li key={k} className="flex items-center gap-0.5 rounded-md border border-brand/40 bg-brand/10 pr-0.5 pl-2 text-xs font-medium tabular-nums">{k}…
                  <Button size="icon-xs" variant="ghost" aria-label={`ลบรหัส ${k}`} onClick={() => updateSettings({ hawbKinds: settings.hawbKinds?.filter((x) => x !== k) })}><X /></Button>
                </li>
              ))}
            </ul>
            <form onSubmit={addKind} className="mt-3 flex flex-wrap items-center gap-2">
              <Input value={kind} onChange={(e) => setKind(e.target.value)} maxLength={8} placeholder="รหัสขึ้นต้นใหม่" className="h-8 w-40 uppercase" aria-label="รหัสขึ้นต้น HAWB ใหม่" />
              <Button type="submit" size="sm" variant="outline"><Plus />เพิ่มรหัส</Button>
            </form>
          </details>
        </Section>

        <Section title="อัตรามาตรฐาน (บาท)" description={`สูงสุด ${LIMITS.standardRates} อัตรา`}>
          <ul className="flex flex-wrap gap-2" aria-label="อัตรามาตรฐาน">
            {settings.standardRates.map((r) => (
              <li key={r} className="flex h-8 items-center gap-0.5 rounded-full border border-border bg-muted pr-1 pl-3 text-sm font-medium tabular-nums">
                {r.toLocaleString()}
                <Button size="icon-xs" variant="ghost" className="rounded-full" aria-label={`ลบอัตรา ${r}`}
                  onClick={() => updateSettings({ standardRates: settings.standardRates.filter((x) => x !== r) })}><X /></Button>
              </li>
            ))}
          </ul>
          <form onSubmit={addRate} className="flex flex-wrap gap-2">
            <Input value={rate} onChange={(e) => setRate(e.target.value)} placeholder="250" inputMode="decimal" className="h-9 w-56 tabular-nums" aria-label="อัตราใหม่" />
            <Button type="submit" variant="outline" className="h-9"><Plus />เพิ่ม</Button>
            <Button type="button" variant="ghost" className="h-9" onClick={() => updateSettings({ standardRates: DEFAULT_SETTINGS.standardRates })}><RotateCcw />ค่าเริ่มต้น</Button>
          </form>
        </Section>

        <Section title="ชื่อบริษัทที่ถือว่าเป็นรายเดียวกัน" className="lg:col-span-2">
          <form onSubmit={addAlias} className="flex flex-wrap items-end gap-2">
            <label className="grid flex-1 gap-1 text-xs text-muted-foreground">ชื่อที่พบ (ในใบหรือใน Excel)
              <Input value={alias.from} onChange={(e) => setAlias({ ...alias, from: e.target.value })} placeholder="ALPHA DEMO CO., LTD." className="h-9 min-w-56" />
            </label>
            <span className="pb-2 text-faint">→</span>
            <label className="grid flex-1 gap-1 text-xs text-muted-foreground">ให้ถือว่าเป็นชื่อ
              <Input value={alias.to} onChange={(e) => setAlias({ ...alias, to: e.target.value })} placeholder="ALPHA DEMO" className="h-9 min-w-56" />
            </label>
            <Button type="submit" variant="outline" className="h-9"><Plus />เพิ่ม</Button>
          </form>
          {Object.keys(settings.companyAliases).length ? (
            <div className="overflow-hidden rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-border text-xs text-muted-foreground"><th className="h-9 px-3 text-left font-medium">ชื่อที่พบ</th><th className="px-3 text-left font-medium">ให้ถือว่าเป็น</th><th className="w-12" /></tr></thead>
                <tbody>
                  {Object.entries(settings.companyAliases).map(([from, to]) => (
                    <tr key={from} className="border-b border-border/70 last:border-0 hover:bg-muted/60">
                      <td className="h-11 px-3">{from}</td><td className="px-3">{to}</td>
                      <td className="px-2 text-right"><Button size="icon-sm" variant="ghost" aria-label={`ลบ ${from}`} onClick={() => removeAlias(from)}><Trash2 /></Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">ยังไม่มีชื่อในตาราง</p>}
        </Section>

        <BackupCard />

        <Card className="border-rose-300 bg-rose-50/40 lg:col-span-2 dark:border-rose-500/30 dark:bg-rose-500/[0.04]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm text-rose-700 dark:text-rose-400"><TriangleAlert className="size-4" />เริ่มงวดใหม่</CardTitle>
            <CardDescription className="text-xs leading-5 tabular-nums">
              ล้าง Payment List {paymentCount.toLocaleString()} แถว และใบ Voucher {voucherCount.toLocaleString()} ใบ • เก็บ Error Log {errorLogCount.toLocaleString()} รายการ และตั้งค่าไว้
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Dialog onOpenChange={(open) => { if (!open) { setResetStep(1); setConfirmText(""); } }}>
              <DialogTrigger render={<Button variant="destructive" disabled={!paymentCount && !voucherCount} />}><Trash2 />ล้างข้อมูลเริ่มงวดใหม่</DialogTrigger>
              <DialogContent>
                {resetStep === 1 ? (
                  <>
                    <DialogHeader>
                      <DialogTitle>ล้างข้อมูลเริ่มงวดใหม่? (ขั้นที่ 1/2)</DialogTitle>
                      <DialogDescription>แถวและใบต่อไปนี้จะถูกลบออกจากเครื่องนี้ ถ้าไม่ได้ดาวน์โหลดไฟล์สำรองไว้จะกู้คืนไม่ได้</DialogDescription>
                    </DialogHeader>
                    <ul className="space-y-1.5 rounded-lg border border-border bg-muted/50 p-3 text-sm">
                      <li className="flex justify-between"><span>Payment List</span><span className="font-medium text-rose-600 tabular-nums dark:text-rose-400">ลบ {paymentCount.toLocaleString()} แถว</span></li>
                      <li className="flex justify-between"><span>ใบ Voucher</span><span className="font-medium text-rose-600 tabular-nums dark:text-rose-400">ลบ {voucherCount.toLocaleString()} ใบ</span></li>
                      <li className="flex justify-between"><span>Error Log และตั้งค่า</span><span className="font-medium text-emerald-600 dark:text-emerald-400">เก็บไว้</span></li>
                      <li className="flex justify-between"><span>สรุปตัวเลขของงวดนี้</span><span className="font-medium text-emerald-600 dark:text-emerald-400">เก็บลงประวัติ</span></li>
                    </ul>
                    <DialogFooter>
                      <Button variant="outline" onClick={downloadBackup}>ดาวน์โหลดไฟล์สำรองก่อน</Button>
                      <Button variant="destructive" onClick={() => setResetStep(2)}>ดำเนินการต่อ</Button>
                    </DialogFooter>
                  </>
                ) : (
                  <>
                    <DialogHeader>
                      <DialogTitle>ยืนยันอีกครั้ง (ขั้นที่ 2/2)</DialogTitle>
                      <DialogDescription>พิมพ์คำว่า <span className="font-semibold text-foreground">{CONFIRM_WORD}</span> เพื่อยืนยัน</DialogDescription>
                    </DialogHeader>
                    <Input autoFocus value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder={CONFIRM_WORD} aria-label="พิมพ์คำยืนยัน" className="h-10" />
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setResetStep(1)}>ย้อนกลับ</Button>
                      <DialogClose render={<Button variant="destructive" disabled={confirmText.trim() !== CONFIRM_WORD}
                        onClick={() => { startNewPeriod(); toast.success("ล้างข้อมูลแล้ว พร้อมเริ่มงวดใหม่"); }} />}>
                        <Trash2 />ยืนยันล้างข้อมูล
                      </DialogClose>
                    </DialogFooter>
                  </>
                )}
              </DialogContent>
            </Dialog>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
