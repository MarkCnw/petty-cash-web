import { ClipboardCheck, FileSpreadsheet, LayoutDashboard, NotebookPen, Settings, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** กล่องไอคอนสีอ่อน (เมนูที่ไม่ได้เลือก) */
  tint: string;
  /** กล่องไอคอนสีเต็ม (เมนูที่เลือก + หัวหน้า) */
  solid: string;
}

/** เมนูหลัก + สีประจำหน้า — ไอคอนในแถบเมนูกับหัวแต่ละหน้าใช้ชุดเดียวกัน */
export const NAV: readonly NavItem[] = [
  {
    href: "/", label: "Dashboard", icon: LayoutDashboard,
    tint: "bg-blue-500/10 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400",
    solid: "bg-blue-600 text-white shadow-sm shadow-blue-600/30",
  },
  {
    href: "/payment-list", label: "Payment List", icon: FileSpreadsheet,
    tint: "bg-amber-500/10 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400",
    solid: "bg-amber-500 text-white shadow-sm shadow-amber-500/30",
  },
  {
    href: "/voucher-check", label: "Voucher Check", icon: ClipboardCheck,
    tint: "bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400",
    solid: "bg-emerald-600 text-white shadow-sm shadow-emerald-600/30",
  },
  {
    href: "/error-log", label: "Error Log", icon: NotebookPen,
    tint: "bg-rose-500/10 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400",
    solid: "bg-rose-600 text-white shadow-sm shadow-rose-600/30",
  },
  {
    href: "/settings", label: "Settings", icon: Settings,
    tint: "bg-slate-500/10 text-slate-600 dark:bg-zinc-500/20 dark:text-zinc-300",
    solid: "bg-slate-700 text-white shadow-sm shadow-slate-700/30 dark:bg-zinc-600",
  },
];
