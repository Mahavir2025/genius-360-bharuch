import type { Filters, SearchQuery } from "@/lib/hall-ticket/contracts";

// Fictional records for the portal demo.
export const mockStudents: readonly (Filters & { name: string; seatNumber: string })[] = [
  {
    name: "Mira Vora",
    seatNumber: "DEMO-0051",
    standard: "Std 5",
    medium: "English",
    centre: "Sample Centre A",
  },
  {
    name: "Mira Soni",
    seatNumber: "DEMO-0061",
    standard: "Std 6",
    medium: "Gujarati",
    centre: "Sample Centre B",
  },
  {
    name: "Ishaan Trivedi",
    seatNumber: "DEMO-0052",
    standard: "Std 5",
    medium: "English",
    centre: "Sample Centre A",
  },
  {
    name: "Diya Vyas",
    seatNumber: "DEMO-0062",
    standard: "Std 6",
    medium: "English",
    centre: "Sample Centre C",
  },
  {
    name: "Neil Joshi",
    seatNumber: "DEMO-0071",
    standard: "Std 7",
    medium: "Gujarati",
    centre: "Sample Centre C",
  },
  {
    name: "Kavya Rao",
    seatNumber: "DEMO-0072",
    standard: "Std 7",
    medium: "English",
    centre: "Sample Centre B",
  },
];

export function searchMockStudents(query: SearchQuery) {
  if (query.mode === "name") {
    const name = query.name.trim().replace(/\s+/g, " ").toLowerCase();

    return mockStudents.filter((student) =>
      student.name.toLowerCase().includes(name),
    );
  }

  const { standard, medium, centre } = query.filters;

  return mockStudents.filter(
    (student) =>
      (!standard || student.standard === standard) &&
      (!medium || student.medium === medium) &&
      (!centre || student.centre === centre),
  );
}
