"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Publication } from "@/lib/results/contracts";

const PublicationContext = createContext<Publication | null>(null);

export const useResultPublication = () => useContext(PublicationContext);

export default function PublicationProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Publication | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function update() {
      let seconds = 60;
      try {
        const response = await fetch("/api/results/status", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw Error();
        const value: Publication = await response.json();
        seconds = Math.min(value.refreshIn ?? 60, 60);
        if (controller.signal.aborted) return;
        setStatus(value);
      } catch {
        if (!controller.signal.aborted) {
          setStatus({ open: false });
        }
      }
      if (!controller.signal.aborted) timer = setTimeout(update, seconds * 1000);
    }
    void update();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, []);
  return <PublicationContext.Provider value={status}>{children}</PublicationContext.Provider>;
}
