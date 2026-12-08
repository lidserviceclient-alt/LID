import { useEffect, useMemo, useState } from "react";
import SubPageLayout from "../../components/ui/SubPageLayout.jsx";
import { backofficeApi } from "../../services/api.js";
import { PARTNERS_SECTIONS } from "./sections.js";
import { PARTNERS_CHANGED_EVENT } from "./hooks/usePartnersList.js";

/**
 * Coquille de /partners : titre, navigation entre sous-sections (Partenaires / Demandes à vérifier / Paiements /
 * Reversements / Ordre d'affichage) et contenu via <Outlet />. La section « Demandes à vérifier » affiche le nombre de
 * dossiers en attente (rechargé après chaque décision). Mise en page partagée : components/ui/SubPageLayout.jsx.
 */
export default function PartnersLayout() {
  const [pending, setPending] = useState(null);

  useEffect(() => {
    let active = true;
    const load = () => {
      backofficeApi
        .partnerStatusCounts()
        .then((res) => active && setPending(Number(res?.underReview) || 0))
        .catch(() => active && setPending(null));
    };
    load();
    window.addEventListener(PARTNERS_CHANGED_EVENT, load);
    return () => {
      active = false;
      window.removeEventListener(PARTNERS_CHANGED_EVENT, load);
    };
  }, []);

  const sections = useMemo(
    () => PARTNERS_SECTIONS.map((s) => (s.key === "demandes" && pending ? { ...s, badge: pending } : s)),
    [pending]
  );

  return (
    <SubPageLayout
      title="Partenaires"
      subtitle="Dossiers, statuts et blocage, reversements, commission et ordre d'affichage des partenaires."
      basePath="/partners"
      sections={sections}
      storageKey="partners"
      navLabel="Sections des partenaires"
    />
  );
}
