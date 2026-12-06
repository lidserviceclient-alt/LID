import { Landmark, Store } from "lucide-react";

/**
 * Sous-pages de /partners (chemins relatifs à /partners ; routes déclarées dans App.jsx).
 * « Gestion » reste l'index : les liens existants vers /partners continuent de fonctionner.
 */
export const PARTNERS_SECTIONS = [
  { key: "gestion", label: "Gestion", description: "Inscriptions, vérification et statuts.", icon: Store, path: "", end: true },
  { key: "paiements", label: "Paiements", description: "Reversements de tous les partenaires.", icon: Landmark, path: "payments" }
];

export const PARTNER_PAYMENTS_PATH = "/partners/payments";
