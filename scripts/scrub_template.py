"""ล้างรายชื่อลูกค้า (ตั้งค่า!L5:L304) และชื่อผู้จัดทำใบ (ตั้งค่า!P5:P34) ในสำเนาแม่แบบที่ขึ้นเว็บ
แก้ที่ XML ของชีตเท่านั้น ไฟล์อื่น (กราฟ, drawings, styles) คงเดิมทุกไบต์ — ห้ามใช้ openpyxl เซฟ เพราะกราฟหาย
ใช้: python3 scrub_template.py <ต้นฉบับ.xlsx> <ออก.xlsx>"""
import re, sys, zipfile

src, out = sys.argv[1], sys.argv[2]
SHEET = "xl/worksheets/sheet7.xml"  # ชีต ตั้งค่า
TARGETS = [("L", 5, 304), ("P", 5, 34)]

def blank(match):
    col, row = match.group(2), int(match.group(3))
    if not any(col == c and a <= row <= b for c, a, b in TARGETS):
        return match.group(0)
    if "<f" in (match.group(5) or ""):
        raise SystemExit(f"{col}{row} เป็นสูตร ไม่แตะ")
    style = re.search(r'\ss="\d+"', match.group(1))
    return f'<c r="{col}{row}"{style.group(0) if style else ""}/>'

with zipfile.ZipFile(src) as zin, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
    for item in zin.infolist():
        data = zin.read(item.filename)
        if item.filename == SHEET:
            xml = data.decode("utf-8")
            new, n = re.subn(r'<c\b((?=[^>]*\br="([A-Z]+)(\d+)")[^>]*?)(/>|>([\s\S]*?)</c>)', blank, xml)
            assert "ตั้งค่า" in zin.read("xl/workbook.xml").decode() and new != xml
            data = new.encode("utf-8")
        zout.writestr(item, data)
print("done")
