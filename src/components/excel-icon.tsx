import type { SVGProps } from "react";

/** ไอคอนไฟล์ Excel: กระดาษตาราง + ป้ายเขียวตัว X */
export function ExcelIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} fill="none" aria-hidden="true" {...props}>
      <path d="M7 2.5h9l4.5 4.5v13a1.5 1.5 0 0 1-1.500 1.500H7A1.500 1.500 0 0 1 5.500 20V4A1.500 1.500 0 0 1 7 2.500Z" fill="#fff" stroke="#107c41" strokeWidth="1.5" />
      <path d="M15.5 3v4.500H20M13 11.500h5M13 14.500h5M13 17.500h5" stroke="#107c41" strokeWidth="1.3" />
      <rect x="1.500" y="8" width="11" height="11" rx="2" fill="#107c41" />
      <path d="m4.500 10.800 5 5.400m0-5.400-5 5.400" stroke="#fff" strokeWidth="1.800" strokeLinecap="round" />
    </svg>
  );
}
