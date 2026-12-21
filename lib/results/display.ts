export function formatStandard(standard: string) {
  const trimmed = standard.trim();
  return trimmed.replace(/^(?:(?:standard|std)\.?\s*(?=\d|\b))+/i, "").trim() || trimmed;
}
