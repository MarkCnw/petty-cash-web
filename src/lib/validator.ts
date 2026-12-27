/**
 * กฎการตรวจ — ย้ายจากสูตรใน PettyCash_Checker_Pro.xlsx
 * ถ้า spec.md กับสูตรต่างกัน ให้ยึดสูตร Excel
 */
import { CATEGORY_ORDER, descriptionLabel, expectedByDescription, isSlipCheck, slipCheckText, slipCount, slipsFor } from "./charges";
import { amountProblem, dateChecker, extraOn, findClaim, hawbProblem, lostRow, netProblem, pastClaims, priorProblem, settle } from "./extra-checks";
import { companyNormalizer, formatAmount, isDigits, isFlag, looseCompany, normCode, oneSlip, sameAmount } from "./normalize";
import type { HawbType, PaymentResult, PaymentRow, PeriodSummary, Settings, VoucherResult, VoucherRow } from "./types";

function hawbType(w: string, settings: Settings): HawbType {
  if (!w) return "";
  if (w.startsWith("BKKA")) return "BKKA";
  if (w.startsWith("BKK")) return "BKK";
  if (w[0] === "S" && isDigits(w.slice(1))) return "S";
  if (w.length === settings.lengths.mawb && isDigits(w)) return "MAWB";
  return "อื่นๆ";
}

/** Description รวมทุกแถวของ HAWB เดียว: รู้จักทุกแถว = รวมหมวดแบบมาตรฐาน ไม่งั้นคืนข้อความตามไฟล์ */
export function combinedDescription(rows: PaymentRow[]): string {
  const expenses = rows.filter((r) => (r.costAmount ?? 0) < 0);
  const texts = (expenses.length ? expenses : rows).map((r) => r.description.trim());
  const labels = texts.map(descriptionLabel);
  if (labels.every((l) => l !== null)) {
    const all = new Set(labels.flatMap((l) => l.split("+")));
    return CATEGORY_ORDER.filter((l) => all.has(l)).join("+");
  }
  return [...new Set(texts.filter(Boolean))].join(" / ");
}

/** เลขขึ้นต้นที่ HAWB แบบ BKKA ต้องมี เช่น BKKA260 หรือ "" ถ้าไม่ตรวจข้อนี้ (กฎเพิ่มจากงานจริง ไม่มีในสูตร Excel) */
export const requiredHawbStart = ({ hawbPrefix, hawbLeadingZero }: Settings) =>
  hawbLeadingZero !== false && /^BKKA\d{2}$/.test(hawbPrefix) ? hawbPrefix + "0" : "";

/** เลขขึ้นต้นของปีก่อนหน้า เช่น BKKA260 เมื่อรหัสนำหน้าเป็น BKKA27 */
export const previousHawbStart = (hawbPrefix: string) =>
  "BKKA" + String((Number(hawbPrefix.slice(4)) + 99) % 100).padStart(2, "0") + "0";

