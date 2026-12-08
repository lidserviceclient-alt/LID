import { getAuthenticatedUser } from "../../services/auth.js";

/**
 * États de gestion (filtre et onglets de la liste) : disjoints, le blocage prime sur le statut d'inscription.
 * `countKey` : champ de GET /partners/status-counts.
 */
export const STATE_TABS = [
  { value: "", label: "Tous", countKey: "all" },
  { value: "VERIFIED", label: "Validés", countKey: "verified", hint: "Visibles sur le site" },
  { value: "UNDER_REVIEW", label: "À vérifier", countKey: "underReview", hint: "Dossier soumis" },
  { value: "IN_PROGRESS", label: "Inscription en cours", countKey: "inProgress" },
  { value: "REJECTED", label: "Refusés", countKey: "rejected" },
  { value: "BLOCKED", label: "Bloqués", countKey: "blocked", hint: "Masqués du site, connexion refusée" }
];

export const STATE_VALUES = STATE_TABS.map((t) => t.value).filter(Boolean);

/** Ancien paramètre ?status= (statut d'inscription) vers l'état de gestion : les liens existants restent valides. */
export const legacyStatusToState = (status) => {
  const s = `${status || ""}`.trim().toUpperCase();
  if (!s || s === "ALL") return "";
  if (s.startsWith("STEP_")) return "IN_PROGRESS";
  return STATE_VALUES.includes(s) ? s : "";
};

export const stateUi = (state) => {
  const s = `${state || ""}`.trim().toUpperCase();
  if (s === "VERIFIED") return { label: "Validé", variant: "success" };
  if (s === "UNDER_REVIEW") return { label: "À vérifier", variant: "warning" };
  if (s === "REJECTED") return { label: "Refusé", variant: "destructive" };
  if (s === "BLOCKED") return { label: "Bloqué", variant: "destructive" };
  if (s === "IN_PROGRESS") return { label: "Inscription en cours", variant: "neutral" };
  return { label: s || "-", variant: "outline" };
};

/** Étape d'inscription lisible (« Étape 2 sur 4 »), ou null hors inscription. */
export const registrationStepLabel = (status) => {
  const match = /^STEP_(\d)_PENDING$/.exec(`${status || ""}`.trim().toUpperCase());
  return match ? `Étape ${match[1]} sur 4` : null;
};

export const partnerProfilePath = (partnerId, tab) =>
  `/partners/${encodeURIComponent(partnerId)}${tab ? `?tab=${encodeURIComponent(tab)}` : ""}`;

// Blocage : motif obligatoire (aligné sur le backend : 10 à 1000 caractères).
export const BLOCK_REASON_MIN = 10;
export const BLOCK_REASON_MAX = 1000;

/** Message compréhensible pour une erreur de blocage / déblocage / chargement de fiche. */
export const partnerActionErrorMessage = (err, fallback = "L'opération n'a pas abouti. Réessayez dans un instant.") => {
  const key = err?.errorKey;
  if (err?.status === 404) return "Ce partenaire n'existe plus ou son identifiant est incorrect.";
  if (key === "PARTNER_BLOCK_REASON_REQUIRED" || key === "PARTNER_REASON_TOO_LONG") return err.message;
  if (key === "PARTNER_ALREADY_BLOCKED") return "Ce partenaire a déjà été bloqué (peut-être par un autre administrateur). La fiche a été rechargée.";
  if (key === "PARTNER_NOT_BLOCKED") return "Ce partenaire n'est plus bloqué (peut-être débloqué par un autre administrateur). La fiche a été rechargée.";
  if (err?.message && !/^Request failed/.test(err.message)) return err.message;
  return fallback;
};

/** Libellé d'un évènement de l'historique des décisions. */
export const historyEventUi = (type) => {
  const t = `${type || ""}`.trim().toUpperCase();
  if (t === "BLOCKED") return { label: "Bloqué", variant: "destructive" };
  if (t === "UNBLOCKED") return { label: "Débloqué", variant: "success" };
  if (t === "VERIFIED") return { label: "Validé", variant: "success" };
  if (t === "VERIFIED_WITH_OVERRIDE") return { label: "Validé avec dérogation", variant: "warning" };
  if (t === "REJECTED") return { label: "Refusé", variant: "destructive" };
  return { label: t || "-", variant: "outline" };
};

