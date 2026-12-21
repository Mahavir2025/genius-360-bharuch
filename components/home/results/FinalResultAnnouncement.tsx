import styles from "./results.module.css";

export default function FinalResultAnnouncement() {
  return (
    <aside className={styles.finalAnnouncement} aria-label="Scholarship and rank announcement" data-final-result-announcement>
      <p lang="gu">
        <strong>નોંધ:</strong>{" "}શિષ્યવૃત્તિની વિગતો અને વિદ્યાર્થીઓના અંતિમ ક્રમાંક (રેન્ક){" "}
        <time dateTime="2026-12-24">ગુરુવાર, ૨૪ ડિસેમ્બર ૨૦૨૬</time>ના રોજ જાહેર કરવામાં આવશે.
      </p>
      <p lang="en">
        <strong>Note:</strong>{" "}Scholarship details and final student ranks will be displayed on{" "}
        <time dateTime="2026-12-24">Thursday, 24/12/2026</time>.
      </p>
    </aside>
  );
}
