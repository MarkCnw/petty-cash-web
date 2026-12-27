# Petty Cash Checker

เว็บแอปช่วยตรวจเอกสารเบิกเงินสดย่อย โดยเทียบไฟล์ Excel (Payment List) กับใบกระดาษ (Expenses Voucher) ทีละเลข HAWB
แล้วบอกว่ารายการใดไม่ตรงและต่างกันที่ช่องใด

เว็บที่ใช้งานอยู่: https://petty-cash-web-gules.vercel.app

ทุกอย่างทำงานในเบราว์เซอร์ ไม่มีเซิร์ฟเวอร์เก็บข้อมูล ไฟล์ที่นำเข้าเก็บอยู่ใน IndexedDB ของเครื่องผู้ใช้เท่านั้น

## เริ่มต้นใช้งาน

ต้องมี [Node.js](https://nodejs.org) (พัฒนาและทดสอบบนเวอร์ชัน 24)

```bash
git clone https://github.com/MarkCnw/petty-cash-web.git
cd petty-cash-web
npm install
npm run dev
```

เปิด http://localhost:3000 แล้วลองนำเข้าไฟล์ตัวอย่าง `tests/fixtures/consol-sample.xlsx` (ข้อมูลสมมติ)

ไม่ต้องตั้งค่า environment variable ใด ๆ

## คำสั่งที่ใช้บ่อย

| คำสั่ง | ใช้ทำอะไร |
| --- | --- |
| `npm run dev` | เปิดเว็บในเครื่องระหว่างพัฒนา |
| `npm test` | รันชุดทดสอบทั้งหมด |
| `npm run typecheck` | ตรวจชนิดข้อมูล TypeScript |
| `npm run lint` | ตรวจรูปแบบโค้ด |
| `npm run build` | สร้างเว็บสำหรับใช้งานจริง |

ก่อนส่งโค้ดทุกครั้ง ให้รัน `npm test` และ `npm run build` ให้ผ่าน

## หน้าจอ

| เมนู | หน้าที่ |
| --- | --- |
| Dashboard | สรุปผลของงวด |
| Payment List | นำเข้าไฟล์ Excel และดูผลตรวจทุกแถว |
| Voucher Check | เทียบใบกระดาษกับไฟล์ |
| Error Log | บันทึกข้อผิดพลาดและคัดลอกข้อความแจ้งแก้ไข |
| Settings | แก้เกณฑ์การตรวจ สำรองข้อมูล และเริ่มงวดใหม่ |

## โครงสร้างโค้ด

```
src/app/         หน้าเว็บแต่ละเมนู (Next.js App Router)
src/components/  ส่วนประกอบของหน้าจอ
src/lib/         กฎการตรวจและการอ่านไฟล์ (ไม่ผูกกับหน้าจอ)
src/store/       ข้อมูลของแอปและการบันทึกลง IndexedDB
tests/           ชุดทดสอบ
scripts/         สคริปต์ Python สำหรับสร้างข้อมูลทดสอบจากแม่แบบ Excel
public/templates/  แม่แบบ Excel ที่ใช้อ้างอิงกฎการตรวจ
```

ไฟล์ที่ควรอ่านก่อนเมื่อจะแก้กฎ:

- `src/lib/importer.ts` อ่านไฟล์ Excel และหาหัวตาราง
- `src/lib/validator.ts` กฎการตรวจหลัก ยึดตามสูตรในแม่แบบ Excel
- `src/lib/extra-checks.ts` กฎที่เพิ่มจากการใช้งาน
- `src/lib/charges.ts` หมวดค่าใช้จ่ายและการรวมยอด
- `src/store/usePettyCashStore.ts` สถานะของแอปทั้งหมด

`tests/excel-golden.test.ts` เทียบผลของเว็บกับผลที่ Excel คำนวณไว้ ถ้าแก้กฎแล้วเทสต์นี้ไม่ผ่าน แปลว่าผลต่างจากแม่แบบ

## ข้อควรระวัง

- repo นี้เป็นสาธารณะ ห้ามใส่ไฟล์งานจริง ชื่อลูกค้า เลข HAWB จริง หรือชื่อพนักงาน ใช้ข้อมูลสมมติในเทสต์เท่านั้น
- หัวข้อการดีพลอยใน `AGENTS.md` ใช้ได้เฉพาะเจ้าของโปรเจคที่มีสิทธิ์ใน Vercel คนอื่นให้ส่งเป็น Pull Request
