import { Download, LoaderCircle, Search, SlidersHorizontal, UserRound } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { errorMessage, hallTicketClient } from "@/lib/hall-ticket/client";
import type { Filters, Options, SearchMatch, SearchQuery, SearchResult } from "@/lib/hall-ticket/contracts";
import { controlClass, primaryButtonClass, secondaryButtonClass } from "./styles";

const searchModes = [
  { value: "name", label: "Search by Name", icon: Search },
  { value: "filters", label: "Search by Filters", icon: SlidersHorizontal },
] as const;

const fields = [
  { key: "standard", label: "Standard", options: "standards" },
  { key: "medium", label: "Medium", options: "mediums" },
  { key: "centre", label: "Centre", options: "centres" },
] as const;

type SearchState =
  | { status: "idle" | "loading" }
  | { status: "invalid" | "failure"; message: string }
  | { status: "complete"; result: SearchResult };

type OptionState = { key: string } & ({ data: Options } | { error: string });

export default function HallTicketSearch({ isDemo, onSelect }: {
  isDemo: boolean;
  onSelect: (student: SearchMatch, button: HTMLButtonElement) => void;
}) {
  const [mode, setMode] = useState<SearchQuery["mode"]>("name");
  const [name, setName] = useState("");
  const [filters, setFilters] = useState<Filters>({ standard: "", medium: "", centre: "" });
  const [search, setSearch] = useState<SearchState>({ status: "idle" });
  const [options, setOptions] = useState<OptionState | null>(null);
  const [optionsAttempt, setOptionsAttempt] = useState(0);
  const activeSearch = useRef<AbortController | null>(null);
  const { standard, medium } = filters;
  const optionsKey = JSON.stringify([standard, medium, optionsAttempt]);

  useEffect(() => () => activeSearch.current?.abort(), []);

  useEffect(() => {
    if (mode !== "filters") return;
    const request = new AbortController();
    hallTicketClient.options(standard, medium, request.signal).then((response) => {
      if (request.signal.aborted) return;
      if (!response.options) throw new Error("Missing options");
      setOptions({ key: optionsKey, data: response.options });
    }).catch((error: unknown) => {
      if (request.signal.aborted) return;
      setOptions({ key: optionsKey, error: errorMessage(error) });
    });
    return () => request.abort();
  }, [medium, mode, optionsKey, standard]);

  function clearSearch() {
    activeSearch.current?.abort();
    activeSearch.current = null;
    setSearch({ status: "idle" });
  }

  function changeFilter(key: keyof Filters, value: string) {
    setFilters((current) => {
      if (key === "standard") return { standard: value, medium: "", centre: "" };
      if (key === "medium") return { ...current, medium: value, centre: "" };
      return { ...current, centre: value };
    });
    clearSearch();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (activeSearch.current) return;
    if (mode === "name" && Array.from(name.trim()).length < 2) {
      setSearch({ status: "invalid", message: "Enter at least two characters of the student’s name." });
      return;
    }
    if (mode === "filters" && !standard) {
      setSearch({ status: "invalid", message: "Choose a standard to find a student." });
      return;
    }
    if (mode === "filters" && (optionsLoading || optionsError)) return;

    const query: SearchQuery = mode === "name" ? { mode, name } : { mode, filters: { standard, medium, centre } };
    const request = new AbortController();
    activeSearch.current = request;
    setSearch({ status: "loading" });
    try {
      const result = await hallTicketClient.search(query, request.signal);
      if (!request.signal.aborted) setSearch({ status: "complete", result });
    } catch (error) {
      if (request.signal.aborted) return;
      setSearch({ status: "failure", message: errorMessage(error) });
    } finally {
      if (activeSearch.current === request) activeSearch.current = null;
    }
  }

  const currentOptions = options?.key === optionsKey ? options : null;
  const optionsLoading = mode === "filters" && !currentOptions;
  const optionsError = currentOptions && "error" in currentOptions ? currentOptions.error : "";
  const optionData = options && "data" in options ? options.data : undefined;
  const centreOptions = currentOptions && "data" in currentOptions ? currentOptions.data.centres : [];
  const showCentre = centreOptions.length > 0;
  const centre = centreOptions.includes(filters.centre) ? filters.centre : "";
  const students = search.status === "complete" ? search.result.matches : [];
  const isSearching = search.status === "loading";
  const error = search.status === "invalid" || search.status === "failure" ? search.message : "";
  let statusMessage = "";
  if (isSearching) statusMessage = "Searching for students…";
  if (search.status === "complete") {
    if (search.result.truncated) statusMessage = `Showing the first ${students.length} matches. Narrow your search for more specific results.`;
    else if (students.length === 0) statusMessage = mode === "name"
      ? "No students found. Check the spelling or try searching by filters."
      : "No students found. Try changing your filters.";
    else statusMessage = students.length === 1 ? "1 student found" : `${students.length} students found`;
  }

  return (
    <>
      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
        <fieldset>
          <legend className="sr-only">Choose a search method</legend>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
            {searchModes.map(({ value, label, icon: Icon }) => (
              <label key={value} className="relative min-w-0 cursor-pointer">
                <input type="radio" name="hall-ticket-search-mode" value={value} checked={mode === value}
                  onChange={() => { setMode(value); clearSearch(); }} className="peer sr-only" />
                <span className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-transparent px-1.5 py-2 text-center text-xs font-semibold text-slate-700 peer-checked:border-blue-200 peer-checked:bg-white peer-checked:text-blue-800 peer-checked:shadow-sm peer-focus-visible:outline-2 peer-focus-visible:outline-offset-1 peer-focus-visible:outline-blue-700 sm:text-sm">
                  <Icon size={16} className="hidden shrink-0 sm:block" aria-hidden="true" /> {label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {mode === "name" ? (
          <div>
            <label htmlFor="hall-ticket-name" className="block text-sm font-semibold text-slate-800">Student name</label>
            <input id="hall-ticket-name" type="search" maxLength={100} autoComplete="off"
              placeholder="Enter first or full name" value={name}
              onChange={(event) => { setName(event.target.value); clearSearch(); }}
              aria-invalid={search.status === "invalid"}
              aria-describedby={error ? "hall-ticket-name-help hall-ticket-search-error" : "hall-ticket-name-help"}
              className={`mt-2 ${controlClass}`} />
            <p id="hall-ticket-name-help" className="mt-2 text-sm leading-5 text-slate-600">
              {isDemo ? <>Try <span className="font-semibold text-slate-800">Mira</span> to see sample matches.</> : "Use the name entered during registration."}
            </p>
          </div>
        ) : (
          <fieldset aria-describedby={error ? "hall-ticket-filter-help hall-ticket-search-error" : "hall-ticket-filter-help"}>
            <legend className="sr-only">Student filters</legend>
            <div className={`grid gap-3 ${showCentre ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
              {fields.map(({ key, label, options: list }) => {
                if (key === "centre" && !showCentre) return null;
                const values = key === "standard" || (!optionsLoading && !optionsError) ? (optionData?.[list] ?? []) : [];
                const disabled = values.length === 0 || (key === "medium" && !standard);
                return (
                  <div key={key} className="min-w-0">
                    <label htmlFor={`hall-ticket-${key}`} className="block text-sm font-semibold text-slate-800">{label}</label>
                    <select id={`hall-ticket-${key}`} value={key === "centre" ? centre : filters[key]} disabled={disabled}
                      onChange={(event) => changeFilter(key, event.target.value)}
                      className={`mt-2 disabled:bg-slate-100 ${controlClass}`}>
                      <option value="">{key === "standard" ? "Choose standard" : `Any ${label.toLowerCase()}`}</option>
                      {values.map((option) => <option key={option} value={option}>{option}</option>)}
                    </select>
                  </div>
                );
              })}
            </div>
            <p id="hall-ticket-filter-help" className="mt-2 text-sm leading-5 text-slate-600">Choose a standard. Use the available filters to narrow the search.</p>
            {optionsLoading && <p role="status" className="mt-2 text-sm text-blue-900">Loading filter options…</p>}
            {!optionsLoading && !optionsError && !optionData?.standards.length && <p role="status" className="mt-2 text-sm text-blue-900">No standards are available yet.</p>}
            {optionsError && (
              <div className="mt-2 space-y-2">
                <p role="alert" className="text-sm text-red-700">{optionsError}</p>
                <button type="button" className={secondaryButtonClass} onClick={() => setOptionsAttempt((value) => value + 1)}>Retry filter options</button>
              </div>
            )}
          </fieldset>
        )}

        {error && <p id="hall-ticket-search-error" role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
        <button type="submit" aria-disabled={isSearching || optionsLoading || undefined}
          className={`w-full sm:w-auto ${primaryButtonClass}`}>
          {isSearching ? <LoaderCircle size={17} className="motion-safe:animate-spin" aria-hidden="true" /> : <Search size={17} aria-hidden="true" />}
          Find Student
        </button>
      </form>

      <p role="status" className={statusMessage ? "mt-5 rounded-xl bg-blue-50 px-3.5 py-3 text-sm font-semibold text-blue-950" : "sr-only"}>
        {statusMessage}
      </p>

      {students.length > 0 && (
        <ul aria-label="Student search results" className="mt-3 space-y-2.5">
          {students.map((student) => {
            const duplicateName = students.some((match) => match !== student && match.name.toLowerCase() === student.name.toLowerCase());
            return (
              <li key={student.studentRef} className="flex flex-wrap items-center gap-3 rounded-xl border border-blue-100 bg-white p-3">
                <div className="flex min-w-0 flex-[1_1_13rem] items-center gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700"><UserRound size={17} aria-hidden="true" /></span>
                  <div className="min-w-0 break-words">
                    <p className="text-sm font-bold text-slate-950">{student.name}</p>
                    <p className="mt-0.5 text-xs leading-5 text-slate-600">
                      {[student.standard, student.medium, student.centre, duplicateName && `Seat ${student.studentRef}`].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                </div>
                <button type="button" onClick={(event) => onSelect(student, event.currentTarget)}
                  className="inline-flex min-h-11 w-full scroll-mt-24 items-center justify-center gap-2 rounded-xl bg-red-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm shadow-red-950/20 hover:bg-red-800 active:bg-red-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 motion-safe:transition-colors sm:w-auto">
                  <Download size={18} className="shrink-0" aria-hidden="true" />
                  Download<span className="sr-only"> hall ticket for {student.name}{duplicateName && `, seat ${student.studentRef}`}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
