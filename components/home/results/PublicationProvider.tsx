"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Publication } from "@/lib/results/contracts";
import { provisionalNoticeEndsAt } from "@/lib/results/display";

type PublicationDisplay = Publication & { provisional: boolean };
const PublicationContext = createContext<PublicationDisplay | null>(null);

export const useResultPublication = () => useContext(PublicationContext);

export default function PublicationProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<PublicationDisplay | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let noticeTimer: ReturnType<typeof setTimeout>;
    async function update() {
      let seconds = 60;
      try {
        const response = await fetch("/api/results/status", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw Error();
        const value: Publication = await response.json();
        seconds = Math.min(value.refreshIn ?? 60, 60);
        if (controller.signal.aborted) return;
        const serverTime = Date.parse(response.headers.get("Date") ?? "");
        const remaining = Date.parse(provisionalNoticeEndsAt) - (Number.isFinite(serverTime) ? serverTime : Date.now());
        const provisional = value.open && remaining > 0;
        clearTimeout(noticeTimer);
        setStatus({ ...value, provisional });
        if (provisional && remaining <= seconds * 1000) {
          noticeTimer = setTimeout(() => {
            setStatus((current) => current?.provisional ? { ...current, provisional: false } : current);
          }, remaining);
        }
      } catch {
        if (!controller.signal.aborted) {
          clearTimeout(noticeTimer);
          setStatus({ open: false, provisional: false });
        }
      }
      if (!controller.signal.aborted) timer = setTimeout(update, seconds * 1000);
    }
    void update();
    return () => {
      controller.abort();
      clearTimeout(timer);
      clearTimeout(noticeTimer);
    };
  }, []);
  return <PublicationContext.Provider value={status}>{children}</PublicationContext.Provider>;
}
