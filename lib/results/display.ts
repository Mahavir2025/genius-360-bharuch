export function formatStandard(standard: string) {
  const trimmed = standard.trim();
  return trimmed.replace(/^(?:(?:standard|std)\.?\s*(?=\d|\b))+/i, "").trim() || trimmed;
}

export const scholarshipNotice = {
  dateTime: "2027-01-31",
  date: "31 January 2027",
  opening: "The scholarship is valid until ",
  prizes: "Students selected for cash prizes will be contacted shortly regarding the next steps.",
  share: "Celebrate your achievement and share it on social media!",
} as const;
