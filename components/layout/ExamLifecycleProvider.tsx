"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { examInfo } from "@/data/exam";
import { postExamInfo } from "@/data/post-exam";
import { getExamLifecycle, getExamUpdateDelay, type ExamLifecycle } from "@/lib/exam-lifecycle";

const countdownTarget = Date.parse(examInfo.examDate);
const publicationTime = Date.parse(postExamInfo.publishedAt);
const LifecycleContext = createContext<ExamLifecycle | null>(null);
const PhaseContext = createContext<ExamLifecycle["phase"] | null>(null);

export function useExamLifecycle() {
  return useContext(LifecycleContext);
}

export function useExamPhase() {
  return useContext(PhaseContext);
}

export default function ExamLifecycleProvider({ children }: { children: ReactNode }) {
  const [lifecycle, setLifecycle] = useState<ExamLifecycle | null>(null);

  useEffect(() => {
    let timeout: number | undefined;

    function syncClock() {
      window.clearTimeout(timeout);
      if (document.hidden) return;

      const now = Date.now();
      const next = getExamLifecycle(now, countdownTarget, publicationTime);
      setLifecycle((previous) =>
        previous?.phase === next.phase &&
        (previous.phase !== "UPCOMING" || (next.phase === "UPCOMING" && previous.remainingSeconds === next.remainingSeconds))
          ? previous
          : next,
      );

      const delay = getExamUpdateDelay(now, countdownTarget, publicationTime);
      if (delay !== null) timeout = window.setTimeout(syncClock, delay);
    }

    document.addEventListener("visibilitychange", syncClock);
    window.addEventListener("pageshow", syncClock);
    window.addEventListener("focus", syncClock);
    syncClock();

    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", syncClock);
      window.removeEventListener("pageshow", syncClock);
      window.removeEventListener("focus", syncClock);
    };
  }, []);

  return (
    <LifecycleContext.Provider value={lifecycle}>
      <PhaseContext.Provider value={lifecycle?.phase ?? null}>{children}</PhaseContext.Provider>
    </LifecycleContext.Provider>
  );
}
