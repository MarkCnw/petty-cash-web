"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useConsolImport, type LoadedFile } from "@/components/file-drop";
import { ImportFilterDialog } from "@/components/import-filter-dialog";
import { NewPeriodDialog } from "@/components/new-period-dialog";
import { usePettyCashStore } from "@/store/usePettyCashStore";

/** หน้าที่กด Ctrl+V เพื่อวางตารางจาก Excel ได้ */
const PASTE_PAGES = new Set(["/", "/payment-list"]);
const CLIPBOARD_BLOCKED = "กด Ctrl+V (หรือ ⌘+V) บนคีย์บอร์ดเพื่อวางตารางจาก Excel ได้เลย";

type ImportApi = ReturnType<typeof useConsolImport> & {
  /** ไฟล์/ข้อความล่าสุด (ไว้เลือกชีตหรือเปลี่ยนงวดโดยไม่ต้องนำเข้าใหม่) */
  file: LoadedFile | null;
  pasteText: (text: string) => Promise<boolean>;
  pasteFromClipboard: () => Promise<void>;
};

const ImportContext = createContext<ImportApi | null>(null);

export function useImport() {
  const api = useContext(ImportContext);
  if (!api) throw new Error("useImport ต้องอยู่ใน ImportProvider");
  return api;
}

/** โฟกัสอยู่ในช่องกรอก → ให้ Ctrl+V ทำงานตามปกติ */
function typingTarget(el: Element | null) {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.closest("[contenteditable=''],[contenteditable='true']") !== null;
}

const modalOpen = () => document.querySelector("[role='dialog'],[role='alertdialog']") !== null;

/**
 * นำเข้าไฟล์ / วางจาก Excel ใช้ร่วมกันทุกหน้า: หน้าต่างเลือกงวดอยู่ที่นี่จึงเปิดค้างได้ระหว่างสลับหน้า
 */
export function ImportProvider({ children }: { children: ReactNode }) {
  const [file, setFile] = useState<LoadedFile | null>(null);
  const api = useConsolImport(setFile);
  const pathname = usePathname();
  const router = useRouter();
  const hydrated = usePettyCashStore((s) => s.hydrated);

  async function pasteText(text: string) {
    const ok = await api.importText(text);
    if (ok && pathname !== "/payment-list") router.push("/payment-list");
    return ok;
  }

  async function pasteFromClipboard() {
    let text: string;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      toast(CLIPBOARD_BLOCKED);
      return;
    }
    await pasteText(text);
  }

  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    if (!hydrated || api.busy || !PASTE_PAGES.has(pathname)) return;
    if (typingTarget(document.activeElement) || typingTarget(event.target as Element | null) || modalOpen()) return;
    const text = event.clipboardData?.getData("text/plain") ?? "";
    event.preventDefault();
    void pasteText(text);
  });

  useEffect(() => {
    const listener = (event: ClipboardEvent) => onPaste(event);
    document.addEventListener("paste", listener);
    return () => document.removeEventListener("paste", listener);
  }, []);

  return (
    <ImportContext.Provider value={{ ...api, file, pasteText, pasteFromClipboard }}>
      {children}
      <ImportFilterDialog pending={api.pending} onConfirm={api.confirm} onCancel={api.cancel} />
      <NewPeriodDialog ask={api.newPeriod} onStartNew={() => api.answerNewPeriod(true)} onKeep={() => api.answerNewPeriod(false)} onCancel={api.cancelNewPeriod} />
    </ImportContext.Provider>
  );
}
