export const focusClass =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";

export const gujaratiClass = "[font-family:'Noto_Sans_Gujarati','Nirmala_UI','Gujarati_Sangam_MN',Shruti,sans-serif]";

const buttonClass = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-center text-sm font-semibold motion-safe:transition-colors ${focusClass}`;

export const primaryButtonClass = `${buttonClass} bg-blue-700 text-white shadow-sm hover:bg-blue-800 aria-disabled:cursor-wait aria-disabled:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600 disabled:shadow-none`;

export const secondaryButtonClass = `${buttonClass} border border-blue-200 bg-white text-blue-800 hover:bg-blue-50`;

export const controlClass = `min-h-12 w-full min-w-0 rounded-xl border border-slate-500 bg-white px-3 text-base text-slate-950 placeholder:text-slate-500 aria-invalid:border-red-700 ${focusClass}`;
