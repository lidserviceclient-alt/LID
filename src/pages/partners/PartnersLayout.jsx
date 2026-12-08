import SubPageLayout from "../../components/ui/SubPageLayout.jsx";
import { PARTNERS_SECTIONS } from "./sections.js";

/**
 * Coquille de /partners : titre, navigation entre sous-sections (Gestion / Paiements / Commission et frais / Ordre d'affichage) et contenu via <Outlet />.
 * Mise en page partagée : components/ui/SubPageLayout.jsx (même mécanisme que /settings et /returns).
 */
export default function PartnersLayout() {
  return (
    <SubPageLayout
      title="Partenaires"
      subtitle="Inscriptions, vérification, reversements, commission et ordre d'affichage des partenaires."
      basePath="/partners"
      sections={PARTNERS_SECTIONS}
      storageKey="partners"
      navLabel="Sections des partenaires"
    />
  );
}
