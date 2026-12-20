/**
 * กฎการตรวจ — ย้ายจากสูตรใน PettyCash_Checker_Pro.xlsx
 * ถ้า spec.md กับสูตรต่างกัน ให้ยึดสูตร Excel
 */
import { companyNormalizer, formatAmount, isDigits, isFlag, normCode, sameAmount } from "./normalize";
import type { HawbType, PaymentResult, PaymentRow, Settings, VoucherResult, VoucherRow } from "./types";

function hawbType(w: string, settings: Settings): HawbType {
  if (!w) return "";
  if (w.startsWith("BKKA")) return "BKKA";
  if (w.startsWith("BKK")) return "BKK";
  if (w[0] === "S" && isDigits(w.slice(1))) return "S";
  if (w.length === settings.lengths.mawb && isDigits(w)) return "MAWB";
  return "อื่นๆ";
}

function hawbFormat(row: PaymentRow, w: string, type: HawbType, { lengths }: Settings): string {
  if (row.hawbRaw === "") return (row.costAmount ?? 0) < 0 ? "⚠ ไม่มี HAWB" : "";
  switch (type) {
    case "BKKA":
      return w.length === lengths.bkka && isDigits(w.slice(4)) ? "✓" : `✗ รูปแบบผิด (ยาว ${w.length} ตัว)`;
    case "S":
      return w.length === lengths.s ? "✓ (แบบ S)" : `✗ รูปแบบ S ผิด (ยาว ${w.length} ตัว)`;
    case "MAWB":
      return "✓ (MAWB)"; // ชนิด MAWB กำหนดจากความยาวอยู่แล้ว
    case "BKK":
      return w.length === lengths.bkk ? "– ตรวจเอง (BKK)" : `⚠ BKK ความยาวผิดปกติ (${w.length} ตัว)`;
    default:
      return "– ตรวจเอง";
  }
}

function jobFormat(w: string, x: string, { lengths }: Settings): string {
  if (!w) return "";
  if (!x) return "⚠ ไม่มี Job #";
  if (x.startsWith("SBKKA"))
    return x.length === lengths.sbkka && isDigits(x.slice(5)) ? "✓" : `✗ Job # ผิด (ยาว ${x.length} ตัว)`;
  if (x[0] === "B" && isDigits(x.slice(1)))
    return x.length === lengths.b0 ? "✓ (แบบ B0)" : `✗ Job # B0 ผิด (ยาว ${x.length} ตัว)`;
  return "⚠ Job # รูปแบบไม่รู้จัก";
}

function hawbJobMatch(w: string, x: string, type: HawbType): string {
  if (!w || !x) return "";
  if (type === "BKKA") {
    if (!x.startsWith("SBKKA")) return "⚠ BKKA แต่ Job # ไม่ใช่ SBKKA";
    return w.slice(-6) === x.slice(-6) ? "✓" : `✗ HAWB ไม่ตรงกับ Job # …${w.slice(-6)} ≠ …${x.slice(-6)}`;
  }
  return type === "MAWB" ? "– MAWB ไม่จับคู่" : "– ไม่มีกฎจับคู่ (ตรวจเอง)";
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const group = groups.get(k);
    if (group) group.push(item);
    else groups.set(k, [item]);
  }
  return groups;
}

interface Line {
  row: PaymentRow;
  w: string;
  x: string;
  type: HawbType;
}

/** ค่าที่ต่างกันในกลุ่ม: เก็บไว้สูงสุด 2 ค่าก็พอตอบว่า "มีค่าอื่นไหม" */
function distinct(lines: Line[], pick: (line: Line) => string, skipBlank = false): Set<string> {
  const values = new Set<string>();
  for (const line of lines) {
    const value = pick(line);
    if (skipBlank && value === "") continue;
    values.add(value);
    if (values.size > 1) break;
  }
  return values;
}
const hasOther = (values: Set<string>, mine: string) => values.size > 1 || (values.size === 1 && !values.has(mine));

