import type { Metadata } from "next";
import { PaymentListView } from "@/components/payment-list-view";

export const metadata: Metadata = { title: "Payment List" };

export default function Page() {
  return <PaymentListView />;
}
