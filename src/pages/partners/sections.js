import { ClipboardCheck, Landmark, ListOrdered, Percent, Store } from "lucide-react";

/** Sous-pages statiques de /partners : tout autre segment unique est l'identifiant d'un partenaire (fiche). */
const STATIC_SEGMENTS = ["requests", "demandes", "payments", "paiements", "reversements", "commission", "display-order"];

/** true pour la fiche /partners/:partnerId (la section « Partenaires » reste active). */
export const isPartnerProfilePath = (pathname) => {
  const match = /^\/partners\/([^/]+)\/?$/.exec(`${pathname || ""}`);
  return Boolean(match) && !STATIC_SEGMENTS.includes(decodeURIComponent(match[1]));
};

/**
 * Sous-pages de /partners (chemins relatifs à /partners ; routes déclarées dans App.jsx).
 * « Partenaires » reste l'index : les liens existants vers /partners continuent de fonctionner.
 */
export const PARTNERS_SECTIONS = [
  { key: "partenaires", label: "Partenaires", description: "Liste, statuts, fiches et blocage.", icon: Store, path: "", end: true, activeWhen: isPartnerProfilePath },
  { key: "demandes", label: "Demandes à vérifier", description: "Dossiers soumis, du plus ancien au plus récent.", icon: ClipboardCheck, path: "requests" },
  { key: "paiements", label: "Paiements", description: "Reversements de tous les partenaires.", icon: Landmark, path: "payments" },
  { key: "reversements", label: "Reversements", description: "Commission LID et frais de transaction retenus avant reversement.", icon: Percent, path: "reversements" },
  { key: "ordre", label: "Ordre d'affichage", description: "Ordre des boutiques sur le site.", icon: ListOrdered, path: "display-order" }
];

export const PARTNER_REQUESTS_PATH = "/partners/requests";
export const PARTNER_PAYMENTS_PATH = "/partners/payments";
export const PARTNER_COMMISSION_PATH = "/partners/reversements";
export const PARTNER_DISPLAY_ORDER_PATH = "/partners/display-order";
