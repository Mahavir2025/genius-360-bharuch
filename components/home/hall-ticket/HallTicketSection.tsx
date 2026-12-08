import { CalendarDays, Ticket } from "lucide-react";
import { examInfo } from "@/data/exam";
import HallTicketFlow from "./HallTicketFlow";

export default function HallTicketSection() {
  const examDate = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date(examInfo.examDate));

  return (
    <section
      id="hall-ticket"
      aria-labelledby="hall-ticket-title"
      tabIndex={-1}
      className="scroll-mt-20 border-b border-blue-100 bg-[#F4F7FC] px-5 py-10 sm:px-6 sm:py-14 lg:px-8"
    >
      <div className="mx-auto max-w-6xl">
        <header className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-red-100 bg-red-50 px-3 py-1.5 text-xs font-bold tracking-[0.12em] text-red-700 uppercase">
              <Ticket size={15} aria-hidden="true" />
              Examination Portal
            </p>
            <h2
              id="hall-ticket-title"
              className="mt-3 text-3xl leading-tight font-extrabold tracking-tight text-slate-950 sm:text-4xl lg:text-5xl"
            >
              Download Your <span className="text-blue-700">Hall Ticket</span>
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-600 sm:text-base">
              Find the student’s registration, then preview or download their Genius 360° hall ticket.
            </p>
          </div>

          <div className="inline-flex w-fit shrink-0 items-center gap-3 rounded-xl border border-blue-100 bg-white px-3.5 py-2.5 sm:px-4">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700">
              <CalendarDays size={18} aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-medium text-slate-600">Exam date</p>
              <time dateTime={examInfo.examDate} className="text-sm font-bold text-[#0B2F6B]">
                {examDate}
              </time>
            </div>
          </div>
        </header>

        <HallTicketFlow examDate={examDate} />
      </div>
    </section>
  );
}
