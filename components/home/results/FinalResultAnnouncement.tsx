import { scholarshipNotice } from "@/lib/results/display";
import styles from "./results.module.css";

export default function FinalResultAnnouncement() {
  return (
    <aside className={styles.finalAnnouncement} aria-label="Scholarship and cash prize notice" data-final-result-announcement>
      <p lang="gu">
        <strong>નોંધ:</strong>{" "}શિષ્યવૃત્તિ <time dateTime={scholarshipNotice.dateTime}>૩૧ જાન્યુઆરી ૨૦૨૭</time> સુધી માન્ય રહેશે.{" "}
        રોકડ પુરસ્કાર માટે પસંદ થયેલા વિદ્યાર્થીઓને આગળની પ્રક્રિયા અંગે ટૂંક સમયમાં જાણ કરવામાં આવશે.{" "}
        તમારી સિદ્ધિ સોશિયલ મીડિયા પર શેર કરો!
      </p>
      <p lang="en">
        <strong>Note:</strong>{" "}{scholarshipNotice.opening}<time dateTime={scholarshipNotice.dateTime}>{scholarshipNotice.date}</time>.{" "}
        {scholarshipNotice.prizes}{" "}{scholarshipNotice.share}
      </p>
    </aside>
  );
}