export const ARTICLE_STATUS_UI = {
  ACTIVE: { label: "En ligne", variant: "success" },
  DRAFT: { label: "Brouillon / désactivé", variant: "neutral" },
  ARCHIVED: { label: "Archivé", variant: "outline" }
};

export const formatShortDate = (value) => {
  if (!value) return "-";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "-";
  return dt.toLocaleDateString("fr-FR");
};

/** « il y a 3 jours » (jours entiers), ou "" si la date est absente. */
export const daysAgoLabel = (value) => {
  if (!value) return "";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "";
  const days = Math.floor((Date.now() - dt.getTime()) / 86400000);
  if (days <= 0) return "aujourd'hui";
  if (days === 1) return "hier";
  return `il y a ${days} jours`;
};

export const PARTNER_SETTLEMENT_OPTIONS = [
  { value: "DEDUCT_SHIPPING_AND_RETURN_COST", label: "Facturation livraison (uniquement)" }
];

/**
 * Modes de retrait pris en charge par le payout Paiement Pro (canal entre parenthèses côté API) :
 * Orange OMCIV2 (numéros 07), MTN MOMOCI (05), Moov FLOOZ (01), Wave WAVECI (tout numéro).
 */
export const PARTNER_PAYOUT_WITHDRAW_OPTIONS = [
  { value: "", label: "Reversement désactivé" },
  { value: "orange-money-ci", label: "Orange Money Côte d'Ivoire" },
  { value: "mtn-ci", label: "MTN Mobile Money Côte d'Ivoire" },
  { value: "moov-ci", label: "Moov Money Côte d'Ivoire" },
  { value: "wave-ci", label: "Wave Côte d'Ivoire" }
];

const PAYOUT_OPERATORS = {
  "orange-money-ci": { name: "Orange", label: "Orange Money", prefix: "07" },
  "mtn-ci": { name: "MTN", label: "MTN Mobile Money", prefix: "05" },
  "moov-ci": { name: "Moov", label: "Moov Money", prefix: "01" },
  "wave-ci": { name: "Wave", label: "Wave", prefix: null }
};

export const payoutModeLabel = (mode) => PAYOUT_OPERATORS[mode]?.label || mode || "";

/** Deux premiers chiffres du numéro national ivoirien (10 chiffres), ou null. */
export const ciNationalPrefix = (phone) => {
  const digits = `${phone || ""}`.replace(/\D/g, "");
  const national = digits.length === 13 && digits.startsWith("225") ? digits.slice(3) : digits.length === 10 ? digits : null;
  return national ? national.slice(0, 2) : null;
};

/** Mode de retrait qui marche pour ce numéro (01 Moov, 05 MTN, 07 Orange), ou "" si non déductible. */
export const payoutModeForPhone = (phone) => {
  const prefix = ciNationalPrefix(phone);
  const entry = Object.entries(PAYOUT_OPERATORS).find(([, op]) => op.prefix && op.prefix === prefix);
  return entry ? entry[0] : "";
};

/** Message si le mode vise un autre opérateur que le numéro (Wave : jamais), sinon "". */
export const payoutOperatorMismatch = (phone, mode) => {
  const modeOp = PAYOUT_OPERATORS[mode];
  if (!modeOp || !modeOp.prefix) return "";
  const suggested = payoutModeForPhone(phone);
  if (!suggested || suggested === mode) return "";
  const numberOp = PAYOUT_OPERATORS[suggested];
  return `Le numéro du partenaire (${ciNationalPrefix(phone)}…) est un numéro ${numberOp.name} : Paiement Pro refusera un versement ${modeOp.label}. Choisissez ${numberOp.label} (ou Wave).`;
};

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
