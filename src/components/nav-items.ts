import type { ComponentType, SVGProps } from "react";
import { ExcelIcon } from "@/components/excel-icon";
import { TaskView as ClipboardCheck, Dashboard as LayoutDashboard, DocumentTasks as NotebookPen, Settings } from "@carbon/icons-react";

export interface NavItem {
  href: string;
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
}

/** เมนูหลัก */
export const NAV: readonly NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/payment-list", label: "Payment List", icon: ExcelIcon },
  { href: "/voucher-check", label: "Voucher Check", icon: NotebookPen },
  { href: "/error-log", label: "Error Log", icon: ClipboardCheck },
  { href: "/settings", label: "Settings", icon: Settings },
];
