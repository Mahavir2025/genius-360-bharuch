"use client";

import Link from "next/link";
import { ArrowRight, Search, ShieldCheck, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { answerKeyId, focusExamAnchor } from "@/lib/exam-anchor";
import { captchaDigits, captchaSeconds, resultsId, type CaptchaChallenge, type SearchResults, type Selection, type StudentResult } from "@/lib/results/contracts";
import { useResultPublication } from "./PublicationProvider";
import ResultPreview, { resultTitle } from "./ResultPreview";
import styles from "./results.module.css";

type Mode = "seat" | "name";
type Notice = { text: string; code?: string; retryUntil?: number };
type DialogContent = { selection: Selection } | { result: StudentResult };

const messages: Record<string, string> = {
  INVALID_SEARCH: "Enter a valid seat number or at least three letters from the student's name.",
  UNPUBLISHED: "Results are temporarily closed. Please check back.",
  DUPLICATE_SEAT: "This seat number needs to be checked. Please contact Mahavir Classes.",
  CAPTCHA_INPUT: "Enter all four digits.",
  CAPTCHA_EXPIRED: "This security code has expired or was replaced. Get a new code.",
  CAPTCHA_LOCKED: "Three incorrect attempts. Get a new code to continue.",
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
    let text = messages[data.error] ?? "Results are temporarily unavailable. Please try again shortly.";
    if (data.error === "RATE_LIMIT") text = "Too many requests. Please wait " + retry + " seconds before trying again.";
    if (data.error === "CAPTCHA_INCORRECT") {
      text = data.attemptsLeft === 1 ? "Incorrect code. One attempt left." : "Incorrect code. Two attempts left.";
    }
    throw {
      text,
      retryUntil: retry > 0 ? Date.now() + retry * 1000 : undefined,
      code: data.error,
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

function ResultsForm() {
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
        <ResultsDialog content={dialog} close={close} reset={reset}
          onResult={(result) => setDialog({ result })} />
      )}
    </>
  );
}

function ResultsDialog({ content, close, reset, onResult }: {
  content: DialogContent; close: () => void; reset: () => void; onResult: (result: StudentResult) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const result = "result" in content ? content.result : null;

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = overflow;
    };
  }, []);
  useEffect(() => { heading.current?.focus(); }, [result]);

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
        {"selection" in content && <VerificationForm selection={content.selection} reset={reset} onResult={onResult} />}
        {result && <ResultPreview result={result} findAnother={reset} />}
      </div>
    </dialog>
  );
}

function VerificationForm({ selection, reset, onResult }: {
  selection: Selection; reset: () => void; onResult: (result: StudentResult) => void;
}) {
  const [challenge, setChallenge] = useState<CaptchaChallenge | null>(null);
  const [generation, setGeneration] = useState(0);
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const request = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const retrying = useRetry(notice);
  const startOver = notice?.code === "SELECTION_EXPIRED";
  const incorrect = notice?.code === "CAPTCHA_INCORRECT";

  useEffect(() => {
    const controller = new AbortController();
    post<CaptchaChallenge>("challenge", { reference: selection.reference }, controller.signal)
      .then((value) => { if (!controller.signal.aborted) setChallenge(value); })
      .catch((error) => { if (!controller.signal.aborted) setNotice(noticeFrom(error)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [generation, selection.reference]);
  useEffect(() => () => request.current?.abort(), []);

  function refresh() {
    setChallenge(null);
    setCode("");
    setNotice(null);
    setLoading(true);
    setGeneration((value) => value + 1);
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (request.current || !challenge || code.length !== captchaDigits || retrying) return;
    const controller = new AbortController();
    request.current = controller;
    setNotice(null);
    setVerifying(true);
    try {
      const value = await post<StudentResult>("verify", {
        reference: selection.reference, challengeId: challenge.id, code,
      }, controller.signal);
      if (!controller.signal.aborted) onResult(value);
    } catch (error) {
      if (controller.signal.aborted) return;
      const problem = noticeFrom(error);
      setNotice(problem);
      if (problem.code === "CAPTCHA_INCORRECT" || problem.code === "CAPTCHA_INPUT") {
        setCode("");
        input.current?.focus();
      } else if (problem.code !== "RATE_LIMIT") {
        setChallenge(null);
        setCode("");
        requestAnimationFrame(() => refreshButton.current?.focus());
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setVerifying(false);
    }
  }

  return (
    <form onSubmit={verify} className={styles.challenge} aria-busy={loading || verifying}>
      <p className="font-extrabold break-words text-[#102e60]">{selection.name}</p>
      <p className="text-sm text-slate-700">Seat {selection.seatNumber}</p>
      {loading && <p role="status" className="mt-4 text-sm">Loading the security code…</p>}
      {challenge && (
        <div className="mt-3 space-y-2">
          <p id="results-captcha-help" className="text-sm">
            Type the four digits from the image or audio. The code expires after {captchaSeconds / 60} minutes.
          </p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={challenge.image} width={216} height={76}
            alt="Four-digit security code image. Use the audio control below to hear the digits."
            className="block h-auto max-w-full rounded-md border border-slate-300" />
          <p id="results-captcha-audio-label" className="text-sm font-semibold">Listen to the security code (English)</p>
          <audio key={challenge.id} controls preload="none" src={challenge.audio} aria-labelledby="results-captcha-audio-label"
            className="block w-full max-w-xs" />
          <label htmlFor="results-captcha-code" className="block text-sm font-bold">
            Security code <span lang="gu" className="font-normal">· સુરક્ષા કોડ</span>
          </label>
          <input ref={input} id="results-captcha-code" type="text" inputMode="numeric" autoComplete="off"
            pattern="[0-9]{4}" maxLength={captchaDigits} required value={code} readOnly={verifying}
            aria-invalid={incorrect} aria-describedby={"results-captcha-help" + (incorrect ? " results-captcha-notice" : "")}
            enterKeyHint="go" className={styles.captchaInput}
            onChange={(event) => setCode(event.target.value.replace(/[૦-૯]/g, (digit) =>
              String(digit.charCodeAt(0) - 0x0ae6)).replace(/[^0-9]/g, "").slice(0, captchaDigits))} />
        </div>
      )}
      {notice && <p id="results-captcha-notice" role="alert" className={styles.notice}>{notice.text}</p>}
      {startOver ? <button type="button" className={styles.primary} onClick={reset}>Search Again</button> : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button ref={refreshButton} type="button" className={styles.secondary}
            disabled={loading || verifying || retrying} onClick={refresh}>Get a new code</button>
          <button type="submit" className={styles.primary} disabled={!challenge || code.length !== captchaDigits || verifying || retrying}>
            {verifying ? "Checking…" : "View Result"}
          </button>
        </div>
      )}
    </form>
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
      {status?.open ? (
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
          <div className={styles.content}><ResultsForm /></div>
        </div>
      ) : (
        <p id="results-title">
          {status ? "Results are currently closed." : "Checking result availability…"}
        </p>
      )}
    </section>
  );
}
