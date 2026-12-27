"use client";

import {
  createPaginatedRowModel,
  createSortedRowModel,
  rowPaginationFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_text,
  tableFeatures,
  useTable,
  type ColumnDef,
  type PaginationState,
  type RowData,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDownIcon as ArrowDown, ArrowUpIcon as ArrowUp, CaretLeftIcon as ChevronLeft, CaretRightIcon as ChevronRight, CaretUpDownIcon as ChevronsUpDown } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** ฟีเจอร์ตาราง: เรียงลำดับ + แบ่งหน้า (ค้นหา/กรองทำก่อนส่ง data เข้ามา) */
export const tableFeaturesSet = tableFeatures({
  rowSortingFeature,
  rowPaginationFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic, text: sortFn_text },
});
export type Features = typeof tableFeaturesSet;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Columns<T extends RowData> = ColumnDef<Features, T, any>[];
export type Align = "left" | "right" | "center";

const ALIGN: Record<Align, string> = { left: "text-left", right: "text-right", center: "text-center" };
const JUSTIFY: Record<Align, string> = { left: "justify-start", right: "justify-end", center: "justify-center" };

/**
 * ตารางมาตรฐาน: ไม่มีเส้นแนวตั้ง เส้นแนวนอนบาง แถวสูง 44px หัวตารางติดด้านบน
 * align: จัดแนวต่อคอลัมน์ (ยอดเงินชิดขวา / สถานะกึ่งกลาง / ข้อความชิดซ้าย)
 */
export function DataTable<T extends RowData>({
  columns,
  data,
  align = {},
  pageSize = 50,
  empty,
  rowClassName,
  maxHeight = "max-h-[calc(100vh-300px)]",
  stickyRight,
}: {
  columns: Columns<T>;
  data: T[];
  align?: Record<string, Align>;
  pageSize?: number;
  empty: ReactNode;
  rowClassName?: (row: T) => string | undefined;
  maxHeight?: string;
  /** id คอลัมน์ขวาสุดที่ล็อกไว้เมื่อจอแคบกว่า 1440px (ไม่ให้ปุ่มหลุดจอ) */
  stickyRight?: string;
}) {
  const stick = (id: string) =>
    id === stickyRight
      ? "max-[1440px]:sticky max-[1440px]:right-0 max-[1440px]:z-[1] max-[1440px]:bg-card max-[1440px]:shadow-[-8px_0_8px_-8px_rgb(0_0_0/0.25)]"
      : undefined;
  const [sorting, setSorting] = useState<SortingState>([]);
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize });
  const table = useTable({
    features: tableFeaturesSet,
    columns,
    data,
    state: { sorting, pagination },
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
  });
  const rows = table.getRowModel().rows;
  const pageCount = table.getPageCount();
  const total = data.length;
  const from = total ? pagination.pageIndex * pagination.pageSize + 1 : 0;
  const to = Math.min(total, (pagination.pageIndex + 1) * pagination.pageSize);

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className={cn("overflow-auto", maxHeight)}>
        <table className="w-full caption-bottom border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-card">
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id} className="border-b border-border">
                {group.headers.map((header) => {
                  const a = align[header.column.id] ?? "left";
                  const sorted = header.column.getIsSorted();
                  const label = header.isPlaceholder ? null : <table.FlexRender header={header} />;
                  return (
                    <th key={header.id} scope="col" className={cn("h-10 px-2.5 text-xs font-medium whitespace-nowrap text-muted-foreground", ALIGN[a], stick(header.column.id), stick(header.column.id) && "max-[1440px]:z-[2]")}
                      aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}>
                      {header.column.getCanSort() ? (
                        <button type="button" onClick={header.column.getToggleSortingHandler()}
                          className={cn("inline-flex w-full items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring", JUSTIFY[a])}>
                          {label}
                          {sorted === "asc" ? <ArrowUp className="size-3" /> : sorted === "desc" ? <ArrowDown className="size-3" /> : <ChevronsUpDown className="size-3 opacity-40" />}
                        </button>
                      ) : label}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.length ? rows.map((row) => (
              <tr key={row.id} className={cn("border-b border-border/70 transition-colors last:border-0 hover:bg-muted/70", rowClassName?.(row.original))}>
                {row.getAllCells().map((cell) => (
                  <td key={cell.id} className={cn("h-11 px-2.5 py-2 align-middle", ALIGN[align[cell.column.id] ?? "left"], stick(cell.column.id))}>
                    <table.FlexRender cell={cell} />
                  </td>
                ))}
              </tr>
            )) : (
              <tr>
                <td colSpan={columns.length} className="py-14 text-center text-sm text-muted-foreground">{empty}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {pageCount > 1 && (
        <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2 text-xs text-muted-foreground">
          <span className="tabular-nums">แสดง {from.toLocaleString()}–{to.toLocaleString()} จาก {total.toLocaleString()} แถว</span>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon-sm" aria-label="หน้าก่อนหน้า" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}><ChevronLeft /></Button>
            <span className="px-1 tabular-nums">หน้า {pagination.pageIndex + 1} / {pageCount}</span>
            <Button variant="ghost" size="icon-sm" aria-label="หน้าถัดไป" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}><ChevronRight /></Button>
          </div>
        </div>
      )}
    </div>
  );
}
