import { ArrowUpRight, BookOpenCheck, CalendarDays, Clock3, MessageSquareText } from "lucide-react";
import { postExamInfo } from "@/data/post-exam";
import { answerKeyId } from "@/lib/exam-anchor";
import { getClarificationFormUrl } from "@/lib/exam-lifecycle";

const steps = [
  { gu: "આન્સર કી જુઓ", en: "Check the official answer key.", background: "bg-[#D0E1FF]" },
  { gu: "તમારા જવાબો મેળવો", en: "Match your answers carefully.", background: "bg-[#C2D8FA]" },
  { gu: "પ્રશ્ન હોય તો સ્પષ્ટતા મોકલો", en: "Submit clarification if you have any doubt.", background: "bg-[#B4CDF4]" },
];

const actionClass = "flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-3 py-3 text-center text-sm font-bold leading-6 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-white sm:px-4 md:w-fit";
const actionLabelClass = "flex flex-wrap items-baseline justify-center gap-x-1.5";
const cardClass = "flex min-w-0 flex-col rounded-2xl border p-4 text-white sm:p-6 md:row-span-4 md:grid md:grid-rows-subgrid";
const iconClass = "grid size-12 shrink-0 place-items-center rounded-xl border border-white/30 bg-white/10 text-white";
const noteClass = "mt-3 rounded-xl border px-3 py-2.5 text-sm leading-6";

const resultDate = new Date(postExamInfo.resultPublicationAt);
const resultTimeZone = "Asia/Kolkata";
const formattedResultDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: resultTimeZone }).format(resultDate);
const formattedResultTime = new Intl.DateTimeFormat("en-US", {
  hour: "numeric", minute: "2-digit", timeZone: resultTimeZone,
}).format(resultDate);
const resultWeekdays = ["en-GB", "gu-IN"].map(
  (locale) => new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: resultTimeZone }).format(resultDate),
);

