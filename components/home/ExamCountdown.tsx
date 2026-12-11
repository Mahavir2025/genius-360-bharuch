"use client";

import { useEffect, useState } from "react";
import { examInfo } from "@/data/exam";
import { postExamInfo } from "@/data/post-exam";
import { getExamLifecycle, getExamUpdateDelay, type ExamLifecycle } from "@/lib/exam-lifecycle";
import PostExamExperience from "./PostExamExperience";

type CountdownValues = {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
};

const countdownUnits: { key: keyof CountdownValues; label: string }[] = [
  { key: "days", label: "Days" },
  { key: "hours", label: "Hours" },
  { key: "minutes", label: "Minutes" },
  { key: "seconds", label: "Seconds" },
];

const targetTime = Date.parse(examInfo.examDate);
const completionTime = Date.parse(postExamInfo.completedAt);
const formattedDate = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Asia/Kolkata",
}).format(targetTime);
const sectionClass = "mx-auto max-w-7xl bg-[#123B8C] px-4 py-6 text-center text-white sm:px-6 sm:py-8 lg:px-8";

function getCountdown(remainingSeconds: number): CountdownValues {
  return {
    days: Math.floor(remainingSeconds / 86_400),
    hours: Math.floor((remainingSeconds % 86_400) / 3_600),
    minutes: Math.floor((remainingSeconds % 3_600) / 60),
    seconds: remainingSeconds % 60,
  };
}

export default function ExamCountdown() {
  const [lifecycle, setLifecycle] = useState<ExamLifecycle | null>(null);

  useEffect(() => {
    let timeout: number | undefined;
    let previous: ExamLifecycle | undefined;

    function syncClock() {
      window.clearTimeout(timeout);
      if (document.hidden) return;

      const now = Date.now();
      const next = getExamLifecycle(now, targetTime, completionTime);
      const previousSeconds = previous?.phase === "UPCOMING" ? previous.remainingSeconds : null;
      if (previous?.phase !== next.phase ||
          (next.phase === "UPCOMING" && previousSeconds !== next.remainingSeconds)) {
        setLifecycle(next);
      }
      previous = next;

      const delay = getExamUpdateDelay(now, targetTime, completionTime);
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

  if (!lifecycle) {
    return (
      <section aria-label="Exam status" className={`${sectionClass} grid min-h-[19rem] place-items-center sm:min-h-[15rem]`}>
        <p className="text-sm font-medium text-blue-100">Checking exam status…</p>
      </section>
    );
  }

  if (lifecycle.phase === "COMPLETED") {
    return <PostExamExperience year={examInfo.examDate.slice(0, 4)} />;
  }

  if (lifecycle.phase === "IN_PROGRESS") {
    return (
      <section aria-labelledby="exam-in-progress-title" className={sectionClass}>
        <h2 id="exam-in-progress-title" className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          It&apos;s Exam Day!
        </h2>
        <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-blue-100 sm:text-base">
          <span className="block">Wishing all our Genius 360° participants the very best.</span>
          <span className="block">Answer keys and further updates will be available after the examination.</span>
        </p>
      </section>
    );
  }

  const countdown = getCountdown(lifecycle.remainingSeconds);

  return (
    <section aria-labelledby="exam-countdown-title" className={sectionClass}>
      <div className="mx-auto flex max-w-3xl flex-col items-center">
        <h2
          id="exam-countdown-title"
          className="text-base font-medium sm:text-lg"
        >
          The Countdown Begins
        </h2>

        <p className="mt-1 text-sm font-light text-blue-100 sm:text-base">
          Get ready. Your challenge begins on
        </p>

        <time
          dateTime={examInfo.examDate}
          className="mt-1 text-xl font-semibold tracking-tight text-red-300 sm:text-2xl"
        >
          {formattedDate}
        </time>

        <div className="mt-4 w-full max-w-2xl">
          <div
            role="timer"
            aria-live="off"
            aria-label="Time remaining until the Genius 360 Scholarship Exam"
            className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3"
          >
            {countdownUnits.map(({ key, label }) => (
              <div
                key={key}
                className="rounded-xl border border-white/20 bg-white/10 px-3 py-3 sm:px-4 sm:py-4"
              >
                <p className="text-2xl font-semibold tabular-nums sm:text-3xl">
                  {countdown[key].toString().padStart(2, "0")}
                </p>
                <p className="mt-1 text-[11px] font-normal uppercase tracking-[0.12em] text-blue-100 sm:text-xs">
                  {label}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
