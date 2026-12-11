export type ExamLifecycle =
  | { phase: "UPCOMING"; remainingSeconds: number }
  | { phase: "EXAM_DAY" }
  | { phase: "POST_EXAM" };

export function getExamLifecycle(
  now: number,
  countdownTarget: number,
  publicationTime: number,
): ExamLifecycle {
  if (now >= publicationTime) return { phase: "POST_EXAM" };
  if (now >= countdownTarget) return { phase: "EXAM_DAY" };
  return { phase: "UPCOMING", remainingSeconds: Math.ceil((countdownTarget - now) / 1000) };
}

export function getExamUpdateDelay(
  now: number,
  countdownTarget: number,
  publicationTime: number,
) {
  if (now >= publicationTime) return null;
  if (now >= countdownTarget) return publicationTime - now;
  const untilNextSecond = (countdownTarget - now) % 1000 || 1000;
  return Math.min(untilNextSecond, publicationTime - now);
}

export function getClarificationFormUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.username || url.password) return null;
    if (url.origin === "https://docs.google.com" &&
        /^\/forms\/(?:u\/\d+\/)?d\/(?:e\/)?[\w-]+\/viewform\/?$/.test(url.pathname)) {
      return url.href;
    }
    if (url.origin === "https://forms.gle" && /^\/[\w-]+\/?$/.test(url.pathname)) {
      return url.href;
    }
  } catch {
    return null;
  }
  return null;
}
