import { examInfo } from "../../data/exam";
import type { Student, StudentResult } from "./contracts";

export type SheetRow = [name: string, standard: string, seat: string, marks: string, scholarship: string, rank: string];
export type Search = { mode: "name" | "seat"; query: string };

export const normalizeText = (value: string) => value.normalize("NFKC").trim().replace(/\s+/gu, " ");
export const normalizeSeat = (value: string) => normalizeText(value).replace(/\s/gu, "").toUpperCase();
const normalizeName = (value: string) => normalizeText(value).toLowerCase();
const seatPattern = /^[A-Z0-9][A-Z0-9/-]{0,31}$/;
const meaningful = /[\p{L}\p{N}]/gu;

export function parseSearch(input: Record<string, unknown>): Search | null {
  if (typeof input.query !== "string" || input.query.length > 160) return null;
  if (input.mode === "name") {
    const query = normalizeName(input.query);
    if ((query.match(meaningful)?.length ?? 0) >= 3) return { mode: "name", query };
  }
  if (input.mode === "seat") {
    const query = normalizeSeat(input.query);
    if (seatPattern.test(query)) return { mode: "seat", query };
  }
  return null;
}

export const studentFromRow = ([name, standard, seatNumber]: SheetRow): Student =>
  ({ name: normalizeText(name), standard: normalizeText(standard), seatNumber: normalizeText(seatNumber) });

function usable(row: SheetRow) {
  return Boolean(normalizeText(row[0]) && normalizeText(row[1]) && seatPattern.test(normalizeSeat(row[2])));
}

export function searchRows(rows: SheetRow[], { mode, query }: Search) {
  const seats = new Map<string, number>();
  for (const row of rows) {
    const seat = normalizeSeat(row[2]);
    seats.set(seat, (seats.get(seat) ?? 0) + 1);
  }
  if (mode === "seat" && (seats.get(query) ?? 0) > 1) return null;

  const matches = rows.flatMap((row) => {
    const seat = normalizeSeat(row[2]);
    if (seats.get(seat) !== 1 || !usable(row)) return [];
    if (mode === "seat") return seat === query ? [{ row, score: 0 }] : [];
    const name = normalizeName(row[0]);
    if (!name.includes(query)) return [];
    return [{ row, score: name === query ? 0 : name.startsWith(query) ? 1 : 2 }];
  }).sort((a, b) => a.score - b.score);
  return { rows: matches.slice(0, 5).map(({ row }) => row), truncated: matches.length > 5 };
}

const decimal = /^(?:\d+(?:\.\d+)?|\.\d+)$/;

function boundedDecimal(value: string, maximum: number): number | null {
  if (!decimal.test(value)) return null;
  const number = Number(value);
  const [whole, fraction = ""] = value.split(".");
  if (number > maximum || (Number(whole) === maximum && /[1-9]/.test(fraction))) return null;
  return number;
}

function decimalDisplay(value: string) {
  const [whole, fraction = ""] = value.split(".");
  const integer = whole.replace(/^0+(?=\d)/, "") || "0";
  const places = fraction.replace(/0+$/, "");
  return places ? integer + "." + places : integer;
}

const officePending = (value: string) => /^(?:to be dec(?:lared)?)?$/i.test(normalizeText(value));

export function resultFromRow(row: SheetRow): StudentResult | null {
  const student = studentFromRow(row);
  const marks = normalizeText(row[3]);
  if (!marks) return { ...student, status: "pending" };
  if (/^ab$/i.test(marks)) return { ...student, status: "absent" };

  const maximum = examInfo.examPattern.totalMarks;
  const obtained = boundedDecimal(marks, maximum);
  if (obtained === null) return null;

  const percent = normalizeText(row[4]).replace(/\s*%$/, "");
  const scholarship = officePending(row[4]) ? null : boundedDecimal(percent, 100);
  const rankText = normalizeText(row[5]);
  const rank = /^\d+$/.test(rankText) ? Number(rankText) : 0;
  return {
    ...student, status: "declared", marks: obtained, maximum,
    scholarship: scholarship === null ? null : decimalDisplay(percent) + "%",
    rank: Number.isSafeInteger(rank) && rank > 0 ? rank : null,
  };
}
