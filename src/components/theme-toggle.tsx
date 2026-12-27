"use client";

import { MoonIcon as Moon, SunIcon as Sun } from "@phosphor-icons/react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";

/** ไอคอนสลับด้วย CSS (class dark) จึงไม่เกิด hydration mismatch */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button variant="outline" size="icon" aria-label="สลับธีมสว่าง/มืด" title="สลับธีมสว่าง/มืด"
      onClick={() => setTheme(resolvedTheme === "light" ? "dark" : "light")}>
      <Sun className="hidden dark:block" />
      <Moon className="dark:hidden" />
    </Button>
  );
}
