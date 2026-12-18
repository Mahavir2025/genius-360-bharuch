export const provisionalNoticeEndsAt = "2026-12-21T12:00:00+05:30";

export function formatStandard(standard: string) {
  const trimmed = standard.trim();
  return trimmed.replace(/^(?:(?:standard|std)\.?\s*(?=\d|\b))+/i, "").trim() || trimmed;
}
