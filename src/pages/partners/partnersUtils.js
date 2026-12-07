import { getAuthenticatedUser } from "../../services/auth.js";

export const STATUS_OPTIONS = [
  { value: "ALL", label: "Tous" },
  { value: "UNDER_REVIEW", label: "En revue" },
  { value: "VERIFIED", label: "Approuvés" },
  { value: "REJECTED", label: "Refusés" },
  { value: "STEP_1_PENDING", label: "Étape 1" },
  { value: "STEP_2_PENDING", label: "Étape 2" },
  { value: "STEP_3_PENDING", label: "Étape 3" },
  { value: "STEP_4_PENDING", label: "Étape 4" }
];

export const PARTNER_SETTLEMENT_OPTIONS = [
  { value: "DEDUCT_SHIPPING_AND_RETURN_COST", label: "Facturation livraison (uniquement)" }
];

export const PARTNER_PAYOUT_WITHDRAW_OPTIONS = [
  { value: "", label: "Reversement désactivé" },
  { value: "orange-money-ci", label: "Orange Money Côte d'Ivoire" },
  { value: "mtn-ci", label: "MTN Côte d'Ivoire" },
  { value: "wave-ci", label: "Wave Côte d'Ivoire" },
  { value: "orange-money-senegal", label: "Orange Money Sénégal" },
  { value: "wave-senegal", label: "Wave Sénégal" }
];

export const formatDate = (value) => {
  if (!value) return "-";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "-";
  return dt.toLocaleString("fr-FR");
};

export const formatMoney = (value) => {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "-";
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "XOF", maximumFractionDigits: 0 }).format(amount);
};

/**
 * Deduction « livraison » du reversement : depuis la grille par zone, seuls les frais de ramassage option B (partenaire ->
 * entrepot, + TVA si validee) sont deduits ; shippingAllocation (ancienne part de livraison) reste affichee pour l'historique.
 */
export const collectionFee = (row) => {
  const fee = Number(row?.collectionFeeAmount);
  const vat = Number(row?.collectionFeeVatAmount);
  const legacy = Number(row?.shippingAllocation);
  return (Number.isFinite(fee) ? fee : 0) + (Number.isFinite(vat) ? vat : 0) + (Number.isFinite(legacy) ? legacy : 0);
};

export const computePartnerPayoutAmount = (row) => {
  const netAmount = Number(row?.netAmount);
  if (Number.isFinite(netAmount)) return netAmount;
  const grossAmount = Number(row?.grossAmount);
  const shipping = collectionFee(row);
  const returnCost = Number(row?.returnCostAllocation);
  const margin = commissionTtc(row);
  if (!Number.isFinite(grossAmount)) return null;
  return Math.max(
    0,
    grossAmount
      - (Number.isFinite(shipping) ? shipping : 0)
      - (Number.isFinite(returnCost) ? returnCost : 0)
      - (Number.isFinite(margin) ? margin : 0)
  );
};

export const vatPercentLabel = (row) => {
  const rate = Number(row?.commissionVatPercent);
  return Number.isFinite(rate) && rate > 0 ? `${Math.round((rate > 1 ? rate : rate * 100) * 100) / 100} %` : "18 %";
};

export const commissionTtc = (row) => {
  const total = Number(row?.commissionTotalAmount);
  return Number.isFinite(total) && total > 0 ? total : Number(row?.marginAmount);
};

export const toDateTimeLocalValue = (value) => {
  if (!value) return "";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "";
  const year = dt.getFullYear();
  const month = `${dt.getMonth() + 1}`.padStart(2, "0");
  const day = `${dt.getDate()}`.padStart(2, "0");
  const hours = `${dt.getHours()}`.padStart(2, "0");
  const minutes = `${dt.getMinutes()}`.padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
};

export const statusUi = (status) => {
  const s = `${status || ""}`.trim().toUpperCase();
  if (s === "VERIFIED") return { label: "Approuvé", variant: "success" };
  if (s === "UNDER_REVIEW") return { label: "En revue", variant: "warning" };
  if (s === "REJECTED") return { label: "Refusé", variant: "destructive" };
  if (s.startsWith("STEP_")) return { label: "En inscription", variant: "neutral" };
  return { label: s || "-", variant: "outline" };
};

// Dérogation : motif minimal (aligné sur le backend) et saisie de confirmation renforcée (même principe que les paramètres critiques).
export const OVERRIDE_REASON_MIN = 15;
export const OVERRIDE_REASON_MAX = 1000;
export const OVERRIDE_CONFIRM_WORD = "VALIDER";
// Commentaire de refus : limite de la colonne registration_review_comment (varchar 2000).
export const REJECT_COMMENT_MAX = 2000;