export function validate(
  payments: PaymentRow[],
  vouchers: VoucherRow[],
  settings: Settings,
): { payments: PaymentResult[]; vouchers: VoucherResult[] } {
  const canon = companyNormalizer(settings.companyAliases);
  const lines: Line[] = payments.map((row) => {
    const w = normCode(row.hawbRaw);
    return { row, w, x: normCode(row.jobRaw), type: hawbType(w, settings) };
  });
  const byHawb = groupBy(lines.filter((l) => l.w), (l) => l.w);
  const byJob = groupBy(lines.filter((l) => l.x), (l) => l.x);
  const jobHawbs = new Map([...byJob].map(([k, g]) => [k, distinct(g, (l) => l.w)]));
  const hawbJobs = new Map([...byHawb].map(([k, g]) => [k, distinct(g, (l) => l.x)]));
  const hawbConsols = new Map(
    [...byHawb].map(([k, g]) => [k, distinct(g, (l) => l.row.consolNo.toUpperCase(), true)]),
  );
  const dupKey = (l: Line) => JSON.stringify([l.w, l.x, l.row.description.toUpperCase(), l.row.costAmount]);
  const duplicates = groupBy(lines.filter((l) => l.w && l.row.costAmount !== null), dupKey);

  const expanded = expandVouchers(vouchers, lines, settings);
  const voucherHawbs = new Set(expanded.map((v) => v.hawb));

  const results: PaymentResult[] = lines.map((line, index) => {
    const { row, w, x, type } = line;
    const cost = row.costAmount;

    let conflictCheck = "";
    if (w && x) {
      if (hasOther(jobHawbs.get(x)!, w)) conflictCheck = "⚠ Job # เดียวกัน HAWB ต่างกัน";
      else if (type !== "MAWB" && hasOther(hawbJobs.get(w)!, x)) conflictCheck = "⚠ HAWB เดียวกัน Job # ต่างกัน";
      else if (type === "MAWB" && row.consolNo.trim() && hasOther(hawbConsols.get(w)!, row.consolNo.toUpperCase()))
        conflictCheck = "⚠ MAWB เดียวกัน Consol # ต่างกัน";
      else conflictCheck = "✓";
    }

    let duplicateCheck = "";
    if (row.hawbRaw !== "") {
      const count = duplicates.get(dupKey(line))?.length ?? 0;
      duplicateCheck = count > 1 ? `⚠ พบ HAWB ซ้ำ ${count} แถว` : "✓";
    }

    let amountCheck = "";
    if (cost !== null) {
      if (cost >= 0) amountCheck = "– รายการรับเงิน";
      else amountCheck = settings.standardRates.some((r) => sameAmount(r, -cost)) ? "✓" : "⚠ ยอดไม่มาตรฐาน";
    }

    let voucherMatch = "";
    if (row.hawbRaw !== "" && (cost ?? 0) < 0)
      voucherMatch = voucherHawbs.has(w) ? "✓" : "✗ ไม่พบ HAWB ในเอกสารอีกชุด (ไม่มีใบ Voucher)";

    let balanceCheck = "";
    const balance = row.balanceAmount ?? null;
    if (balance !== null) {
      const previous = index > 0 ? (payments[index - 1].balanceAmount ?? null) : null;
      const net = row.netPaid ?? 0;
      if (previous === null) balanceCheck = "–";
      else balanceCheck = sameAmount(balance - previous, net) ? "✓" : `✗ ไม่ต่อเนื่อง (ควรเป็น ${formatAmount(previous + net)})`;
    }

    const checks = {
      hawbFormat: hawbFormat(row, w, type, settings),
      jobFormat: jobFormat(w, x, settings),
      hawbJobMatch: hawbJobMatch(w, x, type),
      conflictCheck,
      duplicateCheck,
      amountCheck,
      voucherMatch,
      balanceCheck,
    };
    const flags = [
      checks.hawbFormat, checks.jobFormat, checks.hawbJobMatch, conflictCheck,
      duplicateCheck, amountCheck, voucherMatch, balanceCheck,
    ].filter(isFlag);
    const counted = row.hawbRaw !== "" || cost !== null;
    const status = !counted ? "" : flags.length ? "ตรวจ" : "OK";

    return {
      w,
      x,
      hawbType: type,
      ...checks,
      status,
      issueText: status === "ตรวจ" ? flags.join(" • ") : "",
      companyKey: row.consignee.trim() ? canon(row.consignee) : "",
    };
  });

  return { payments: results, vouchers: checkVouchers(expanded, lines, results, canon) };
}

interface Expanded {
  voucher: VoucherRow;
  hawb: string;
  job: string;
}

function expandVouchers(vouchers: VoucherRow[], lines: Line[], settings: Settings): Expanded[] {
  return vouchers.map((voucher) => {
    let hawb = voucher.hawbInput.trim() ? normCode(voucher.hawbInput) : "";
    if (hawb.length === 6) {
      const found = lines.find((l) => l.w.endsWith(hawb));
      hawb = found ? found.w : settings.hawbPrefix + hawb;
    }
    let job = voucher.jobInput.trim() ? normCode(voucher.jobInput) : "";
    if (job.length === 6 && isDigits(job)) job = "SBKKA" + job;
    return { voucher, hawb, job };
  });
}

