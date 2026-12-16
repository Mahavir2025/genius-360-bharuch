export const resultsId = "results";
export const captchaDigits = 4;
export const captchaSeconds = 120;
export const pendingLabel = "To Be Declared";

export type Student = { name: string; standard: string; seatNumber: string };
export type Selection = Student & { reference: string };
export type SearchResults = { matches: Selection[]; truncated: boolean };
export type Publication = { open: boolean; refreshIn?: number };
export type CaptchaChallenge = { id: string; image: string; audio: string };
export type DeclaredResult = Student & {
  status: "declared";
  marks: number;
  maximum: number;
  scholarship: string | null;
  rank: number | null;
};
export type StudentResult = DeclaredResult | (Student & { status: "pending" | "absent" });
