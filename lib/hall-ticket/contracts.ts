export const resultLimit = 10;

export type Filters = { standard: string; medium: string; centre: string };
export type Options = { standards: string[]; mediums: string[]; centres: string[] };
export type SearchQuery = { mode: "name"; name: string } | { mode: "filters"; filters: Filters };
export type SearchMatch = Filters & { studentRef: string; name: string };
export type SearchResult = { matches: SearchMatch[]; truncated: boolean };

export type TicketDetails = Filters & {
  name: string;
  seatNumber: string;
  examCentre: string;
  examRoom: string;
};
export type DriveFile = { id: string; resourceKey?: string };
export type Ticket = {
  details: TicketDetails;
  pdf: { preview: string; open: string; download: string } | null;
};

export type HallTicketMode = "mock" | "api";

export const errors = {
  INVALID_INPUT: [400, "Check your entry and try again."],
  TOO_MANY_REQUESTS: [429, "Hall ticket requests are temporarily limited. Please try again shortly."],
  TICKET_UNAVAILABLE: [404, "This hall ticket is unavailable. Choose another student or try again later."],
  UNAVAILABLE: [503, "The hall ticket service is temporarily unavailable. Please try again."],
  UPSTREAM_TIMEOUT: [504, "The hall ticket service took too long to respond. Please try again."],
} as const;

export type ErrorCode = keyof typeof errors;
