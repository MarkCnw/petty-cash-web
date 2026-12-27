<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Deploy ทุกครั้งที่แก้เว็บ (คำสั่งจากเจ้าของโปรเจค)

ทุกครั้งที่แก้โค้ดเว็บนี้ ต้องดีพลอยขึ้นเว็บจริง (Production) ทันที **ไม่ต้องถามก่อน** และไม่ต้องถามว่าจะ Preview หรือ Production

1. รัน `npm test` และ `npm run build` ให้ผ่าน
2. ดีพลอย: `npx vercel@latest deploy --prod --yes --scope markcnws-projects`
3. เปิด https://petty-cash-web-gules.vercel.app เช็คว่าเวอร์ชันใหม่ขึ้นแล้ว

ทีม Vercel: markcnws-projects • โปรเจค: petty-cash-web
