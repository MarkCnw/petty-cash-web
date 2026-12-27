import { TaskView as ClipboardCheck, DataTable as FileSpreadsheet, Dashboard as LayoutDashboard, DocumentTasks as NotebookPen, Settings, type CarbonIconType as Icon } from "@carbon/icons-react";

export interface NavItem {
  href: string;
  label: string;
  icon: Icon;
}

/** เมนูหลัก */
export const NAV: readonly NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/payment-list", label: "Payment List", icon: FileSpreadsheet },
  { href: "/voucher-check", label: "Voucher Check", icon: ClipboardCheck },
  { href: "/error-log", label: "Error Log", icon: NotebookPen },
  { href: "/settings", label: "Settings", icon: Settings },
];
