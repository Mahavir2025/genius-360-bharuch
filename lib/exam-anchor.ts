export const answerKeyId = "answer-key";

export function focusExamAnchor(target: HTMLElement) {
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "start", behavior: "instant" });
}
