"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { answerKeyId, focusExamAnchor } from "@/lib/exam-anchor";
import { useExamPhase } from "./ExamLifecycleProvider";
import { useResultPublication } from "@/components/home/results/PublicationProvider";
import { resultsId } from "@/lib/results/contracts";

type Props = {
  className?: string;
  compact?: boolean;
  onClick?: () => void;
};

export default function ExamResourceLink({ className = "", compact = false, onClick }: Props) {
  const phase = useExamPhase();
  const resultsOpen = useResultPublication()?.open === true;
  const targetId = resultsOpen ? resultsId : phase === "POST_EXAM" ? answerKeyId : "hall-ticket";
  const label = resultsOpen ? "Check Result" : phase === "POST_EXAM" ? "Answer Key" : "Hall Ticket";
  const hash = "#" + targetId;
  const size = compact
    ? "min-h-12 gap-1.5 px-2.5 text-sm sm:gap-2 sm:px-5 sm:text-base"
    : "min-h-14 gap-3 px-6 text-lg sm:px-7";
  const classes = "inline-flex shrink-0 items-center justify-center rounded-xl bg-red-700 font-extrabold whitespace-nowrap text-white shadow-sm hover:bg-red-800 active:bg-red-900 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-red-500 motion-safe:transition-colors " + size + " " + className;
  const arrow = <ArrowRight size={compact ? 17 : 22} strokeWidth={2.5} aria-hidden="true" className="shrink-0" />;

  if (!phase && !resultsOpen) {
    return <span aria-hidden="true" className={classes + " invisible"}><span>Exam links</span>{arrow}</span>;
  }

  return (
    <Link
      href={"/" + hash}
      scroll={targetId !== answerKeyId}
      onClick={onClick}
      onNavigate={(event) => {
        if (window.location.pathname !== "/") return;

        const target = document.getElementById(targetId);
        if (!target) return;

        event.preventDefault();
        if (window.location.hash !== hash) window.history.pushState(null, "", hash);
        focusExamAnchor(target);
      }}
      className={classes}
    >
      {label}
      {arrow}
    </Link>
  );
}
