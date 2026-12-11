export type ExamLifecycle =
  | { phase: "UPCOMING"; remainingSeconds: number }
  | { phase: "IN_PROGRESS" }
  | { phase: "COMPLETED" };

export function getExamLifecycle(
  now: number,
  countdownTarget: number,
  completionTime: number,
): ExamLifecycle {
  if (now >= completionTime) return { phase: "COMPLETED" };
  if (now >= countdownTarget) return { phase: "IN_PROGRESS" };
  return { phase: "UPCOMING", remainingSeconds: Math.ceil((countdownTarget - now) / 1000) };
}

export function getExamUpdateDelay(
  now: number,
  countdownTarget: number,
  completionTime: number,
) {
  if (now >= completionTime) return null;
  if (now >= countdownTarget) return completionTime - now;
  const untilNextSecond = (countdownTarget - now) % 1000 || 1000;
  return Math.min(untilNextSecond, completionTime - now);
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