// Texte libre long : retour à la ligne forcé (même les chaînes sans espace), conteneur contraint pour les grilles/flex.
export const WRAP_TEXT = "min-w-0 break-words [overflow-wrap:anywhere]";

export const canOverrideDocuments = () => {
  const roles = getAuthenticatedUser()?.roles ?? [];
  // Rôles inconnus (jeton sans claim) : on laisse tenter, le backend reste l'autorité (403 PARTNER_OVERRIDE_FORBIDDEN).
  return roles.length === 0 || roles.some((r) => `${r}`.replace(/^ROLE_/, "") === "SUPER_ADMIN");
};

export const overrideBadgeTitle = (detail) => {
  const parts = ["Validé avec dérogation (dossier incomplet)"];
  if (detail?.overrideReason) parts.push(`Motif : ${detail.overrideReason}`);
  if (detail?.overrideBy) parts.push(`Par : ${detail.overrideBy}`);
  if (detail?.overrideAt) parts.push(`Le : ${formatDate(detail.overrideAt)}`);
  if (Array.isArray(detail?.overrideMissingItems) && detail.overrideMissingItems.length > 0) {
    parts.push(`Pièces manquantes : ${detail.overrideMissingItems.join(", ")}`);
  }
  return parts.join("\n");
};

export const payoutUi = (status) => {
  const normalized = `${status || ""}`.trim().toUpperCase();
  if (normalized === "PAID_MANUAL") {
    return { label: "Paiement manuel effectué", variant: "success" };
  }
  if (normalized === "DIRECT_PAID") {
    return { label: "Paiement direct effectué", variant: "success" };
  }
  if (normalized === "DIRECT_FAILED") {
    return { label: "Paiement direct en échec", variant: "destructive" };
  }
  if (normalized === "SCHEDULED" || normalized === "ELIGIBLE") {
    return { label: "Paiement programmé", variant: "warning" };
  }
  if (normalized === "SCHEDULED_PAID" || normalized === "PAID_AUTOMATIC") return { label: "Paiement programmé effectué", variant: "success" };
  if (normalized === "SCHEDULED_FAILED" || normalized === "FAILED_AUTOMATIC") return { label: "Paiement programmé en échec", variant: "destructive" };
  if (normalized === "CANCELLED_MANUAL" || normalized === "FAILED_MANUAL") {
    return { label: "Annulation manuelle", variant: "outline" };
  }
  if (normalized === "AWAITING_DELIVERY") return { label: "En attente de livraison", variant: "neutral" };
  if (normalized === "CANCELLED_ORDER") return { label: "Commande annulée", variant: "outline" };
  if (normalized === "PENDING_WINDOW") return { label: "Fenêtre de retour en cours", variant: "neutral" };
  if (normalized === "RETURN_ADJUSTED") return { label: "Retour en cours — bloqué", variant: "outline" };
  return { label: normalized || "-", variant: "outline" };
};

export const partnerDisplayName = (partner) =>
  `${partner?.firstName || ""} ${partner?.lastName || ""}`.trim() || partner?.shopName || "-";

export const orderLabel = (row) => row?.orderNumber || (row?.orderId ? `ORD-${row.orderId}` : "-");

/** Statuts de reversement après lesquels aucune action de paiement n'a de sens (fermé) ou déjà annulé. */
export const CLOSED_PAYOUT_STATUSES = ["DIRECT_PAID", "SCHEDULED_PAID", "PAID_MANUAL", "RETURN_ADJUSTED", "PAID_AUTOMATIC", "AWAITING_DELIVERY", "CANCELLED_ORDER"];
export const CANCELLED_PAYOUT_STATUSES = ["CANCELLED_MANUAL", "FAILED_MANUAL"];

/**
 * Message compréhensible pour une erreur de la page « Ordre d'affichage ». Le serveur renvoie déjà un message en
 * français pour les refus métier (position prise, partenaire masqué, position invalide) : on le garde, sinon repli.
 */
export const displayOrderErrorMessage = (err) => {
  const key = err?.errorKey;
  if (err?.status === 404) return "Ce partenaire n'existe plus. Rechargez la liste.";
  if (key === "DISPLAY_POSITION_TAKEN" || key === "PARTNER_NOT_VISIBLE" || key === "DISPLAY_POSITION_INVALID") {
    return err.message;
  }
  if (err?.status === 409) return "Cette position est déjà attribuée à un autre partenaire. Retirez-la d'abord ou choisissez-en une autre.";
  return err?.message && !/^Request failed/.test(err.message) ? err.message : "L'opération n'a pas abouti. Réessayez dans un instant.";
};
