"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Award, Download, FileChartColumnIncreasing, Medal, Search } from "lucide-react";
import { pendingLabel, type DeclaredResult, type StudentResult } from "@/lib/results/contracts";
import { resultArtwork } from "@/lib/results/artwork";
import { formatStandard } from "@/lib/results/display";
import { createResultPng, resultFilename } from "@/lib/results/png";
import FinalResultAnnouncement from "./FinalResultAnnouncement";
import styles from "./results.module.css";

export function resultTitle(result: StudentResult) {
  if (result.status === "absent") return "Student Absent";
  if (result.status === "pending") return "Result Yet to Be Declared";
  return "Final Result";
}

export default function ResultPreview({ result, findAnother }: {
  result: StudentResult; findAnother: () => void;
}) {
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
      <div className={styles.scrollBody} data-result-preview>
        <div className={result.status === "declared" ? styles.previewLayout : styles.previewDetails}>
          <div className={styles.previewDetails}>
            <div className={styles.studentProfile}>
              <h3>{result.name}</h3>
              <dl aria-label="Student information">
                <div><dt>Seat Number</dt><dd>{result.seatNumber}</dd></div>
                <div><dt>Standard</dt><dd>{formatStandard(result.standard)}</dd></div>
              </dl>
            </div>
            {result.status === "absent" && <p lang="gu" className={styles.studentMessage}>વિદ્યાર્થી પરીક્ષામાં ગેરહાજર હતા.</p>}
            {result.status === "pending" && <p lang="gu" className={styles.studentMessage}>પરિણામ ટૂંક સમયમાં જાહેર થશે.</p>}
            {result.status === "declared" && <Summary result={result} />}
            {result.status === "declared" && <FinalResultAnnouncement />}
          </div>
          {result.status === "declared" && (
            <figure className={styles.artworkFrame}>
              {image && (
                // The preview and download intentionally share the same client-generated PNG.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={image} width={resultArtwork.width} height={resultArtwork.height}
                  alt={"Exam result artwork for " + result.name}
                  className={styles.artwork} />
              )}
              {!image && (failed ? (
                <div role="alert" className={styles.notice}>
                  Image creation failed. Your result is available in this dialog.
                  <button type="button" className="block min-h-11 font-bold underline"
                    onClick={() => { setFailed(false); setRetry(retry + 1); }}>Retry image</button>
                </div>
              ) : <p className={styles.artworkLoading} role="status">Preparing result image…</p>)}
            </figure>
          )}
        </div>
      </div>
      <div className={styles.dialogFooter}>
        {image && <a href={image} download={resultFilename(result.seatNumber)} className={styles.download}>
          <Download size={20} aria-hidden="true" />
          <span>Download Result (PNG) <span lang="gu">પરિણામ ડાઉનલોડ કરો</span></span>
        </a>}
        <div className={styles.previewActions}>
          {image && <a href={image} target="_blank" rel="noopener noreferrer" className={styles.secondary}>
            <ArrowUpRight size={17} aria-hidden="true" /> Open Full-size PNG
          </a>}
          <button type="button" className={styles.secondary} onClick={findAnother}>
            <Search size={17} aria-hidden="true" /> Find Another Student
          </button>
        </div>
      </div>
    </>
  );
}

function Summary({ result }: { result: DeclaredResult }) {
  return (
    <dl aria-label="Result summary" className={styles.summary}>
      <div className={styles.marks}>
        <dt><FileChartColumnIncreasing aria-hidden="true" size={15} /> Marks Obtained</dt>
        <dd>{result.marks}<span>out of {result.maximum}</span></dd>
      </div>
      <div className={styles.scholarship}>
        <dt><Award aria-hidden="true" size={15} /> Scholarship</dt>
        <dd className={result.scholarship === null ? styles.pendingValue : undefined}>{result.scholarship ?? "Selected"}</dd>
      </div>
      <div className={styles.rank}>
        <dt><Medal aria-hidden="true" size={15} /> Rank</dt>
        <dd className={result.rank === null ? styles.pendingValue : undefined}>{result.rank ?? pendingLabel}</dd>
      </div>
    </dl>
  );
}
