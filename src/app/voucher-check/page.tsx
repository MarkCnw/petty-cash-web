import type { Metadata } from "next";
import { VoucherCheckView } from "@/components/voucher-check-view";

export const metadata: Metadata = { title: "Voucher Check" };

export default function Page() {
  return <VoucherCheckView />;
}
