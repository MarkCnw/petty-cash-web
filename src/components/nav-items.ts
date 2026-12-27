import { ClipboardCheck, FileSpreadsheet, LayoutDashboard, NotebookPen, Settings, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

/** เมนูหลัก */
export const NAV: readonly NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/payment-list", label: "Payment List", icon: FileSpreadsheet },
  { href: "/voucher-check", label: "Voucher Check", icon: ClipboardCheck },
  { href: "/error-log", label: "Error Log", icon: NotebookPen },
  { href: "/settings", label: "Settings", icon: Settings },
];
