"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { pendingLabel, type DeclaredResult, type StudentResult } from "@/lib/results/contracts";
import { resultArtwork } from "@/lib/results/artwork";
import { createResultPng, resultFilename } from "@/lib/results/png";
import styles from "./results.module.css";

export function resultTitle(result: StudentResult) {
  if (result.status === "absent") return "Student Absent";
  if (result.status === "pending") return "Result Yet to Be Declared";
  return resultArtwork.title;
}

export default function ResultPreview({ result, findAnother }: { result: StudentResult; findAnother: () => void }) {
  const [image, setImage] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (result.status !== "declared") return;
    let active = true;
    let url: string | undefined;
    createResultPng(result).then((blob) => {
      if (!active) return;
      url = URL.createObjectURL(blob);
      setImage(url);
    }).catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [result, retry]);

  return (
    <>
      <div className={styles.scrollBody}>
        <p className="text-lg font-extrabold break-words text-[#102e60]">{result.name}</p>
        <p className="text-sm text-slate-700">Seat {result.seatNumber} <span aria-hidden="true">·</span> Standard {result.standard}</p>
        {result.status === "absent" && <p lang="gu" className="mt-4 font-semibold">વિદ્યાર્થી પરીક્ષામાં ગેરહાજર હતા.</p>}
        {result.status === "pending" && <p lang="gu" className="mt-4 font-semibold">પરિણામ ટૂંક સમયમાં જાહેર થશે.</p>}
        {result.status === "declared" && (
          <>
            <Summary result={result} />
            {image && (
              // The preview and download intentionally share this exact client-generated PNG.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={image} width={resultArtwork.width} height={resultArtwork.height}
                alt={resultArtwork.title + " artwork for " + result.name + ". The result details are listed above."}
                className={styles.artwork} />
            )}
            {!image && (failed ? (
              <div role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-950">
                Image creation failed. Your result is shown above.
                <button type="button" className="block min-h-11 font-bold underline"
                  onClick={() => { setFailed(false); setRetry(retry + 1); }}>Retry image</button>
              </div>
            ) : <p className="mt-4 text-sm" role="status">Preparing result image…</p>)}
          </>
        )}
      </div>
      <div className={styles.dialogFooter}>
        {image && (
          <>
            <a href={image} download={resultFilename(result.seatNumber)} className={styles.primary}>
              <Download className="size-5" aria-hidden="true" />
              <span>Download Result (PNG) <span lang="gu" className="block text-xs">પરિણામ ડાઉનલોડ કરો</span></span>
            </a>
            <p className="text-center text-xs leading-5 text-slate-700">
              <a href={image} target="_blank" rel="noopener noreferrer" className="inline-block py-2 font-bold text-blue-800 underline">Open PNG</a>
              {" "}to press and hold the image to save it.
            </p>
          </>
        )}
        <button type="button" className={styles.secondary} onClick={findAnother}>Find Another Student</button>
      </div>
    </>
  );
}

function Summary({ result }: { result: DeclaredResult }) {
  return (
    <dl aria-label="Result summary" className={styles.summary}>
      <div><dt>Marks Obtained</dt><dd>{result.marks} / {result.maximum}</dd></div>
      <div><dt>Scholarship</dt><dd>{result.scholarship ?? pendingLabel}</dd></div>
      <div><dt>Rank</dt><dd>{result.rank ?? pendingLabel}</dd></div>
    </dl>
  );
}