function hawbFormat({ row, w, x, type }: Line, settings: Settings): string {
  const { lengths } = settings;
  if (row.hawbRaw === "") return (row.costAmount ?? 0) < 0 ? "⚠ ไม่มี HAWB" : "";
  const extra = extraOn(settings);
  const problem = extra && hawbProblem(w, x, type, settings);
  if (problem) return problem;
  switch (type) {
    case "BKKA": {
      const letter = /\D/.exec(w.slice(4))?.[0];
      if (extra && letter && w.length === lengths.bkka) return `✗ รูปแบบผิด (มีตัวอักษร ${letter} ปนในตัวเลข)`;
      if (w.length !== lengths.bkka || letter !== undefined) return `✗ รูปแบบผิด (ยาว ${w.length} ตัว)`;
      const start = requiredHawbStart(settings);
      if (w.startsWith(start) || (settings.hawbPrevYear && w.startsWith(previousHawbStart(settings.hawbPrefix)))) return "✓";
      return `✗ HAWB ต้องขึ้นต้นด้วย ${start}`;
    }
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
  // เลขแบบ K ในไฟล์จริงใช้ Job # แบบ B0 — รหัสอื่น (ABKK, HIF, MJBKA) ใช้ SBKKA ได้ จึงไม่เตือน
  if (/^K\d+$/.test(w) && x.startsWith("SBKKA")) return "⚠ HAWB แบบ K แต่ Job # เป็น SBKKA";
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
  history: readonly PeriodSummary[] = [],
): { payments: PaymentResult[]; vouchers: VoucherResult[] } {
  const extra = extraOn(settings);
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

  // กฎเพิ่ม: HAWB หนึ่งเลขต้องมีแถวเดียว (MAWB ใช้หลาย Job ได้ จึงดูรวมกับ Job #)
  const sameClaim = (l: Line) => (l.type === "MAWB" ? `${l.w}|${l.x}` : l.w);
  const claimRows = extra ? groupBy(lines.filter((l) => l.w), sameClaim) : new Map<string, Line[]>();
  const claims = extra ? pastClaims(history) : new Map();
  const dateProblem = extra ? dateChecker(payments) : () => "";
  const hasNames = extra && payments.some((p) => p.consignee.trim()); // ไฟล์ที่ไม่มีคอลัมน์ชื่อบริษัทเลย แจ้งตอนนำเข้าแล้ว

  const expanded = expandVouchers(vouchers, lines, settings, canon);
  const voucherHawbs = new Set(expanded.map((v) => v.hawb));
  const paperConfirmed = new Set<Line>();
  for (const { voucher, hawb, job } of expanded) {
    const { rows, amount, description } = excelSide(byHawb.get(hawb) ?? [], job);
    if (amount === null || voucher.costAmountInput === null || !sameAmount(amount, voucher.costAmountInput)) continue;
    if (description && descriptionLabel(voucher.descriptionInput ?? "") === description) rows.forEach((l) => paperConfirmed.add(l));
  }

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
      const count = Math.max(duplicates.get(dupKey(line))?.length ?? 0, claimRows.get(sameClaim(line))?.length ?? 0);
      duplicateCheck = count > 1 ? `⚠ พบ HAWB ซ้ำ ${count} แถว` : "✓";
      if (extra && count <= 1) duplicateCheck = priorProblem(row, findClaim(claims, w, x) ?? row.prior) || duplicateCheck;
    }

    let descriptionCheck = "";
    if (settings.descriptionRates !== false && w && (cost ?? 0) < 0) {
      const text = row.description.trim();
      if (!text) descriptionCheck = "⚠ ไม่ได้ระบุ Description";
      else descriptionCheck = descriptionLabel(text) ? "✓" : `⚠ Description ไม่ใช่ ${CATEGORY_ORDER.join(" / ")} (ในไฟล์: ${text})`;
    }

    let amountCheck = "";
    if (cost !== null) {
      if (cost >= 0) amountCheck = "– รายการรับเงิน";
      else {
        const expected = settings.descriptionRates === false ? null : expectedByDescription(row.description);
        const slips = expected && slipsFor(row.description, -cost);
        if (expected && expected.amounts.some((a) => sameAmount(a, -cost))) amountCheck = "✓";
        // หลายใบเสร็จ: ถูกได้ แต่ต้องมีใบกระดาษที่ Description และยอดตรงกันมายืนยันก่อน
        else if (slips) amountCheck = paperConfirmed.has(line) ? `✓ (ใบเสร็จ ${slipCount(slips)} ใบ)` : slipCheckText(slips);
        else if (expected) amountCheck = `⚠ ยอดไม่ตรงประเภท (${expected.label} ควรเป็น ${expected.amounts.map(formatAmount).join(" หรือ ")})`;
        else amountCheck = settings.standardRates.some((r) => sameAmount(r, -cost)) ? "✓" : "⚠ ยอดไม่มาตรฐาน";
      }
    }
    if (extra) {
      const problem = amountProblem(row);
      if (problem) amountCheck = problem;
      else if (!isFlag(amountCheck) || isSlipCheck(amountCheck)) amountCheck = netProblem(row) || amountCheck;
    }

    let rowCheck = "";
    if (extra && (row.hawbRaw !== "" || cost !== null)) {
      const noName = hasNames && w && (cost ?? 0) <= 0 && !row.consignee.trim() ? "⚠ ไม่มีชื่อบริษัท" : "";
      rowCheck = [noName, dateProblem(row)].filter(Boolean).join(" • ");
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
      hawbFormat: hawbFormat(line, settings),
      jobFormat: jobFormat(w, x, settings),
      hawbJobMatch: hawbJobMatch(w, x, type),
      conflictCheck,
      duplicateCheck,
      descriptionCheck,
      amountCheck,
      voucherMatch,
      balanceCheck,
      rowCheck,
      paperCheck: "",
    };
    return withStatus({ w, x, hawbType: type, ...checks, status: "", issueText: "", companyKey: row.consignee.trim() ? canon(row.consignee) : "" }, line, extra);
  });

  const checkedVouchers = checkVouchers(expanded, lines, results, canon, settings);
  // กฎเพิ่ม: ใบที่บันทึกแล้วไม่ตรงกับไฟล์ แถวนั้นต้องไม่ขึ้น OK / ใบตรงและยืนยันจุดเตือนแล้ว ไม่ต้องเตือนซ้ำ
  if (extra) {
    const indexOf = new Map(lines.map((line, i) => [line, i]));
    checkedVouchers.forEach((v, n) => {
      if (!v.summary || v.hawbResult.startsWith("✗")) return;
      const matched = v.summary.startsWith("✓");
      const confirmed = expanded[n].voucher.confirmed ?? [];
      if (matched && !confirmed.length) return;
      for (const line of excelSide(byHawb.get(v.expandedHawb) ?? [], expanded[n].job).rows) {
        const i = indexOf.get(line)!;
        const r = results[i];
        if (matched) {
          const [hawbFormat, duplicateCheck, rowCheck] = [r.hawbFormat, r.duplicateCheck, r.rowCheck].map((text) => settle(text, confirmed));
          results[i] = withStatus({ ...r, hawbFormat, duplicateCheck, rowCheck }, line, extra);
        } else if (!r.paperCheck) results[i] = withStatus({ ...r, paperCheck: paperText(v.summary) }, line, extra);
      }
    });
  }
  return { payments: results, vouchers: checkedVouchers };
}

