"""สร้างชุดข้อมูลทดสอบเทียบ Excel
  python3 make_golden.py build <แม่แบบ.xlsx> <ออก.xlsx>   เขียนข้อมูลสมมติลงสำเนาแม่แบบ
  (เปิด <ออก.xlsx> ใน Excel ให้คำนวณแล้วบันทึก)
  python3 make_golden.py extract <ออก.xlsx> <golden.json>  ดึงผลที่ Excel คำนวณ
  ต่อท้าย build/extract ด้วยชื่อชุด mixed (ค่าเริ่มต้น) หรือ tidy
ต้องมี openpyxl"""
import json, random, sys
import openpyxl

PAY_COLS = dict(date="A", payTo="B", description="C", consignee="D", hawbRaw="E", jobRaw="F", flightNo="G",
                consolNo="H", costAmount="I", netPaid="L", balanceAmount="Z")
VOU_COLS = dict(hawbInput="B", consigneeInput="C", costAmountInput="D", jobInput="N")
ALIASES = {"ALPHA TH": "Alpha Demo Co.,Ltd.", "B FOODS": "BETA DEMO LIMITED"}

def data(seed=7):
    r = random.Random(seed)
    nums = [f"{n:06d}" for n in (1, 2, 3, 4, 5, 6, 7, 8, 9, 75877, 100100, 123456)]
    cons = ["Alpha Demo Co.,Ltd.", "ALPHA DEMO LIMITED", "Alpha TH", "Beta Demo Limited", "B Foods", "Gamma Demo Company Limited",
            "GAMMA", "Delta Demo Ltd.", "DemoLTD", "AB", "ABCD", ""]
    def hawb(n):
        return r.choice([f"BKKA26{n}"] * 6 + [f"bkka26 {n[:3]}-{n[3:]}", f"BKKA2{n}", f"BKKA26{n}X", f"BKKA25{n}",
                        f"S2601{n}", f"S26{n}", f"BKK12{n}", f"BKK{n}", "217-94247226", "217-55555555", f"HX{n}", ""])
    def job(n):
        other = r.choice(nums)
        return r.choice([f"SBKKA{n}"] * 6 + [f"sbkka-{n}", f"SBKKA{other}", f"SBKKA{n[:4]}", f"B01{n}", "B0123", "JOB-X", ""])
    pays, balance = [], 100000
    for i in range(160):
        n = r.choice(nums)
        if pays and r.random() < 0.1:
            row = dict(r.choice(pays))
        else:
            cost = r.choice([-200, -200, -321, -400, -521, -150, -471, -999, -200.5, 0, 5000, None])
            row = dict(date="01/12/2026", payTo="Demo", description=r.choice(["Customs", "customs", "OT", "DG"]),
                       consignee=r.choice(cons), hawbRaw=hawb(n), jobRaw=job(n), flightNo="",
                       consolNo=r.choice(["", "C1", "C1", "C2"]), costAmount=cost, netPaid=cost)
        if r.random() < 0.03:
            row = dict(date="", payTo="", description="", consignee="", hawbRaw="", jobRaw="", flightNo="",
                       consolNo="", costAmount=None, netPaid=None)
        balance += row["netPaid"] or 0
        row["balanceAmount"] = r.choice([balance] * 12 + [balance + 1, None])
        pays.append(row)
    vous = []
    for i in range(80):
        n = r.choice(nums + ["999999", "888888"])
        h = r.choice([n, n, f"BKKA26{n}", f"bkka26-{n}", f"S2601{n}", "21794247226", f"BKKA26{n}"])
        vous.append(dict(hawbInput=h, consigneeInput=r.choice(cons),
                         costAmountInput=r.choice([200, 321, 400, 521, 150, 721, 200.5, None]),
                         jobInput=r.choice(["", "", "", n, f"SBKKA{n}", "999999", "B01000001"])))
    return pays, vous

def tidy():
    """ชุดที่ถูกต้องเป็นส่วนใหญ่ เพื่อให้ครอบคลุมผล OK / ตรงทั้งหมด / คำแนะนำ HAWB"""
    cons = ["Alpha Demo Co.,Ltd.", "Beta Demo Limited", "Gamma Demo"]
    pays, vous, balance = [], [], 100000
    for i in range(60):
        n, cost, c = f"{200000+i}", [-200, -321, -400, -521][i % 4], cons[i % 3]
        balance += cost
        pays.append(dict(date="01/12/2026", payTo="Demo", description="Customs", consignee=c, hawbRaw="BKKA26" + n,
                         jobRaw="SBKKA" + n, flightNo="", consolNo="", costAmount=cost, netPaid=cost, balanceAmount=balance))
        if i < 50:
            vous.append(dict(hawbInput=n, consigneeInput=c, costAmountInput=-cost, jobInput=n if i % 2 else ""))
    for c, amount in [(cons[2], 321), (cons[2], 999), (cons[0], 200), ("Nobody", 200), ("", 200)]:
        vous.append(dict(hawbInput="777777", consigneeInput=c, costAmountInput=amount, jobInput=""))
    return pays, vous

SETS = {"mixed": data, "tidy": tidy}

def put(ws, cell, value):
    ws[cell] = None if value == "" else value

def build(template, out, name="mixed"):
    wb = openpyxl.load_workbook(template)
    pays, vous = SETS[name]()
    for i, row in enumerate(pays):
        for key, col in PAY_COLS.items():
            put(wb["Payment List"], f"{col}{5+i}", row[key])
    for i, row in enumerate(vous):
        for key, col in VOU_COLS.items():
            put(wb["Voucher Check"], f"{col}{5+i}", row[key])
    for i, (a, b) in enumerate(ALIASES.items()):
        wb["ตั้งค่า"][f"Z{5+i}"], wb["ตั้งค่า"][f"AA{5+i}"] = a, b
    wb.save(out)

def extract(path, out, name="mixed"):
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    pays, vous = SETS[name]()
    def grid(name, first, last):
        return [{c.column_letter: c.value for c in row if hasattr(c, "column_letter")}
                for row in wb[name].iter_rows(min_row=first, max_row=last)]
    def pick(row, cols):
        return {k: ("" if row.get(c) is None else row.get(c)) for k, c in cols.items()}
    p = [pick(r, dict(hawbFormat="N", hawbType="O", jobFormat="P", hawbJobMatch="Q", conflictCheck="R",
                      duplicateCheck="S", amountCheck="T", voucherMatch="U", status="V", balanceCheck="AB", issueText="AE"))
         for r in grid("Payment List", 5, 4 + len(pays))]
    v = []
    for r in grid("Voucher Check", 5, 4 + len(vous)):
        item = pick(r, dict(expandedHawb="E", excelConsignee="F", excelAmount="G", hawbResult="H", consigneeResult="I",
                            costResult="J", summary="K", excelJob="O", jobResult="P", expandedJob="Q", suggestion="T"))
        item["excelAmount"] = None if item["excelAmount"] == "" else item["excelAmount"]
        v.append(item)
    summary = {f"B{i}": wb["สรุปผล"][f"B{i}"].value for i in (4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 24, 25, 26, 27, 28, 29, 30, 32)}
    json.dump(dict(aliases=ALIASES, payments=pays, vouchers=vous, expected=dict(payments=p, vouchers=v, summary=summary)),
              open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

{"build": build, "extract": extract}[sys.argv[1]](*sys.argv[2:])
