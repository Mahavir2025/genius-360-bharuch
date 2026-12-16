"use client";

import Link from "next/link";
import { ArrowRight, Search, ShieldCheck, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { answerKeyId, focusExamAnchor } from "@/lib/exam-anchor";
import { resultsId, type SearchResults, type Selection, type StudentResult } from "@/lib/results/contracts";
import { useResultPublication } from "./PublicationProvider";
import ResultPreview, { resultTitle } from "./ResultPreview";
import TurnstileWidget from "./TurnstileWidget";
import styles from "./results.module.css";

type Mode = "seat" | "name";
type Notice = { text: string; retryUntil?: number; startOver?: boolean };
type DialogContent = { selection: Selection } | { result: StudentResult };

const messages: Record<string, string> = {
  INVALID_SEARCH: "Enter a valid seat number or at least three letters from the student's name.",
  UNPUBLISHED: "Results are temporarily closed. Please check back.",
  DUPLICATE_SEAT: "This seat number needs to be checked. Please contact Mahavir Classes.",
  CAPTCHA_FAILED: "The security check expired or could not be verified. Please try the new check.",
  SELECTION_EXPIRED: "This student selection has expired or changed. Please search again.",
  INVALID_MARKS: "The office is reviewing this result. Please check again later.",
};

async function post<T>(path: string, value: object, signal: AbortSignal): Promise<T> {
  const response = await fetch("/api/results/" + path, {
    method: "POST", cache: "no-store", signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  });
  const data = await response.json();
  if (!response.ok) {
    const retry = Number(response.headers.get("Retry-After"));
    const text = data.error === "RATE_LIMIT"
      ? "Too many requests. Please wait " + retry + " seconds before trying again."
      : messages[data.error] ?? "Results are temporarily unavailable. Please try again shortly.";
    throw {
      text,
      retryUntil: retry > 0 ? Date.now() + retry * 1000 : undefined,
      startOver: data.error === "SELECTION_EXPIRED",
    } satisfies Notice;
  }
  return data;
}

function noticeFrom(error: unknown): Notice {
  if (error && typeof error === "object" && "text" in error && typeof error.text === "string") return error as Notice;
  return { text: "Could not reach the result portal. Check your connection and try again." };
}

function useRetry(notice: Notice | null) {
  const [readyAt, setReadyAt] = useState(0);
  const retryUntil = notice?.retryUntil ?? 0;
  useEffect(() => {
    if (!retryUntil) return;
    const timer = setTimeout(() => setReadyAt(retryUntil), Math.max(0, retryUntil - Date.now()));
    return () => clearTimeout(timer);
  }, [retryUntil]);
  return retryUntil > readyAt;
}

function ResultsForm({ siteKey }: { siteKey: string }) {
  const [mode, setMode] = useState<Mode>("seat");
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<SearchResults | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [searching, setSearching] = useState(false);
  const [dialog, setDialog] = useState<DialogContent | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const searchRequest = useRef<AbortController | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const retrying = useRetry(notice);

  useEffect(() => () => searchRequest.current?.abort(), []);
  useEffect(() => {
    if (matches?.matches.length) list.current?.focus({ preventScroll: true });
  }, [matches]);

  async function search(event: FormEvent) {
    event.preventDefault();
    if (searchRequest.current || retrying) return;
    const controller = new AbortController();
    searchRequest.current = controller;
    setSearching(true);
    setMatches(null);
    setNotice(null);
    try {
      const result = await post<SearchResults>("search", { mode, query }, controller.signal);
      if (!controller.signal.aborted) setMatches(result);
    } catch (error) {
      if (!controller.signal.aborted) setNotice(noticeFrom(error));
    } finally {
      searchRequest.current = null;
      if (!controller.signal.aborted) setSearching(false);
    }
  }

  function reset() {
    setDialog(null);
    setQuery("");
    setMatches(null);
    setNotice(null);
    requestAnimationFrame(() => input.current?.focus());
  }

  function close() {
    setDialog(null);
    requestAnimationFrame(() => {
      if (opener.current?.isConnected) opener.current.focus();
      else input.current?.focus();
    });
  }

  return (
    <>
      <form className={styles.form} onSubmit={search} aria-busy={searching}>
        <fieldset disabled={searching} className="min-w-0">
          <legend className="mb-2 text-sm font-bold text-[#102e60]">Search by</legend>
          <div className={styles.modes}>
            {([["seat", "Seat Number", "બેઠક નંબર"], ["name", "Student Name", "વિદ્યાર્થીનું નામ"]] as const).map(
              ([value, label, gu]) => (
                <label key={value} className={styles.mode}>
                  <input className="sr-only" type="radio" name="result-mode" value={value} checked={mode === value}
                    onChange={() => {
                      setMode(value);
                      setQuery("");
                      setMatches(null);
                      if (!retrying) setNotice(null);
                    }} />
                  <span>{label}<span lang="gu" className="block text-xs font-semibold">{gu}</span></span>
                </label>
              ),
            )}
          </div>
        </fieldset>
        <div className="mt-4">
          <label htmlFor="result-query" className="mb-1.5 block text-sm font-bold text-[#102e60]">
            {mode === "seat" ? "Enter seat number" : "Enter student name"}
          </label>
          <div className={styles.searchLine}>
            <input id="result-query" ref={input} value={query} onChange={(event) => setQuery(event.target.value)}
              maxLength={160} required readOnly={searching} autoComplete="off"
              autoCapitalize={mode === "seat" ? "characters" : "words"} spellCheck={false}
              aria-describedby="result-hint" enterKeyHint="search"
              placeholder={mode === "seat" ? "e.g. 08EM001" : "First or full name"} />
            <button type="submit" disabled={searching || retrying} className={styles.primary}>
              <Search aria-hidden="true" className="size-5" /> {searching ? "Searching…" : "Find Student"}
            </button>
          </div>
          <p id="result-hint" className="mt-2 text-xs leading-5 text-slate-600">
            {mode === "seat" ? "Use the seat number printed on your Hall Ticket." : "Enter at least three letters. English and Gujarati names are supported."}
          </p>
          {notice && <p role="alert" className={styles.notice}>{notice.text}</p>}
        </div>
      </form>

      {searching && <p className="mt-4 text-sm text-slate-700" role="status">Searching student records…</p>}
      {matches && matches.matches.length === 0 && (
        <p role="status" className={styles.notice}>
          No matching students. Check the spelling or try the seat number from your Hall Ticket.
        </p>
      )}
      {matches && matches.matches.length > 0 && (
        <div ref={list} tabIndex={-1} aria-labelledby="result-matches" className="mt-5 rounded-xl">
          <h3 id="result-matches" className="font-extrabold text-[#102e60]">Select your student</h3>
          {matches.truncated && <p role="status" className="mt-1 text-sm text-slate-700">
            Showing five matches. Refine the name or search by seat number to find your student.
          </p>}
          <ul className="mt-2 grid gap-2">
            {matches.matches.map((student) => (
              <li key={student.seatNumber} className={styles.match}>
                <div className="min-w-0">
                  <p className="font-extrabold break-words text-[#102e60]">{student.name}</p>
                  <p className="mt-1 text-sm break-words text-slate-700">Standard {student.standard} · Seat {student.seatNumber}</p>
                </div>
                <button type="button" className={styles.secondary}
                  aria-label={"Select " + student.name + ", seat " + student.seatNumber}
                  onClick={(event) => {
                    opener.current = event.currentTarget;
                    setDialog({ selection: student });
                  }}>
                  Select <ArrowRight aria-hidden="true" className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {dialog && (
        <ResultsDialog content={dialog} siteKey={siteKey} close={close} reset={reset}
          onResult={(result) => setDialog({ result })} />
      )}
    </>
  );
}

function ResultsDialog({ content, siteKey, close, reset, onResult }: {
  content: DialogContent; siteKey: string; close: () => void; reset: () => void; onResult: (result: StudentResult) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const request = useRef<AbortController | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [widgetKey, setWidgetKey] = useState(0);
  const [verifying, setVerifying] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const retrying = useRetry(notice);
  const result = "result" in content ? content.result : null;

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      request.current?.abort();
      dialog?.close();
      document.body.style.overflow = overflow;
    };
  }, []);
  useEffect(() => { heading.current?.focus(); }, [result]);

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (request.current || !token || retrying || !("selection" in content)) return;
    const controller = new AbortController();
    request.current = controller;
    setNotice(null);
    setVerifying(true);
    try {
      const value = await post<StudentResult>("verify", { reference: content.selection.reference, token }, controller.signal);
      if (!controller.signal.aborted) onResult(value);
    } catch (error) {
      if (!controller.signal.aborted) {
        setNotice(noticeFrom(error));
        setToken(null);
        setWidgetKey((key) => key + 1);
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setVerifying(false);
    }
  }

  return (
    <dialog ref={dialogRef} aria-labelledby="results-dialog-title" className={styles.dialog}
      onCancel={(event) => { event.preventDefault(); close(); }}>
      <div className={styles.dialogInner}>
        <header className={styles.dialogHeader}>
          <h2 ref={heading} tabIndex={-1} id="results-dialog-title" className="text-lg leading-snug font-extrabold text-[#102e60] sm:text-xl">
            {result ? resultTitle(result) : "Security Verification"}
            {result?.status === "declared" && (
              <span lang="gu" className="block text-sm font-semibold">પરીક્ષાનું પરિણામ</span>
            )}
          </h2>
          <button type="button" onClick={close} className={styles.close} aria-label="Close dialog">
            <X aria-hidden="true" className="size-5" />
          </button>
        </header>
        {"selection" in content && (
          <form onSubmit={verify} className={styles.challenge} aria-busy={verifying}>
            <p className="font-extrabold break-words text-[#102e60]">{content.selection.name}</p>
            <p className="text-sm text-slate-700">Seat {content.selection.seatNumber}</p>
            <p lang="gu" className="mt-3 text-sm text-slate-700">પરિણામ જોવા માટે સુરક્ષા ચકાસણી પૂર્ણ કરો.</p>
            <div className="mt-4">
              {!notice?.startOver && <TurnstileWidget key={widgetKey} siteKey={siteKey}
                challenge={content.selection.challenge} onToken={setToken} />}
            </div>
            {notice && <p role="alert" className={styles.notice}>{notice.text}</p>}
            {notice?.startOver ? <button type="button" className={styles.primary} onClick={reset}>Search Again</button> : (
              <button type="submit" className={styles.primary} disabled={!token || verifying || retrying}>
                {verifying ? "Checking…" : "View Result"}
              </button>
            )}
          </form>
        )}
        {result && <ResultPreview result={result} findAnother={reset} />}
      </div>
    </dialog>
  );
}

export default function ResultsSection() {
  const status = useResultPublication();
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (window.location.hash === "#" + resultsId && section.current) focusExamAnchor(section.current);
  }, [status?.open]);

  return (
    <section ref={section} id={resultsId} tabIndex={-1} aria-labelledby="results-title"
      className={status?.open ? styles.section : styles.inactive}>
      {status?.open && status.siteKey ? (
        <div className={styles.shell}>
          <div className={styles.intro}>
            <ShieldCheck aria-hidden="true" className="mb-3 size-7 text-blue-200" />
            <h2 id="results-title">Check Result</h2>
            <p lang="gu" className="mt-2 font-bold text-blue-100">પરિણામ જુઓ</p>
            <p className="mt-4 max-w-sm text-sm leading-6 text-blue-50">
              Find your Genius 360° result. Use the seat number on your Hall Ticket for the quickest search.
            </p>
            <div className={styles.resources}>
              <Link href="/#hall-ticket">Hall Ticket</Link>
              <Link href={"/#" + answerKeyId}>Answer Key &amp; Clarification</Link>
            </div>
          </div>
          <div className={styles.content}><ResultsForm siteKey={status.siteKey} /></div>
        </div>
      ) : (
        <p id="results-title">
          {status ? "Results are currently closed." : "Checking result availability…"}
        </p>
      )}
    </section>
  );
}
