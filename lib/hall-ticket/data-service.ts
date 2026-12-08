import { mockStudents, searchMockStudents } from "@/data/hall-ticket";
import {
  resultLimit,
  type DriveFile, type Filters, type Options, type SearchMatch,
  type SearchQuery, type SearchResult, type Ticket, type TicketDetails,
} from "./contracts";
import {
  ApiError, fetchUpstream, isObject, parseUrl, sign, text, upstreamJson, type Config,
} from "./server";

type Operation = "options" | "search" | "ticket";

async function appsScript(settings: Extract<Config, { mode: "api" }>, operation: Operation, input: object) {
  const payload = JSON.stringify({ operation, input, dataset: settings.dataset, timestamp: Date.now() });
  const signal = AbortSignal.timeout(12000);
  let response = await fetchUpstream(settings.endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ payload, signature: sign(settings.serviceSecret, payload) }),
    redirect: "manual",
    signal,
  });

  if ([301, 302, 303].includes(response.status)) {
    const url = parseUrl(response.headers.get("location") || "");
    if (!url || url.origin !== "https://script.googleusercontent.com" || url.username || url.password) {
      throw new ApiError("UNAVAILABLE");
    }
    await response.body?.cancel();
    response = await fetchUpstream(url, { redirect: "error", signal });
  }

  const envelope = await upstreamJson(response);
  if (isObject(envelope) && envelope.dataset === settings.dataset) {
    if (envelope.ok === true) return envelope.data;
    if (envelope.ok === false && envelope.error === "TICKET_UNAVAILABLE") throw new ApiError("TICKET_UNAVAILABLE");
    if (operation === "ticket" && envelope.ok === false && envelope.error === "TOO_MANY_REQUESTS") {
      const retryAfter = envelope.retryAfterSeconds;
      if (typeof retryAfter === "number" && Number.isSafeInteger(retryAfter) && retryAfter >= 1 && retryAfter <= 86400) {
        throw new ApiError("TOO_MANY_REQUESTS", retryAfter);
      }
    }
  }
  throw new ApiError("UNAVAILABLE");
}

export function readQuery(input: Record<string, unknown>): SearchQuery {
  if (input.mode === "name") {
    const name = text(input.name, 100);
    if (Array.from(name).length >= 2) return { mode: "name", name };
  }
  if (input.mode === "filters" && isObject(input.filters)) {
    const standard = text(input.filters.standard);
    const medium = text(input.filters.medium ?? "");
    const centre = text(input.filters.centre ?? "");
    if (standard && (!centre || medium)) return { mode: "filters", filters: { standard, medium, centre } };
  }
  throw new ApiError("INVALID_INPUT");
}

function checkedString(value: unknown, allowEmpty = false): string {
  if (typeof value === "string" && value.length <= 240 && (allowEmpty || value.trim())) return value;
  throw new ApiError("UNAVAILABLE");
}

function checkedList(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 1000) throw new ApiError("UNAVAILABLE");
  return value.map((item) => checkedString(item));
}

function readFilters(value: Record<string, unknown>): Filters {
  return {
    standard: checkedString(value.standard),
    medium: checkedString(value.medium, true),
    centre: checkedString(value.centre, true),
  };
}

export async function getOptions(settings: Config, standard: string, medium: string): Promise<Options> {
  if (settings.mode === "mock") {
    const matchingStandard = mockStudents.filter((student) => student.standard === standard);
    const unique = (values: string[]) => [...new Set(values)].sort();
    return {
      standards: unique(mockStudents.map((student) => student.standard)),
      mediums: unique(matchingStandard.map((student) => student.medium)),
      centres: unique(matchingStandard.filter((student) => student.medium === medium).map((student) => student.centre)),
    };
  }

  const result = await appsScript(settings, "options", { standard, medium });
  if (!isObject(result)) throw new ApiError("UNAVAILABLE");
  return {
    standards: checkedList(result.standards), mediums: checkedList(result.mediums), centres: checkedList(result.centres),
  };
}

export async function search(settings: Config, query: SearchQuery): Promise<SearchResult> {
  if (settings.mode === "mock") {
    const rows = searchMockStudents(query);
    return {
      matches: rows.slice(0, resultLimit).map(({ name, standard, medium, centre, seatNumber }) =>
        ({ name, standard, medium, centre, studentRef: seatNumber })),
      truncated: rows.length > resultLimit,
    };
  }

  const result = await appsScript(settings, "search", query);
  if (!isObject(result) || !Array.isArray(result.matches) || result.matches.length > resultLimit ||
    typeof result.truncated !== "boolean") throw new ApiError("UNAVAILABLE");

  const matches: SearchMatch[] = result.matches.map((item) => {
    if (!isObject(item)) throw new ApiError("UNAVAILABLE");
    const studentRef = checkedString(item.studentRef);
    if (studentRef !== text(studentRef)) throw new ApiError("UNAVAILABLE");
    return { studentRef, name: checkedString(item.name), ...readFilters(item) };
  });
  if (new Set(matches.map(({ studentRef }) => studentRef.toLowerCase())).size !== matches.length) {
    throw new ApiError("UNAVAILABLE");
  }
  return { matches, truncated: result.truncated };
}

function readDriveFile(file: unknown): DriveFile {
  if (!isObject(file) || typeof file.id !== "string" || !/^[\w-]{10,128}$/.test(file.id) ||
    (file.resourceKey !== undefined && (typeof file.resourceKey !== "string" || !/^[\w-]{1,256}$/.test(file.resourceKey)))) {
    throw new ApiError("UNAVAILABLE");
  }
  return { id: file.id, resourceKey: file.resourceKey };
}

function driveLinks({ id, resourceKey }: DriveFile) {
  const file = `https://drive.google.com/file/d/${id}`;
  const download = new URL("https://drive.google.com/uc");
  download.search = new URLSearchParams({ export: "download", id }).toString();
  const query = resourceKey ? `?resourcekey=${resourceKey}` : "";
  if (resourceKey) download.searchParams.set("resourcekey", resourceKey);
  return { preview: `${file}/preview${query}`, open: `${file}/view${query}`, download: download.toString() };
}

export async function getTicket(settings: Config, studentRef: string): Promise<Ticket> {
  if (settings.mode === "mock") {
    const student = mockStudents.find(({ seatNumber }) => seatNumber === studentRef);
    if (!student) throw new ApiError("TICKET_UNAVAILABLE");
    return { details: { ...student, examCentre: student.centre, examRoom: "" }, pdf: null };
  }

  const result = await appsScript(settings, "ticket", { studentRef });
  if (!isObject(result) || !isObject(result.details)) throw new ApiError("UNAVAILABLE");
  const { details } = result;
  const ticket: TicketDetails = {
    name: checkedString(details.name),
    seatNumber: checkedString(details.seatNumber),
    examCentre: checkedString(details.examCentre, true),
    examRoom: checkedString(details.examRoom, true),
    ...readFilters(details),
  };
  if (ticket.seatNumber !== studentRef) throw new ApiError("UNAVAILABLE");
  return { details: ticket, pdf: driveLinks(readDriveFile(result.file)) };
}