const PAPER = "ใบกระดาษ: ";
/** ผลเทียบใบที่แสดงในแถว เช่น "✗ ใบกระดาษ: Consignee ไม่ตรงกัน, Cost Amount ไม่ตรงกัน (Excel ขาด 50.00)" */
const paperText = (summary: string) => summary.slice(0, 2) + PAPER + summary.slice(2).replaceAll(" • ", ", ");
export const isPaperCheck = (text: string) => isFlag(text) && text.startsWith(PAPER, 2);

function withStatus(result: PaymentResult, { row }: Line, extra: boolean): PaymentResult {
  const flags = [
    result.hawbFormat, result.jobFormat, result.hawbJobMatch, result.conflictCheck, result.duplicateCheck,
    result.descriptionCheck, result.amountCheck, result.voucherMatch, result.balanceCheck, result.rowCheck, result.paperCheck,
  ].filter(isFlag);
  const counted = row.hawbRaw !== "" || row.costAmount !== null || (extra && (lostRow(row) || Boolean(row.costRaw)));
  const status = !counted ? "" : flags.length ? "ตรวจ" : "OK";
  return { ...result, status, issueText: status === "ตรวจ" ? flags.join(" • ") : "" };
}

/** ฝั่งไฟล์ที่ใช้เทียบกับใบ: แถวของ HAWB นี้ (ใบระบุ Job # ที่มีจริง = เฉพาะแถวของ Job นั้น) พร้อมยอดรวมและหมวดรวม */
function excelSide(all: Line[], job: string) {
  const pair = job ? all.filter((l) => l.x === job) : [];
  const rows = pair.length ? pair : all;
  return {
    rows,
    paired: pair.length > 0,
    amount: rows.length ? -rows.reduce((sum, l) => sum + (l.row.costAmount ?? 0), 0) + 0 : null,
    description: combinedDescription(rows.map((l) => l.row)),
  };
}

