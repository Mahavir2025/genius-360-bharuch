import Navbar from "@/components/layout/Navbar";
import SyllabusHero from "@/components/syllabus/SyllabusHero";
import SyllabusGroups from "@/components/syllabus/SyllabusGroups";
import FinalCTA from "@/components/layout/FinalCTA";
import OfflineRegistrationLocation from "@/components/layout/OfflineRegistrationLocation";
import Footer from "@/components/layout/Footer";
export default function Home() {
  return (
    <>
      <Navbar />
      <main>
        <SyllabusHero />
        <SyllabusGroups />
        <FinalCTA />
        <OfflineRegistrationLocation />
        <Footer />
      </main>
    </>
  );
}
