"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import styles from "./HallTicketLink.module.css";

type Props = {
  className?: string;
  compact?: boolean;
  onClick?: () => void;
};

const hallTicketHash = "#hall-ticket";

export default function HallTicketLink({ className = "", compact = false, onClick }: Props) {
  const size = compact
    ? "min-h-11 gap-1.5 px-3 text-sm sm:gap-2 sm:px-5 sm:text-base"
    : "min-h-14 gap-3 px-6 text-lg sm:px-7";

  return (
    <Link
      href={`/${hallTicketHash}`}
      onClick={onClick}
      onNavigate={(event) => {
        if (window.location.pathname !== "/") return;

        const section = document.querySelector<HTMLElement>(hallTicketHash);
        if (!section) return;

        event.preventDefault();
        if (window.location.hash !== hallTicketHash) {
          window.history.pushState(null, "", hallTicketHash);
        }
        section.focus({ preventScroll: true });
        section.scrollIntoView({ block: "start", behavior: "instant" });
      }}
      className={`${styles.pulse} group relative inline-flex shrink-0 items-center justify-center rounded-xl bg-red-700 font-extrabold whitespace-nowrap text-white shadow-md shadow-red-950/20 hover:bg-red-800 active:bg-red-900 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-red-500 motion-safe:transition-colors ${size} ${className}`}
    >
      Hall Ticket
      <ArrowRight
        size={compact ? 17 : 22}
        strokeWidth={2.5}
        aria-hidden="true"
        className="shrink-0 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5"
      />
    </Link>
  );
}
