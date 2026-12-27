import type { Metadata } from "next";
import { IBM_Plex_Sans_Thai } from "next/font/google";
import { AppShell } from "@/components/app-shell";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

// ฟอนต์ถูกดาวน์โหลดตอน build แล้วเสิร์ฟจากแอปเอง (ไม่เรียก Google ตอนใช้งาน)
const plexThai = IBM_Plex_Sans_Thai({
  subsets: ["thai", "latin"], weight: ["400", "500", "600", "700"], variable: "--font-plex-thai", display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Petty Cash Checker", template: "%s · Petty Cash Checker" },
  description: "ตรวจ Petty Cash Payment List เทียบใบ Expenses Voucher",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th" suppressHydrationWarning className={`${plexThai.variable} h-full antialiased`}>
      <body className="min-h-full">
        <ThemeProvider>
          <AppShell>{children}</AppShell>
          <Toaster position="bottom-right" />
        </ThemeProvider>
      </body>
    </html>
  );
}
