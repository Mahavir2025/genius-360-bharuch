import { CalendarDays, Download, ExternalLink, FileText, LoaderCircle, Ticket as TicketIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { examInfo } from "@/data/exam";
import { errorMessage, hallTicketClient, HallTicketError } from "@/lib/hall-ticket/client";
import type { SearchMatch, Ticket } from "@/lib/hall-ticket/contracts";
import HallTicketPrintNotice from "./HallTicketPrintNotice";
import HallTicketTraffic from "./HallTicketTraffic";
import { focusClass, gujaratiClass, secondaryButtonClass } from "./styles";

type Props = {
  student: SearchMatch;
  examDate: string;
  onReset: () => void;
  onChangeStudent: () => void;
};

type LookupResult = { ticket: Ticket } | { message: string; retry: boolean } | { retryAt: number };

const downloadClass =
  "inline-flex min-h-18 w-full items-center justify-center gap-3 rounded-xl border border-red-800 bg-red-700 px-5 py-3 text-center text-white shadow-md shadow-red-950/20 hover:bg-red-800 active:bg-red-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:cursor-not-allowed disabled:border-red-200 disabled:bg-red-50 disabled:text-red-800 disabled:shadow-none motion-safe:transition-colors";

function DownloadLabel() {
  return (
    <>
      <Download size={27} strokeWidth={2.4} className="shrink-0" aria-hidden="true" />
      <span className="min-w-0">
        <span className="block text-base leading-snug font-extrabold sm:text-lg">Download Hall Ticket</span>
        <span lang="gu" className={`mt-0.5 block text-sm leading-relaxed font-semibold ${gujaratiClass}`}>હોલ ટિકિટ ડાઉનલોડ કરો</span>
      </span>
    </>
  );
}

export default function HallTicketPreview({ student, examDate, onReset, onChangeStudent }: Props) {
  const [result, setResult] = useState<LookupResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [showPdf, setShowPdf] = useState(false);
  const { studentRef } = student;

  useEffect(() => {
    const request = new AbortController();
    queueMicrotask(() => {
      // A canceled effect, including React's development replay, must not use a slot.
      if (request.signal.aborted) return;
      hallTicketClient.ticket(studentRef, request.signal).then((ticket) => {
        if (!request.signal.aborted) setResult({ ticket });
      }).catch((error: unknown) => {
        if (request.signal.aborted) return;
        if (error instanceof HallTicketError && error.code === "TOO_MANY_REQUESTS") {
          setResult({ retryAt: Date.now() + (error.retryAfterSeconds ?? 300) * 1000 });
        } else {
          const retry = !(error instanceof HallTicketError && error.code === "TICKET_UNAVAILABLE");
          setResult({ message: errorMessage(error), retry });
        }
      });
    });
    return () => request.abort();
  }, [attempt, studentRef]);

  function retryLookup() {
    setResult(null);
    setAttempt((value) => value + 1);
  }

  if (!result || !("ticket" in result)) {
    return (
      <div className="mt-4 space-y-3">
        <p className="break-words text-sm font-semibold text-slate-900">{student.name}</p>
        {result && "retryAt" in result ? (
          <HallTicketTraffic retryAt={result.retryAt} onRetry={retryLookup} onChangeStudent={onChangeStudent} />
        ) : (
          <>
            {result ? <p role="alert" className="text-sm text-red-700">{result.message}</p> : (
              <p role="status" className="flex items-center gap-2 text-sm text-slate-600">
                <LoaderCircle size={18} aria-hidden="true" className="motion-safe:animate-spin" /> Looking up the hall ticket…
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="button" className={secondaryButtonClass} onClick={onChangeStudent}>Change Student</button>
              {result?.retry && <button type="button" className={secondaryButtonClass} onClick={retryLookup}>Try again</button>}
            </div>
          </>
        )}
      </div>
    );
  }

  const { details, pdf } = result.ticket;
  const studentDetails = [
    { label: "Seat number", value: details.seatNumber },
    { label: "Exam centre", value: details.examCentre },
    { label: "Standard", value: details.standard },
    { label: "Medium", value: details.medium },
    { label: "Teaching centre", value: details.centre },
    { label: "Exam room", value: details.examRoom },
  ].filter(({ value }) => value);

  return (
    <>
      <p role="status" className="mt-2 text-sm font-semibold text-emerald-800">{pdf ? "Hall ticket ready" : "Sample hall ticket ready"}</p>

      <article aria-label={pdf ? "Hall ticket details" : "Sample Genius 360° hall ticket"} className="mt-4 overflow-hidden rounded-xl border border-blue-200">
        <header className="flex flex-wrap items-center justify-between gap-2 bg-[#0B2F6B] px-4 py-3.5 text-white sm:px-5">
          <div>
            <p className="text-lg font-extrabold tracking-tight">GENIUS <span className="text-red-300">360°</span></p>
            <p className="text-xs font-semibold text-blue-100">Bharuch Scholarship Examination</p>
          </div>
          <TicketIcon size={24} className="hidden shrink-0 text-blue-100 sm:block" aria-hidden="true" />
        </header>

        {!pdf && <p className="border-b border-red-100 bg-red-50 px-4 py-2 text-xs font-bold tracking-wide text-red-800 sm:px-5">
          SAMPLE — NOT VALID FOR ENTRY
        </p>}

        <dl className="grid grid-cols-[0.9fr_1.1fr] gap-x-2 gap-y-3 px-4 py-4 sm:grid-cols-2 sm:gap-x-6 sm:px-5">
          <div className="col-span-2">
            <dt className="text-xs font-medium text-slate-600">Student name</dt>
            <dd className="mt-0.5 break-words text-lg font-bold text-slate-950">{details.name}</dd>
          </div>
          {studentDetails.map(({ label, value }) => (
            <div key={label} className="min-w-0 break-words">
              <dt className="text-xs font-medium text-slate-600">{label}</dt>
              <dd className="mt-0.5 text-sm font-semibold text-slate-950">{value}</dd>
            </div>
          ))}
        </dl>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-dashed border-blue-200 bg-blue-50 px-4 py-3 text-xs font-semibold text-blue-950 sm:px-5 sm:text-sm">
          <span className="inline-flex items-center gap-2">
            <CalendarDays size={16} aria-hidden="true" />
            <time dateTime={examInfo.examDate}>{examDate}</time>
          </span>
          <span>{examInfo.examPattern.duration} · {examInfo.examPattern.mode}</span>
        </div>
      </article>

      {pdf ? (
        <>
          <div className="mt-4 grid gap-2.5 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <a href={pdf.download} target="_blank" rel="noopener noreferrer" className={downloadClass}><DownloadLabel /></a>
            <button type="button" aria-expanded={showPdf} aria-controls="hall-ticket-pdf-preview"
              className={`${secondaryButtonClass} min-h-16 w-full px-5`} onClick={() => setShowPdf((visible) => !visible)}>
              <FileText size={21} className="shrink-0" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-base leading-snug font-bold">{showPdf ? "Hide PDF Preview" : "Preview Hall Ticket"}</span>
                <span lang="gu" className={`mt-0.5 block text-sm leading-relaxed ${gujaratiClass}`}>
                  {showPdf ? "હોલ ટિકિટનું પૂર્વદર્શન છુપાવો" : "હોલ ટિકિટ જુઓ"}
                </span>
              </span>
            </button>
          </div>
          <p className="mt-1 text-sm leading-5 text-slate-600">
            <a href={pdf.open} target="_blank" rel="noopener noreferrer"
              className={`inline-flex min-h-11 items-center gap-1.5 font-semibold text-blue-800 underline underline-offset-4 ${focusClass}`}>
              Open PDF separately <ExternalLink size={14} aria-hidden="true" />
            </a>{" "}
            If Drive opens the PDF, use its download or save option.
          </p>
        </>
      ) : (
        <div className="mt-4">
          <button type="button" disabled aria-describedby="hall-ticket-pdf-help" className={downloadClass}><DownloadLabel /></button>
          <p id="hall-ticket-pdf-help" className="mt-2 text-sm leading-5 text-slate-600">PDF downloads are unavailable in this demo.</p>
        </div>
      )}

      <HallTicketPrintNotice />
      {pdf && (
        <div id="hall-ticket-pdf-preview" hidden={!showPdf} className="mt-4">
          {showPdf && <iframe src={pdf.preview} title="Hall ticket PDF preview" referrerPolicy="no-referrer"
            className="h-[60vh] min-h-72 max-h-[36rem] w-full rounded-xl border border-blue-200 bg-blue-50" />}
        </div>
      )}
      <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
        <button type="button" onClick={onChangeStudent} className={secondaryButtonClass}>Change Student</button>
        <button type="button" onClick={onReset} className={secondaryButtonClass}>Find Another Student</button>
      </div>
    </>
  );
}
