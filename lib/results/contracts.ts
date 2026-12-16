export const resultsId = "results";
export const verificationAction = "genius360_result";
export const pendingLabel = "To Be Declared";

export type Student = { name: string; standard: string; seatNumber: string };
export type Selection = Student & { reference: string; challenge: string };
export type SearchResults = { matches: Selection[]; truncated: boolean };
export type Publication = { open: boolean; siteKey?: string; refreshIn?: number };
export type DeclaredResult = Student & {
  status: "declared";
  marks: number;
  maximum: number;
  scholarship: string | null;
  rank: number | null;
};
export type StudentResult = DeclaredResult | (Student & { status: "pending" | "absent" });