function checkVouchers(
  expanded: Expanded[],
  lines: Line[],
  payments: PaymentResult[],
  canon: (value: string) => string,
): VoucherResult[] {
  const byHawb = groupBy(lines.filter((l) => l.w), (l) => l.w);
  const entries = groupBy(expanded.filter((v) => v.hawb), (v) => `${v.hawb}|${v.job}`);
  const missing = groupBy(
    payments
      .map((result, i) => ({ result, cost: lines[i].row.costAmount }))
      .filter((p) => p.result.voucherMatch.startsWith("✗")),
    (p) => p.result.companyKey,
  );

  return expanded.map(({ voucher, hawb, job }) => {
    const empty: VoucherResult = {
      expandedHawb: hawb, expandedJob: job, excelConsignee: "", excelAmount: null, excelJob: "",
      hawbResult: "", consigneeResult: "", costResult: "", jobResult: "", summary: "", suggestion: "",
    };
    if (!hawb) return empty;

    const all = byHawb.get(hawb) ?? [];
    const pair = job ? all.filter((l) => l.x === job) : [];
    const first = pair[0] ?? all[0];
    const excelConsignee = first?.row.consignee ?? "";
    const excelJob = first?.row.jobRaw ?? "";
    const excelAmount = all.length
      ? -(pair.length ? pair : all).reduce((sum, l) => sum + (l.row.costAmount ?? 0), 0) + 0
      : null;

    let hawbResult = "✓";
    if (!all.length) hawbResult = "✗ ไม่พบ HAWB ในเอกสารอีกชุด";
    else if (entries.get(`${hawb}|${job}`)!.length > 1) hawbResult = "⚠ พบ HAWB ซ้ำ";

    const mine = voucher.consigneeInput.trim() ? canon(voucher.consigneeInput) : "";
    let consigneeResult = "";
    if (voucher.consigneeInput.trim()) {
      const theirs = excelConsignee ? canon(excelConsignee) : "";
      if (!excelConsignee) consigneeResult = "–";
      else if (mine === theirs) consigneeResult = "✓";
      else if (Math.min(mine.length, theirs.length) >= 3 && (theirs.startsWith(mine) || mine.startsWith(theirs)))
        consigneeResult = "⚠ Consignee ใกล้เคียง ดูอีกที";
      else consigneeResult = "✗ Consignee ไม่ตรงกัน";
    }

    const claimed = voucher.costAmountInput;
    let costResult = "";
    if (claimed !== null) {
      if (excelAmount === null) costResult = "–";
      else if (sameAmount(excelAmount, claimed)) costResult = "✓";
      else costResult = `✗ Cost Amount ไม่ตรงกัน (Excel ${excelAmount < claimed ? "ขาด" : "เกิน"} ${formatAmount(Math.abs(claimed - excelAmount))})`;
    }

    let jobResult = "";
    if (job) {
      if (!all.length) {
        const other = lines.find((l) => l.x === job);
        jobResult = other ? `⚠ HAWB ไม่ตรงกัน (Job # นี้ใน Excel เป็น HAWB ${other.w})` : "✗ ไม่พบ Job # ใน Excel";
      } else jobResult = pair.length ? "✓" : `✗ Job # ไม่ตรงกัน (Excel: ${excelJob})`;
    }

    const flags = [hawbResult, consigneeResult, costResult, jobResult].filter(isFlag);
    const summary = !flags.length
      ? "✓ ตรงทั้งหมด"
      : (flags.some((f) => f.startsWith("✗")) ? "✗ " : "⚠ ") + flags.map((f) => f.slice(2)).join(" • ");

    let suggestion = "";
    if (hawbResult.startsWith("✗")) {
      if (!mine) suggestion = "กรอก CONSIGNEE เพื่อค้นหา";
      else {
        const candidates = missing.get(mine) ?? [];
        const exact = claimed ? candidates.filter((c) => c.cost !== null && sameAmount(c.cost, -claimed)) : [];
        if (exact.length)
          suggestion = `อาจหมายถึง ${exact[0].result.w}` +
            (exact.length > 1 ? ` (มี ${exact.length} รายการที่บริษัทและยอดตรงกัน)` : "");
        else if (candidates.length)
          suggestion = `บริษัทนี้มี HAWB ที่ยังไม่มีใบ: ${candidates[0].result.w}` +
            (candidates.length > 1 ? ` (+${candidates.length - 1})` : "");
        else suggestion = "ไม่พบรายการใกล้เคียงใน Excel";
      }
    }

    return {
      expandedHawb: hawb, expandedJob: job, excelConsignee, excelAmount, excelJob,
      hawbResult, consigneeResult, costResult, jobResult, summary, suggestion,
    };
  });
}
