"use client";

import { Check, Info } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { hallTicketClient } from "@/lib/hall-ticket/client";
import type { HallTicketMode, SearchMatch } from "@/lib/hall-ticket/contracts";
import HallTicketPreview from "./HallTicketPreview";
import HallTicketSearch from "./HallTicketSearch";
import { focusClass } from "./styles";

const steps = [
  { label: "Find Student", heading: "Find a student" },
  { label: "Hall Ticket", heading: "Hall Ticket" },
];

export default function HallTicketFlow({ examDate }: { examDate: string }) {
  const [student, setStudent] = useState<SearchMatch | null>(null);
  const [mode, setMode] = useState<HallTicketMode | null>(null);
  const [searchVersion, setSearchVersion] = useState(0);
  const currentStep = student ? 1 : 0;
  const previousStep = useRef(currentStep);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const selectedButton = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const request = new AbortController();
    hallTicketClient.mode(request.signal).then((result) => {
      if (!request.signal.aborted) setMode(result.mode);
    }).catch(() => {
      // The mode only controls demo copy. Search and filters report their own errors.
    });
    return () => request.abort();
  }, []);

  useEffect(() => {
    if (previousStep.current === currentStep) return;
    previousStep.current = currentStep;
    const target = currentStep === 0 ? (selectedButton.current ?? headingRef.current) : headingRef.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [currentStep]);

  function selectStudent(student: SearchMatch, button: HTMLButtonElement) {
    selectedButton.current = button;
    setStudent(student);
  }

  function resetSearch() {
    selectedButton.current = null;
    setSearchVersion((version) => version + 1);
    setStudent(null);
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-sm">
      <div className="bg-[#123B8C] px-3 py-3 text-white sm:px-6">
        <ol aria-label="Hall ticket progress" className="mx-auto grid max-w-4xl grid-cols-2 gap-2 sm:gap-4">
          {steps.map(({ label }, index) => {
            const current = index === currentStep;
            const complete = index < currentStep;
            return (
              <li key={label} aria-current={current ? "step" : undefined}
                className={`flex min-w-0 items-center justify-center gap-1.5 rounded-xl px-1 py-1.5 text-center text-xs font-semibold sm:gap-3 sm:text-sm ${current ? "bg-white/15 text-white" : "text-blue-100"}`}>
                <span aria-hidden="true" className={`grid size-7 shrink-0 place-items-center rounded-full border text-xs font-bold sm:size-8 ${current ? "border-white bg-white text-blue-800" : "border-blue-300/60 bg-white/10"}`}>
                  {complete ? <Check size={15} /> : index + 1}
                </span>
                <span>{label}{complete && <span className="sr-only">, completed</span>}</span>
              </li>
            );
          })}
        </ol>
        {mode === "mock" && (
          <div className="mx-auto mt-3 flex max-w-4xl items-start gap-2 border-t border-white/25 pt-3 text-xs leading-5 text-blue-100 sm:text-sm">
            <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <p><strong className="font-semibold text-white">Demo portal.</strong> Uses fictional student records.</p>
          </div>
        )}
      </div>

      <div className="mx-auto max-w-[59rem] min-w-0 p-4 sm:p-6 lg:p-8">
        <h3 ref={headingRef} tabIndex={-1}
          className={`w-fit scroll-mt-24 rounded-sm text-xl font-bold tracking-tight text-slate-950 sm:text-2xl ${focusClass}`}>
          {steps[currentStep].heading}
        </h3>
        <div hidden={!!student}>
          <HallTicketSearch key={searchVersion} isDemo={mode === "mock"} onSelect={selectStudent} />
        </div>
        {student && (
          <HallTicketPreview key={student.studentRef} student={student} examDate={examDate} onReset={resetSearch}
            onChangeStudent={() => setStudent(null)} />
        )}
      </div>
    </div>
  );
}