interface Expanded {
  voucher: VoucherRow;
  hawb: string;
  job: string;
  /** พิมพ์เลขท้ายที่ตรงกับหลาย HAWB และข้อมูลในใบยังบอกไม่ได้ว่าเป็นเลขไหน */
  unclear: string[];
}

function expandVouchers(vouchers: VoucherRow[], lines: Line[], settings: Settings, canon: (value: string) => string): Expanded[] {
  const extra = extraOn(settings);
  const known = new Set(lines.map((l) => l.w));
  return vouchers.map((voucher) => {
    let hawb = voucher.hawbInput.trim() ? normCode(voucher.hawbInput) : "";
    let job = voucher.jobInput.trim() ? normCode(voucher.jobInput) : "";
    if (job.length === 6 && isDigits(job)) job = "SBKKA" + job;
    let unclear: string[] = [];
    if (!extra) {
      if (hawb.length === 6) hawb = lines.find((l) => l.w.endsWith(hawb))?.w ?? settings.hawbPrefix + hawb;
    } else if (hawb.length >= 5 && hawb.length <= 10 && isDigits(hawb) && !known.has(hawb)) {
      const tail = hawb.padStart(6, "0"); // 5 หลัก = เลข 0 นำหน้าหายไป
      let found = lines.filter((l) => l.w.endsWith(tail));
      // เลขท้ายซ้ำกันหลาย HAWB: ใช้ชื่อบริษัท ยอด และ Job # ในใบช่วยเลือก
      const narrow = (keep: (l: Line) => boolean) => { const rest = found.filter(keep); if (rest.length) found = rest; };
      if (new Set(found.map((l) => l.w)).size > 1) {
        if (voucher.consigneeInput.trim()) narrow((l) => canon(l.row.consignee) === canon(voucher.consigneeInput));
        if (voucher.costAmountInput !== null) narrow((l) => sameAmount(-(l.row.costAmount ?? 0), voucher.costAmountInput!));
        if (job) narrow((l) => l.x === job);
        const left = [...new Set(found.map((l) => l.w))];
        if (left.length > 1) unclear = left;
      }
      hawb = found[0]?.w ?? (tail.length === 6 ? settings.hawbPrefix + tail : hawb);
    }
    return { voucher, hawb, job, unclear };
  });
}

