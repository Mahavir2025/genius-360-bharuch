import { TriangleAlert } from "lucide-react";
import { gujaratiClass } from "./styles";

export default function HallTicketPrintNotice() {
  return (
    <section aria-labelledby="hall-ticket-print-title" className="mt-5 rounded-xl border border-rose-200 border-l-4 border-l-red-600 bg-rose-50 p-3.5 sm:p-5">
      <div className="flex items-center gap-2 text-red-800">
        <TriangleAlert size={20} className="shrink-0" aria-hidden="true" />
        <h4 id="hall-ticket-print-title" className="text-xs font-extrabold tracking-wide sm:text-sm">IMPORTANT — COMPULSORY</h4>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-2 xl:gap-5">
        <div className="min-w-0">
          <p className="text-base font-bold leading-snug text-slate-950">Bring a printed copy of your hall ticket.</p>
          <p className="mt-1 text-sm leading-6 text-slate-700">Every student must bring a physical printout (hard copy) of the hall ticket to the examination centre. A digital copy on a mobile phone will not be accepted.</p>
        </div>
        <div lang="gu" className={`min-w-0 border-t border-rose-200 pt-3 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-5 ${gujaratiClass}`}>
          <p className="text-sm leading-6 font-bold text-red-800">ખાસ સૂચના — ફરજિયાત</p>
          <p className="text-base leading-7 font-bold text-slate-950">હોલ ટિકિટની પ્રિન્ટઆઉટ સાથે લાવવી ફરજિયાત છે.</p>
          <p className="mt-1 text-base leading-7 text-slate-700">દરેક વિદ્યાર્થીએ પરીક્ષા કેન્દ્ર પર હોલ ટિકિટની પ્રિન્ટઆઉટ (હાર્ડ કોપી) ફરજિયાત સાથે લાવવાની રહેશે. મોબાઇલમાં રહેલી ડિજિટલ હોલ ટિકિટ માન્ય ગણાશે નહીં.</p>
        </div>
      </div>

      <div className="mt-3 border-t border-rose-200 pt-3 text-sm font-semibold text-red-900">
        <p>Download → Print → Bring to Exam</p>
        <p lang="gu" className={`mt-1 leading-6 ${gujaratiClass}`}>ડાઉનલોડ કરો → પ્રિન્ટ કાઢો → પરીક્ષામાં સાથે લાવો</p>
      </div>
    </section>
  );
}
