import { Landmark, ListOrdered, Percent, Store } from "lucide-react";

/**
 * Sous-pages de /partners (chemins relatifs à /partners ; routes déclarées dans App.jsx).
 * « Gestion » reste l'index : les liens existants vers /partners continuent de fonctionner.
 */
export const PARTNERS_SECTIONS = [
  { key: "gestion", label: "Gestion", description: "Inscriptions, vérification et statuts.", icon: Store, path: "", end: true },
  { key: "paiements", label: "Paiements", description: "Reversements de tous les partenaires.", icon: Landmark, path: "payments" },
  { key: "commission", label: "Commission et frais", description: "Commission LID et frais de transaction retenus avant reversement.", icon: Percent, path: "commission" },
  { key: "ordre", label: "Ordre d'affichage", description: "Ordre des boutiques sur le site.", icon: ListOrdered, path: "display-order" }
];

export const PARTNER_PAYMENTS_PATH = "/partners/payments";
export const PARTNER_COMMISSION_PATH = "/partners/commission";
export const PARTNER_DISPLAY_ORDER_PATH = "/partners/display-order";
