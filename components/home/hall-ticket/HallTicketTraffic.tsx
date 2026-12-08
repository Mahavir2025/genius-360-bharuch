import { Clock3 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { focusClass, gujaratiClass, primaryButtonClass, secondaryButtonClass } from "./styles";

const guNumber = new Intl.NumberFormat("gu-IN-u-nu-gujr");

function waitLabels(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  const en = [minutes && `${minutes} minute${minutes === 1 ? "" : "s"}`, remainder && `${remainder} second${remainder === 1 ? "" : "s"}`];
  const gu = [minutes && `${guNumber.format(minutes)} મિનિટ`, remainder && `${guNumber.format(remainder)} સેકન્ડ`];
  return { en: en.filter(Boolean).join(" and "), gu: gu.filter(Boolean).join(" અને ") };
}

export default function HallTicketTraffic({ retryAt, onRetry, onChangeStudent }: {
  retryAt: number;
  onRetry: () => void;
  onChangeStudent: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const dialogRef = useRef<HTMLDialogElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const seconds = Math.max(0, Math.ceil((retryAt - now) / 1000));
  const wait = waitLabels(seconds);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    const update = () => {
      const current = Date.now();
      setNow(current);
      if (current >= retryAt) window.clearInterval(interval);
    };
    const interval = window.setInterval(update, 1000);
    return () => window.clearInterval(interval);
  }, [retryAt]);

  return (
    <>
      <p ref={statusRef} tabIndex={-1} className={`scroll-mt-24 rounded-xl bg-blue-50 p-3.5 text-sm font-semibold text-blue-950 ${focusClass}`}>
        {seconds > 0 ? `Hall ticket requests are temporarily limited. Try again in ${wait.en}.` : "You can try the hall ticket lookup again now."}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primaryButtonClass} disabled={seconds > 0} onClick={onRetry}>Try again</button>
        <button type="button" className={secondaryButtonClass} onClick={onChangeStudent}>Change Student</button>
      </div>

      <dialog ref={dialogRef} aria-labelledby="hall-ticket-traffic-title" aria-describedby="hall-ticket-traffic-en hall-ticket-traffic-gu"
        onClose={() => statusRef.current?.focus()}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-blue-100 bg-white p-5 text-slate-950 shadow-xl backdrop:bg-slate-950/55 sm:p-6">
        <span className="grid size-11 place-items-center rounded-xl bg-blue-50 text-blue-700">
          <Clock3 size={22} aria-hidden="true" />
        </span>
        <h4 id="hall-ticket-traffic-title" className="mt-3 text-xl font-bold tracking-tight">Please Try Again Shortly</h4>
        <p id="hall-ticket-traffic-en" className="mt-2 text-sm leading-6 text-slate-700">
          We are currently experiencing a high number of hall ticket requests. {seconds > 0 ? `Please try again after ${wait.en}.` : "Please try again now."}
        </p>
        <p id="hall-ticket-traffic-gu" lang="gu" className={`mt-3 border-t border-slate-200 pt-3 text-base leading-7 text-slate-700 ${gujaratiClass}`}>
          હાલમાં હોલ ટિકિટ માટે વધુ પ્રમાણમાં વિનંતીઓ આવી રહી છે. {seconds > 0 ? `કૃપા કરીને ${wait.gu} પછી ફરી પ્રયાસ કરો.` : "કૃપા કરીને હવે ફરી પ્રયાસ કરો."}
        </p>
        <button type="button" className={`mt-5 w-full ${primaryButtonClass}`} onClick={() => dialogRef.current?.close()}>Okay</button>
      </dialog>
    </>
  );
}
