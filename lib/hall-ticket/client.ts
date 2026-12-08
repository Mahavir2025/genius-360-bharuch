import type { ErrorCode, HallTicketMode, Options, SearchQuery, SearchResult, Ticket } from "./contracts";

export class HallTicketError extends Error {
  constructor(public code: ErrorCode, message: string, public retryAfterSeconds?: number) {
    super(message);
  }
}

async function request<T>(path: string, signal: AbortSignal, payload?: object): Promise<T> {
  const response = await fetch(`/api/hall-ticket/${path}`, {
    signal,
    cache: "no-store",
    ...(payload && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  });
  const result = await response.json();

  if (!response.ok) {
    throw new HallTicketError(result.error.code, result.error.message, result.error.retryAfterSeconds);
  }

  return result as T;
}

export const hallTicketClient = {
  mode: (signal: AbortSignal) => request<{ mode: HallTicketMode }>("options", signal),
  options(standard: string, medium: string, signal: AbortSignal) {
    const params = new URLSearchParams({ filters: "1", standard, medium });
    return request<{ options: Options }>(`options?${params}`, signal);
  },
  search: (query: SearchQuery, signal: AbortSignal) =>
    request<SearchResult>("search", signal, query),
  ticket: (studentRef: string, signal: AbortSignal) =>
    request<Ticket>("ticket", signal, { studentRef }),
};

export function errorMessage(error: unknown) {
  return error instanceof HallTicketError ? error.message : "Couldn’t connect. Please try again.";
}