export default function PostExamExperience({ year, resultsOpen }: { year: string; resultsOpen: boolean }) {
  const clarificationUrl = getClarificationFormUrl(postExamInfo.clarificationFormUrl);

  return (
    <section
      aria-labelledby="post-exam-title"
      className="mx-auto max-w-7xl space-y-4 px-4 py-5 sm:space-y-6 sm:px-6 sm:py-8 lg:px-8 [&_[lang=gu]]:[font-family:'Noto_Sans_Gujarati','Nirmala_UI','Gujarati_Sangam_MN',Shruti,sans-serif]"
    >
      <header className="rounded-2xl border border-red-950/20 bg-[#B11226] px-5 py-5 text-white sm:px-8 sm:py-7 lg:px-10">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-white/35 bg-white/10 sm:size-12">
            <CalendarDays aria-hidden="true" className="size-6 sm:size-7" strokeWidth={1.75} />
          </span>
          <p className="text-xs leading-5 font-bold tracking-[0.1em] sm:text-sm">
            GENIUS 360° · SCHOLARSHIP EXAM {year}
          </p>
        </div>
        <h2 id="post-exam-title" className="mt-4">
          <span lang="gu" className="block text-xl leading-8 font-extrabold sm:text-2xl">
            {resultsOpen ? "પરીક્ષાનાં પરિણામો જાહેર થયાં છે." : "પરિણામ જાહેર થવાની તારીખ અને સમય"}
          </span>
          <span className="block text-sm leading-6 font-bold text-[#FFE5E8] sm:text-base">
            {resultsOpen ? "Exam results are now available." : "Results are scheduled for"}
          </span>
        </h2>
        {!resultsOpen && (
          <>
            <time dateTime={postExamInfo.resultPublicationAt} className="mt-3 block text-[clamp(1.875rem,6vw,3.75rem)] leading-tight font-extrabold tracking-tight tabular-nums">
              {formattedResultDate}
              <span className="mt-1 block text-xl sm:text-2xl">{formattedResultTime} IST</span>
            </time>
            <p className="mt-1 text-sm leading-6 font-semibold text-[#FFE5E8] sm:text-base">
              {resultWeekdays[0]} <span aria-hidden="true">·</span> <span lang="gu">{resultWeekdays[1]}</span>
            </p>
          </>
        )}
        <div className="mt-4 grid max-w-4xl gap-1 border-t border-white/30 pt-3 text-[#FFE5E8] sm:gap-x-6 md:grid-cols-2">
          <p lang="gu" className="text-base leading-7">
            તમામ વિદ્યાર્થીઓને ખૂબ ખૂબ શુભેચ્છાઓ!
          </p>
          <p className="text-sm leading-6 sm:text-base sm:leading-7">
            Best wishes to all our students!
          </p>
        </div>
      </header>

      <section aria-labelledby="post-exam-guide-title" className="rounded-2xl border border-[#ADC6EC] bg-[#E0EBFF] p-4 sm:p-6">
        <h3 id="post-exam-guide-title" className="text-[#102E60]">
          <span lang="gu" className="block text-xl leading-8 font-extrabold">હવે શું કરવું?</span>
          <span className="block text-sm leading-5 font-semibold">What should you do now?</span>
        </h3>
        <ol className="mt-3 grid gap-2.5 md:grid-cols-3" role="list">
          {steps.map((step, index) => (
            <li key={step.en} className={`${step.background} flex min-w-0 items-start gap-3 rounded-xl border border-[#93B5E6] px-3 py-3 sm:px-4`}>
              <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#174587] text-sm font-extrabold text-white">
                {index + 1}
              </span>
              <div className="min-w-0">
                <p lang="gu" className="text-base leading-7 font-bold text-[#102E60]">{step.gu}</p>
                <p className="mt-0.5 text-sm leading-6 text-[#193D76]">{step.en}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <div className="grid gap-4 md:grid-cols-2 md:gap-y-0">
        <article
          id={answerKeyId}
          tabIndex={-1}
          aria-labelledby="post-exam-answer-title"
          className={`${cardClass} scroll-mt-20 border-[#102E60] bg-[#123773] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-blue-800 sm:scroll-mt-24`}
        >
          <div className="flex items-center gap-3 border-b border-white/25 pb-3">
            <span className={iconClass}>
              <BookOpenCheck aria-hidden="true" size={25} strokeWidth={1.8} />
            </span>
            <h3 id="post-exam-answer-title" className="min-w-0">
              <span lang="gu" className="block text-xl leading-8 font-extrabold sm:text-2xl">ઓફિશિયલ આન્સર કી</span>
              <span className="block text-sm leading-6 font-bold text-[#DCE8FF]">Official Answer Key</span>
            </h3>
          </div>
          <div className="mt-3 flex-1 space-y-1.5">
            <p lang="gu" className="text-base leading-7 text-white">
              તમારા પેપરના સાચા જવાબો જોવા માટે નીચેના બટન પર ક્લિક કરો.
            </p>
            <p className="text-sm leading-6 text-[#DCE8FF]">Tap the button below to view the official answer keys.</p>
          </div>
          <a
            href={postExamInfo.answerKeysUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-describedby="answer-keys-publication"
            className={`${actionClass} mt-4 bg-white text-[#123773] hover:bg-[#DCE8FF]`}
          >
            <span className={actionLabelClass}>
              <span lang="gu">આન્સર કી જુઓ</span><span aria-hidden="true">/</span><span>View Answer Key</span>
            </span>
            <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          <div id="answer-keys-publication" className={`${noteClass} border-white/25 bg-[#0F2E62] text-[#DCE8FF]`}>
            <p lang="gu" className="font-semibold">નોંધ: આન્સર કી પ્રકાશિત થયા પછી ઉપલબ્ધ થશે.</p>
            <p>Note: Answer keys will appear after publication.</p>
          </div>
        </article>

        <article aria-labelledby="post-exam-clarification-title" className={`${cardClass} border-[#1D4895] bg-[#2455AD]`}>
          <div className="flex items-center gap-3 border-b border-white/25 pb-3">
            <span className={iconClass}>
              <MessageSquareText aria-hidden="true" size={25} strokeWidth={1.8} />
            </span>
            <h3 id="post-exam-clarification-title" className="min-w-0">
              <span lang="gu" className="block text-xl leading-8 font-extrabold sm:text-2xl">પ્રશ્ન સ્પષ્ટતા</span>
              <span className="block text-sm leading-6 font-bold text-[#DCE8FF]">Question Clarification</span>
            </h3>
          </div>
          <div className="mt-3 flex-1 space-y-1.5">
            <p lang="gu" className="text-base leading-7 text-white">
              કોઈ પ્રશ્ન અથવા જવાબ અંગે શંકા હોય તો સ્પષ્ટતા માટે રજૂઆત મોકલો.
            </p>
            <p className="text-sm leading-6 text-[#DCE8FF]">
              Submit a clarification if you have a doubt about a question or answer.
            </p>
          </div>
          {clarificationUrl ? (
            <>
              <a href={clarificationUrl} target="_blank" rel="noopener noreferrer"
                aria-describedby="clarification-form-guidance"
                className={`${actionClass} mt-4 bg-white text-[#163E86] hover:bg-[#DCE8FF]`}>
                <span className={actionLabelClass}>
                  <span lang="gu">રજૂઆત મોકલો</span><span aria-hidden="true">/</span><span>Submit Clarification</span>
                </span>
                <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              <div id="clarification-form-guidance" className={`${noteClass} border-white/30 bg-[#1D4895] text-[#DCE8FF]`}>
                <p lang="gu" className="font-semibold">દરેક પ્રશ્ન માટે અલગ ફોર્મ ભરો. આધારરૂપ પુરાવા ઉપલબ્ધ હોય તો અપલોડ કરી શકો છો.</p>
                <p>Submit a separate form for each question. You may attach supporting evidence if available.</p>
              </div>
            </>
          ) : (
            <>
              <button type="button" disabled aria-describedby="clarification-form-status"
                className={`${actionClass} mt-4 cursor-not-allowed border border-[#CDD5DF] bg-[#E9EDF2] text-[#3D4B5F]`}>
                <Clock3 aria-hidden="true" className="size-4 shrink-0" />
                <span className={actionLabelClass}>
                  <span lang="gu">ટૂંક સમયમાં</span><span aria-hidden="true">/</span><span>Coming Soon</span>
                </span>
              </button>
              <div id="clarification-form-status" className={`${noteClass} border-white/30 bg-[#1D4895] text-[#DCE8FF]`}>
                <p lang="gu" className="font-semibold">સ્પષ્ટતા ફોર્મ ટૂંક સમયમાં ઉપલબ્ધ થશે.</p>
                <p>Clarification form will be available shortly.</p>
              </div>
            </>
          )}
        </article>
      </div>
    </section>
  );
}