function checkVouchers(
  expanded: Expanded[],
  lines: Line[],
  payments: PaymentResult[],
  canon: (value: string) => string,
  settings: Settings,
): VoucherResult[] {
  const extra = extraOn(settings);
  const byHawb = groupBy(lines.filter((l) => l.w), (l) => l.w);
  const entries = groupBy(expanded.filter((v) => v.hawb), (v) => `${v.hawb}|${v.job}`);
  const missing = groupBy(
    payments
      .map((result, i) => ({ result, cost: lines[i].row.costAmount }))
      .filter((p) => p.result.voucherMatch.startsWith("✗")),
    (p) => p.result.companyKey,
  );
  const waiting = [...new Set([...missing.values()].flatMap((list) => list.map((p) => p.result.w)))];

  return expanded.map(({ voucher, hawb, job, unclear }) => {
    const empty: VoucherResult = {
      expandedHawb: hawb, expandedJob: job, excelConsignee: "", excelDescription: "", excelAmount: null, excelJob: "",
      hawbResult: "", consigneeResult: "", descriptionResult: "", costResult: "", jobResult: "", missingResult: "", summary: "", suggestion: "",
    };
    if (!hawb) return empty;

    const all = byHawb.get(hawb) ?? [];
    // HAWB ถูกแต่ Description ผิด: ยอดอาจเท่ากัน (OT 200 กับ Customs 200) จึงต้องเทียบหมวดตามใบโดยตรง
    const { rows, paired, amount: excelAmount, description: excelDescription } = excelSide(all, job);
    const excelConsignee = rows[0]?.row.consignee ?? "";
    const excelJob = rows[0]?.row.jobRaw ?? "";

    let hawbResult = "✓";
    if (!all.length) hawbResult = "✗ ไม่พบ HAWB ในเอกสารอีกชุด";
    else if (unclear.length) hawbResult = `⚠ เลขท้ายตรงกับหลาย HAWB (${unclear.join(", ")}) พิมพ์เลขเต็ม`;
    else if (entries.get(`${hawb}|${job}`)!.length > 1) hawbResult = "⚠ พบ HAWB ซ้ำ";

    const mine = voucher.consigneeInput.trim() ? canon(voucher.consigneeInput) : "";
    let consigneeResult = "";
    if (voucher.consigneeInput.trim()) {
      const theirs = excelConsignee ? canon(excelConsignee) : "";
      if (!excelConsignee) consigneeResult = extra && all.length ? "✗ Excel ไม่มีชื่อบริษัท" : "–";
      else if (mine === theirs || (extra && looseCompany(voucher.consigneeInput) === looseCompany(excelConsignee))) consigneeResult = "✓";
      else if (Math.min(mine.length, theirs.length) >= 3 && (theirs.startsWith(mine) || mine.startsWith(theirs)))
        consigneeResult = "⚠ Consignee ใกล้เคียง ดูอีกที";
      else consigneeResult = "✗ Consignee ไม่ตรงกัน" + (extra ? ` (ใบ ${voucher.consigneeInput.trim()} / Excel ${excelConsignee.trim()})` : "");
    }

    const typedDescription = (voucher.descriptionInput ?? "").trim();
    let descriptionResult = "";
    if (typedDescription) {
      const paper = descriptionLabel(typedDescription) ?? typedDescription;
      if (!all.length) descriptionResult = "–";
      else if (paper.toUpperCase() === excelDescription.toUpperCase()) descriptionResult = "✓";
      else descriptionResult = `✗ Description ไม่ตรงกัน (ใบ ${paper} / Excel ${excelDescription || "ว่าง"})`;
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
      } else jobResult = paired ? "✓" : `✗ Job # ไม่ตรงกัน (Excel: ${excelJob})`;
    }

    // ใบรุ่นเก่าที่ไม่มีช่อง Description (undefined) ไม่ต้องกรอกย้อนหลัง
    const blanks = [
      !voucher.consigneeInput.trim() && "ชื่อบริษัท",
      voucher.descriptionInput === "" && descriptionLabel(excelDescription) && "Description",
      claimed === null && "ยอดเงิน",
    ].filter(Boolean);
    const missingResult = extra && all.length && blanks.length ? `⚠ ยังไม่ได้กรอกตามใบ: ${blanks.join(", ")}` : "";

    const flags = [hawbResult, consigneeResult, descriptionResult, costResult, jobResult, missingResult].filter(isFlag);
    const summary = !flags.length
      ? "✓ ตรงทั้งหมด"
      : (flags.some((f) => f.startsWith("✗")) ? "✗ " : "⚠ ") + flags.map((f) => f.slice(2)).join(" • ");

    let suggestion = "";
    // เลขที่พิมพ์พลาดไปตัวเดียวน่าจะใช่ที่สุด (ลูกค้าเดียวมักมีหลาย HAWB ยอดเท่ากัน)
    const near = extra && hawbResult.startsWith("✗") ? waiting.filter((w) => oneSlip(w, hawb)) : [];
    if (hawbResult.startsWith("✗")) {
      if (near.length === 1) suggestion = `อาจหมายถึง ${near[0]} (เลขต่างกันตัวเดียว)`;
      else if (!mine) suggestion = "กรอก CONSIGNEE เพื่อค้นหา";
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
      expandedHawb: hawb, expandedJob: job, excelConsignee, excelDescription, excelAmount, excelJob,
      hawbResult, consigneeResult, descriptionResult, costResult, jobResult, missingResult, summary, suggestion,
    };
  });
}
