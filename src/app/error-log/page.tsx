import type { Metadata } from "next";
import { ErrorLogView } from "@/components/error-log-view";

export const metadata: Metadata = { title: "Error Log" };

export default function Page() {
  return <ErrorLogView />;
}
