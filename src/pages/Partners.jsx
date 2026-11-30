import { useEffect, useMemo, useState } from "react";
import { Check, X, Eye, Wallet } from "lucide-react";
import Card from "../components/ui/Card.jsx";
import SectionHeader from "../components/ui/SectionHeader.jsx";
import Badge from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import Input from "../components/ui/Input.jsx";
import Textarea from "../components/ui/Textarea.jsx";
import Select from "../components/ui/Select.jsx";
import Modal from "../components/ui/Modal.jsx";
import Label from "../components/ui/Label.jsx";
import { Table, THead, TRow, TCell } from "../components/ui/Table.jsx";
import { backofficeApi } from "../services/api.js";
import { getAuthenticatedUser } from "../services/auth.js";
import { LogisticsModeBadge, PartnerLogisticsModeSection } from "../components/logistics/LogisticsMode.jsx";

const STATUS_OPTIONS = [
  { value: "ALL", label: "Tous" },
  { value: "UNDER_REVIEW", label: "En revue" },
  { value: "VERIFIED", label: "Approuvés" },
  { value: "REJECTED", label: "Refusés" },
  { value: "STEP_1_PENDING", label: "Étape 1" },
  { value: "STEP_2_PENDING", label: "Étape 2" },
  { value: "STEP_3_PENDING", label: "Étape 3" },
  { value: "STEP_4_PENDING", label: "Étape 4" }
];

const PARTNER_SETTLEMENT_OPTIONS = [
  { value: "DEDUCT_SHIPPING_AND_RETURN_COST", label: "Facturation livraison (uniquement)" }
];

const PARTNER_PAYOUT_WITHDRAW_OPTIONS = [
  { value: "", label: "Reversement désactivé" },
  { value: "orange-money-ci", label: "Orange Money Côte d'Ivoire" },
  { value: "mtn-ci", label: "MTN Côte d'Ivoire" },
  { value: "wave-ci", label: "Wave Côte d'Ivoire" },
  { value: "orange-money-senegal", label: "Orange Money Sénégal" },
  { value: "wave-senegal", label: "Wave Sénégal" }
];

const formatDate = (value) => {
  if (!value) return "-";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "-";
  return dt.toLocaleString("fr-FR");
};

const formatMoney = (value) => {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "-";
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "XOF", maximumFractionDigits: 0 }).format(amount);
};

/**
 * Deduction « livraison » du reversement : depuis la grille par zone, seuls les frais de ramassage option B (partenaire ->
 * entrepot, + TVA si validee) sont deduits ; shippingAllocation (ancienne part de livraison) reste affichee pour l'historique.
 */
const collectionFee = (row) => {
  const fee = Number(row?.collectionFeeAmount);
  const vat = Number(row?.collectionFeeVatAmount);
  const legacy = Number(row?.shippingAllocation);
  return (Number.isFinite(fee) ? fee : 0) + (Number.isFinite(vat) ? vat : 0) + (Number.isFinite(legacy) ? legacy : 0);
};

const computePartnerPayoutAmount = (row) => {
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

const vatPercentLabel = (row) => {
  const rate = Number(row?.commissionVatPercent);
  return Number.isFinite(rate) && rate > 0 ? `${Math.round((rate > 1 ? rate : rate * 100) * 100) / 100} %` : "18 %";
};

const commissionTtc = (row) => {
  const total = Number(row?.commissionTotalAmount);
  return Number.isFinite(total) && total > 0 ? total : Number(row?.marginAmount);
};

const csvValue = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;

const todayInput = () => new Date().toISOString().slice(0, 10);

const toDateTimeLocalValue = (value) => {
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

const statusUi = (status) => {
  const s = `${status || ""}`.trim().toUpperCase();
  if (s === "VERIFIED") return { label: "Approuvé", variant: "success" };
  if (s === "UNDER_REVIEW") return { label: "En revue", variant: "warning" };
  if (s === "REJECTED") return { label: "Refusé", variant: "destructive" };
  if (s.startsWith("STEP_")) return { label: "En inscription", variant: "neutral" };
  return { label: s || "-", variant: "outline" };
};

// Dérogation : motif minimal (aligné sur le backend) et saisie de confirmation renforcée (même principe que les paramètres critiques).
const OVERRIDE_REASON_MIN = 15;
const OVERRIDE_REASON_MAX = 1000;
const OVERRIDE_CONFIRM_WORD = "VALIDER";
// Commentaire de refus : limite de la colonne registration_review_comment (varchar 2000).
const REJECT_COMMENT_MAX = 2000;

// Texte libre long : retour à la ligne forcé (même les chaînes sans espace), conteneur contraint pour les grilles/flex.
const WRAP_TEXT = "min-w-0 break-words [overflow-wrap:anywhere]";

const canOverrideDocuments = () => {
  const roles = getAuthenticatedUser()?.roles ?? [];
  // Rôles inconnus (jeton sans claim) : on laisse tenter, le backend reste l'autorité (403 PARTNER_OVERRIDE_FORBIDDEN).
  return roles.length === 0 || roles.some((r) => `${r}`.replace(/^ROLE_/, "") === "SUPER_ADMIN");
};

const overrideBadgeTitle = (detail) => {
  const parts = ["Validé avec dérogation (dossier incomplet)"];
  if (detail?.overrideReason) parts.push(`Motif : ${detail.overrideReason}`);
  if (detail?.overrideBy) parts.push(`Par : ${detail.overrideBy}`);
  if (detail?.overrideAt) parts.push(`Le : ${formatDate(detail.overrideAt)}`);
  if (Array.isArray(detail?.overrideMissingItems) && detail.overrideMissingItems.length > 0) {
    parts.push(`Pièces manquantes : ${detail.overrideMissingItems.join(", ")}`);
  }
  return parts.join("\n");
};

const payoutUi = (status) => {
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

function DocumentPreview({ label, url }) {
  if (!url) {
    return <div className={`text-muted-foreground ${WRAP_TEXT}`}>{label}: -</div>;
  }
  return (
    <div className="min-w-0 rounded-xl border border-border bg-muted/20 p-3">
      <div className="flex items-center justify-between gap-3">
        <div className={`${WRAP_TEXT} text-sm font-semibold text-foreground`}>{label}</div>
        <a className="shrink-0 text-xs font-medium text-primary underline" href={url} target="_blank" rel="noreferrer">
          Ouvrir
        </a>
      </div>
    </div>
  );
}

// Cellule de liste : valeur tronquée (une ligne) avec le texte complet en infobulle. La fiche détaillée affiche tout.
function TruncatedCell({ value, className = "", maxWidth = "max-w-[14rem]" }) {
  const text = value || "-";
  return (
    <div className={`${maxWidth} min-w-0 truncate ${className}`} title={text}>
      {text}
    </div>
  );
}

export default function Partners() {
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("ALL");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState(null);

  const [detailPartnerId, setDetailPartnerId] = useState("");
  const [paymentPartnerId, setPaymentPartnerId] = useState("");
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [transactionData, setTransactionData] = useState(null);
  const [transactionLoading, setTransactionLoading] = useState(false);
  const [transactionError, setTransactionError] = useState("");
  const [transactionPage, setTransactionPage] = useState(0);
  const [transactionFilters, setTransactionFilters] = useState({ fromDate: todayInput(), toDate: todayInput() });
  const [paymentModalTransaction, setPaymentModalTransaction] = useState(null);
  const [paymentModalScheduledAt, setPaymentModalScheduledAt] = useState("");
  const [paymentActionLoading, setPaymentActionLoading] = useState(false);
  const [paymentSettings, setPaymentSettings] = useState(null);
  const [paymentSettingsForm, setPaymentSettingsForm] = useState({
    settlementMode: "DEDUCT_SHIPPING_AND_RETURN_COST",
    marginPercent: "0",
    payoutWithdrawMode: "",
    payoutEnabled: false
  });
  const [paymentSettingsLoading, setPaymentSettingsLoading] = useState(false);
  const [paymentSettingsSaving, setPaymentSettingsSaving] = useState(false);
  const [paymentSettingsError, setPaymentSettingsError] = useState("");
  const [paymentSettingsSuccess, setPaymentSettingsSuccess] = useState("");
  const [decisionLoading, setDecisionLoading] = useState(false);
  const [rejectComment, setRejectComment] = useState("");
  const [confirmAction, setConfirmAction] = useState(null);
  const [overrideReason, setOverrideReason] = useState("");
  const [overrideTyped, setOverrideTyped] = useState("");
  const [decisionError, setDecisionError] = useState("");
  const [selectedPartnerSummary, setSelectedPartnerSummary] = useState(null);

  const statusOptions = useMemo(() => STATUS_OPTIONS, []);

  const loadPartners = async (nextPage = page) => {
    setLoading(true);
    setError("");
    try {
      const res = await backofficeApi.partners(nextPage, size, status, q);
      setData(res);
      setPage(nextPage);
    } catch (err) {
      setError(err?.message || "Impossible de charger les partenaires.");
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (id) => {
    if (!id) return;
    setDetailLoading(true);
    setDetailError("");
    try {
      const res = await backofficeApi.partner(id);
      setDetail(res);
    } catch (err) {
      setDetailError(err?.message || "Impossible de charger le partenaire.");
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const loadTransactions = async (id, nextPage = 0, filters = transactionFilters) => {
    if (!id) return;
    setTransactionLoading(true);
    setTransactionError("");
    try {
      const res = await backofficeApi.partnerTransactions(id, filters.fromDate, filters.toDate, nextPage, 10);
      setTransactionData(res);
      setTransactionPage(nextPage);
    } catch (err) {
      setTransactionError(err?.message || "Impossible de charger les transactions partenaire.");
      setTransactionData(null);
    } finally {
      setTransactionLoading(false);
    }
  };

  const applyPaymentSettings = (settings) => {
    setPaymentSettings(settings || null);
    setPaymentSettingsForm({
      settlementMode: settings?.settlementMode || "DEDUCT_SHIPPING_AND_RETURN_COST",
      marginPercent: Number.isFinite(Number(settings?.marginPercent)) ? String(settings.marginPercent) : "0",
      payoutWithdrawMode: settings?.payoutWithdrawMode || "",
      payoutEnabled: Boolean(settings?.payoutEnabled)
    });
  };

  const loadPaymentSettings = async (id) => {
    if (!id) return;
    setPaymentSettingsLoading(true);
    setPaymentSettingsError("");
    setPaymentSettingsSuccess("");
    try {
      const res = await backofficeApi.partnerPaymentSettings(id);
      applyPaymentSettings(res);
    } catch (err) {
      setPaymentSettingsError(err?.message || "Impossible de charger les paramètres de paiement partenaire.");
      applyPaymentSettings(null);
    } finally {
      setPaymentSettingsLoading(false);
    }
  };

  useEffect(() => {
    loadPartners(0).catch(() => {});
  }, [size, status]);

  const rows = Array.isArray(data?.content) ? data.content : [];
  const totalPages = Number.isFinite(Number(data?.totalPages)) ? Number(data.totalPages) : 0;
  const transactionRows = Array.isArray(transactionData?.content) ? transactionData.content : [];
  const transactionTotalPages = Number.isFinite(Number(transactionData?.totalPages)) ? Number(transactionData.totalPages) : 0;

  const exportTransactionsCsv = () => {
    if (!paymentPartnerId || transactionRows.length === 0) return;
    const csvRows = [
      ["Commande", "Date commande", "Paiement prevu", "Montant commande", "Montant article", "Ramassage option B", "Retour", "Commission LID HT", "TVA sur commission", "Commission TTC", "Frais de paiement partenaire", "Frais de paiement pris en charge par LID", "A verser", "Statut"],
      ...transactionRows.map((row) => [
        row.orderNumber || (row.orderId ? `ORD-${row.orderId}` : "-"),
        formatDate(row.orderCreatedAt),
        formatDate(row.scheduledAt || row.eligibleAt),
        formatMoney(row.orderAmount),
        formatMoney(row.grossAmount),
        formatMoney(collectionFee(row)),
        formatMoney(row.returnCostAllocation),
        formatMoney(row.marginAmount),
        formatMoney(row.commissionVatAmount),
        formatMoney(commissionTtc(row)),
        formatMoney(row.paymentFeeAmount),
        formatMoney(row.paymentFeeBorneByPlatformAmount),
        formatMoney(computePartnerPayoutAmount(row)),
        payoutUi(row.payoutStatus).label
      ])
    ];
    const blob = new Blob([csvRows.map((row) => row.map(csvValue).join(",")).join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `partner-transactions-${paymentPartnerId}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const openDetail = async (id) => {
    setDetailPartnerId(id);
    setDetail(null);
    setRejectComment("");
    await loadDetail(id);
  };

  const inspectPartnerPayments = async (partner) => {
    const partnerId = partner?.partnerId;
    if (!partnerId) return;
    setSelectedPartnerSummary(partner || null);
    setPaymentPartnerId(partnerId);
    setTransactionData(null);
    setTransactionError("");
    setTransactionPage(0);
    await Promise.all([
      loadPaymentSettings(partnerId),
      loadTransactions(partnerId, 0, transactionFilters)
    ]);
  };

  const savePaymentSettings = async () => {
    if (!paymentPartnerId || paymentSettingsSaving) return;
    setPaymentSettingsSaving(true);
    setPaymentSettingsError("");
    setPaymentSettingsSuccess("");
    try {
      const marginPercent = Number(`${paymentSettingsForm.marginPercent || ""}`.trim().replace(",", "."));
      if (!Number.isFinite(marginPercent) || marginPercent < 0) {
        throw new Error("Marge partenaire invalide.");
      }
      const payload = {
        settlementMode: paymentSettingsForm.settlementMode || "DEDUCT_SHIPPING_AND_RETURN_COST",
        marginPercent,
        payoutWithdrawMode: paymentSettingsForm.payoutWithdrawMode || null,
        payoutEnabled: Boolean(paymentSettingsForm.payoutEnabled)
      };
      const res = await backofficeApi.updatePartnerPaymentSettings(paymentPartnerId, payload);
      applyPaymentSettings(res);
      setPaymentSettingsSuccess("Paramètres de paiement sauvegardés.");
      await loadTransactions(paymentPartnerId, transactionPage, transactionFilters);
    } catch (err) {
      setPaymentSettingsError(err?.message || "Impossible de sauvegarder les paramètres de paiement partenaire.");
    } finally {
      setPaymentSettingsSaving(false);
    }
  };

  const openPaymentModal = (row) => {
    setPaymentModalTransaction(row || null);
    setPaymentModalScheduledAt(toDateTimeLocalValue(row?.scheduledAt || row?.eligibleAt));
  };

  const closePaymentModal = () => {
    setPaymentModalTransaction(null);
    setPaymentModalScheduledAt("");
    setPaymentActionLoading(false);
  };

  const reloadTransactionsAfterAction = async () => {
    await loadTransactions(paymentPartnerId, transactionPage, transactionFilters);
  };

  const scheduleTransaction = async () => {
    if (!paymentPartnerId || !paymentModalTransaction?.id || !paymentModalScheduledAt) return;
    setPaymentActionLoading(true);
    setTransactionError("");
    try {
      const scheduledAt = paymentModalScheduledAt.length === 16 ? `${paymentModalScheduledAt}:00` : paymentModalScheduledAt;
      await backofficeApi.schedulePartnerTransaction(paymentPartnerId, paymentModalTransaction.id, scheduledAt);
      await reloadTransactionsAfterAction();
      closePaymentModal();
    } catch (err) {
      setTransactionError(err?.message || "Impossible de programmer le paiement partenaire.");
      setPaymentActionLoading(false);
    }
  };

  const directPayTransaction = async () => {
    if (!paymentPartnerId || !paymentModalTransaction?.id) return;
    setPaymentActionLoading(true);
    setTransactionError("");
    try {
      await backofficeApi.payPartnerTransactionDirect(paymentPartnerId, paymentModalTransaction.id);
      await reloadTransactionsAfterAction();
      closePaymentModal();
    } catch (err) {
      setTransactionError(err?.message || "Impossible de lancer le paiement direct du partenaire.");
      setPaymentActionLoading(false);
    }
  };

  const manualPayTransaction = async () => {
    if (!paymentPartnerId || !paymentModalTransaction?.id) return;
    setPaymentActionLoading(true);
    setTransactionError("");
    try {
      await backofficeApi.payPartnerTransactionManual(paymentPartnerId, paymentModalTransaction.id);
      await reloadTransactionsAfterAction();
      closePaymentModal();
    } catch (err) {
      setTransactionError(err?.message || "Impossible d'enregistrer le paiement manuel du partenaire.");
      setPaymentActionLoading(false);
    }
  };

  const cancelTransaction = async () => {
    if (!paymentPartnerId || !paymentModalTransaction?.id) return;
    setPaymentActionLoading(true);
    setTransactionError("");
    try {
      await backofficeApi.cancelPartnerTransaction(paymentPartnerId, paymentModalTransaction.id);
      await reloadTransactionsAfterAction();
      closePaymentModal();
    } catch (err) {
      setTransactionError(err?.message || "Impossible d'annuler manuellement ce paiement partenaire.");
      setPaymentActionLoading(false);
    }
  };

  const closeDetail = () => {
    setDetailPartnerId("");
    setDetail(null);
    setRejectComment("");
    setConfirmAction(null);
    resetDecisionForm();
  };

  const resetDecisionForm = () => {
    setOverrideReason("");
    setOverrideTyped("");
    setDecisionError("");
  };

  const missingItems = Array.isArray(detail?.missingVerificationItems) ? detail.missingVerificationItems : [];
  // Dossier incomplet et pas encore validé : « Approuver » passe par la confirmation de dérogation.
  const needsOverride = detail?.registrationStatus !== "VERIFIED" && missingItems.length > 0;
  const overrideReasonOk = overrideReason.trim().length >= OVERRIDE_REASON_MIN;
  const overrideTypedOk = overrideTyped.trim().toUpperCase() === OVERRIDE_CONFIRM_WORD;
  const overrideAllowed = canOverrideDocuments();

  const openApprove = () => {
    resetDecisionForm();
    setConfirmAction("approve");
  };

  const approve = async () => {
    if (!detailPartnerId) return;
    setDecisionLoading(true);
    try {
      if (needsOverride) {
        if (!overrideAllowed || !overrideReasonOk || !overrideTypedOk) return;
        await backofficeApi.approvePartner(detailPartnerId, { overrideMissingDocuments: true, reason: overrideReason.trim() });
      } else {
        await backofficeApi.approvePartner(detailPartnerId);
      }
      setConfirmAction(null);
      resetDecisionForm();
      await loadDetail(detailPartnerId);
      if (paymentPartnerId === detailPartnerId) {
        await loadTransactions(paymentPartnerId, transactionPage, transactionFilters);
      }
      await loadPartners(page);
    } catch (err) {
      // Erreur affichée dans la confirmation (la fiche reste visible) : 400 motif, 403 rôle, 422 pièces manquantes, réseau.
      const details = Array.isArray(err?.errorDetails) && err.errorDetails.length > 0 ? ` (${err.errorDetails.join(", ")})` : "";
      setDecisionError(`${err?.message || "Action impossible."}${err?.errorKey === "PARTNER_DOCUMENTS_MISSING" ? "" : details}`);
    } finally {
      setDecisionLoading(false);
    }
  };

  const reject = async () => {
    if (!detailPartnerId) return;
    setDecisionLoading(true);
    try {
      await backofficeApi.rejectPartner(detailPartnerId, { comment: rejectComment });
      await loadDetail(detailPartnerId);
      if (paymentPartnerId === detailPartnerId) {
        await loadTransactions(paymentPartnerId, transactionPage, transactionFilters);
      }
      await loadPartners(page);
    } catch (err) {
      setDetailError(err?.message || "Action impossible.");
    } finally {
      setDecisionLoading(false);
      setConfirmAction(null);
    }
  };

  const headerRight = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="w-60">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Rechercher (nom, email, boutique)…"
        />
      </div>
      <div className="w-44">
        <Select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          options={statusOptions}
        />
      </div>
      <Button variant="outline" onClick={() => loadPartners(0)} disabled={loading}>
        {loading ? "Chargement..." : "Rechercher"}
      </Button>
    </div>
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Partenaires"
        subtitle="Gérez les inscriptions, approuvez ou refusez les partenaires."
        rightSlot={headerRight}
      />

      {error ? (
        <div className="rounded-lg border border-border bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <Card>
        <Table>
          <THead>
            <TRow>
              <TCell>Partenaire</TCell>
              <TCell>Boutique</TCell>
              <TCell>Catégorie</TCell>
              <TCell>Statut</TCell>
              <TCell>Créé</TCell>
              <TCell className="text-right">Actions</TCell>
            </TRow>
          </THead>
          <tbody>
            {rows.map((row) => {
              const ui = statusUi(row?.registrationStatus);
              const fullName = `${row?.firstName || ""} ${row?.lastName || ""}`.trim() || "-";
              return (
                <TRow key={row.partnerId}>
                  <TCell>
                    <div className="max-w-[14rem] space-y-1">
                      <TruncatedCell value={fullName} className="font-semibold text-foreground" />
                      <TruncatedCell value={row?.email} className="text-xs text-muted-foreground" />
                    </div>
                  </TCell>
                  <TCell>
                    <div className="max-w-[14rem] space-y-1">
                      <TruncatedCell value={row?.shopName} className="font-semibold text-foreground" />
                      <TruncatedCell value={row?.phoneNumber} className="text-xs text-muted-foreground" />
                    </div>
                  </TCell>
                  <TCell>
                    <TruncatedCell value={row?.mainCategoryName} maxWidth="max-w-[10rem]" />
                  </TCell>
                  <TCell>
                    <div className="flex flex-wrap gap-1">
                      <Badge label={ui.label} variant={ui.variant} />
                      {row?.verifiedWithOverride ? (
                        <span title="Validé avec dérogation (dossier incomplet) : ouvrez la fiche pour le motif, l'auteur et la date" data-testid="override-badge-row">
                          <Badge label="Validé avec dérogation" variant="warning" />
                        </span>
                      ) : null}
                      <LogisticsModeBadge mode={row?.logisticsMode} />
                    </div>
                  </TCell>
                  <TCell className="text-xs text-muted-foreground">{formatDate(row?.createdAt)}</TCell>
                  <TCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => inspectPartnerPayments(row)}>
                        Paiements
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => openDetail(row.partnerId)}>
                        <Eye className="mr-2 h-4 w-4" />
                        Voir
                      </Button>
                    </div>
                  </TCell>
                </TRow>
              );
            })}
          </tbody>
        </Table>

        <div className="flex items-center justify-between border-t border-border px-4 py-3">
          <div className="text-xs text-muted-foreground">
            Page {page + 1} / {Math.max(totalPages, 1)}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 0 || loading} onClick={() => loadPartners(page - 1)}>
              Précédent
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={loading || totalPages === 0 || page >= totalPages - 1}
              onClick={() => loadPartners(page + 1)}
            >
              Suivant
            </Button>
          </div>
        </div>
      </Card>

      <Card className="space-y-4 p-4">
        <SectionHeader
          title="Gestion des paiements partenaire"
          subtitle={
            selectedPartnerSummary
              ? `Ledger et transactions de ${selectedPartnerSummary.shopName || `${selectedPartnerSummary.firstName || ""} ${selectedPartnerSummary.lastName || ""}`.trim() || "ce partenaire"}.`
              : "Sélectionnez un partenaire pour afficher son tableau de paiements."
          }
          rightSlot={
            selectedPartnerSummary ? (
              <div className="flex flex-wrap items-center gap-2">
                <div className="mr-2 text-xs text-muted-foreground">Filtre sur la date de commande</div>
                <Input
                  type="date"
                  value={transactionFilters.fromDate}
                  onChange={(e) => setTransactionFilters((s) => ({ ...s, fromDate: e.target.value }))}
                  className="w-[165px]"
                  aria-label="Date de commande du"
                />
                <Input
                  type="date"
                  value={transactionFilters.toDate}
                  onChange={(e) => setTransactionFilters((s) => ({ ...s, toDate: e.target.value }))}
                  className="w-[165px]"
                  aria-label="Date de commande au"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => loadTransactions(paymentPartnerId, 0, transactionFilters)}
                  disabled={transactionLoading || !paymentPartnerId}
                >
                  {transactionLoading ? "Chargement..." : "Filtrer"}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={exportTransactionsCsv}
                  disabled={transactionLoading || transactionRows.length === 0}
                >
                  Export CSV
                </Button>
              </div>
            ) : null
          }
        />

        {selectedPartnerSummary ? (
          <>
            <div className="grid gap-3 md:grid-cols-4">
              <div className="rounded-lg border border-border bg-muted/20 p-3">
                <div className="text-xs text-muted-foreground">Partenaire</div>
                <div className="font-semibold text-foreground">
                  {`${selectedPartnerSummary.firstName || ""} ${selectedPartnerSummary.lastName || ""}`.trim() || "-"}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/20 p-3">
                <div className="text-xs text-muted-foreground">Boutique</div>
                <div className="font-semibold text-foreground">{selectedPartnerSummary.shopName || "-"}</div>
              </div>
              <div className="rounded-lg border border-border bg-muted/20 p-3">
                <div className="text-xs text-muted-foreground">Email</div>
                <div className="font-semibold text-foreground">{selectedPartnerSummary.email || "-"}</div>
              </div>
              <div className="rounded-lg border border-border bg-muted/20 p-3">
                <div className="text-xs text-muted-foreground">Statut</div>
                <div className="mt-1">
                  <Badge {...statusUi(selectedPartnerSummary.registrationStatus)} />
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-muted/10 p-4">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-foreground">Paramètres de paiement partenaire</div>
                  <p className="text-xs text-muted-foreground">
                    Ces règles s’appliquent aux prochaines lignes de paiement générées pour ce partenaire.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={savePaymentSettings}
                  disabled={paymentSettingsLoading || paymentSettingsSaving}
                >
                  {paymentSettingsSaving ? "Sauvegarde..." : "Sauvegarder"}
                </Button>
              </div>
              {paymentSettingsError ? <div className="mb-3 text-sm text-destructive">{paymentSettingsError}</div> : null}
              {paymentSettingsSuccess ? <div className="mb-3 text-sm text-emerald-700">{paymentSettingsSuccess}</div> : null}
              <div className="grid gap-3 md:grid-cols-4">
                <div className="space-y-1">
                  <Label>Règlement partenaire</Label>
                  <Select
                    value={paymentSettingsForm.settlementMode}
                    onChange={(e) => setPaymentSettingsForm((s) => ({ ...s, settlementMode: e.target.value }))}
                    options={PARTNER_SETTLEMENT_OPTIONS}
                    disabled={paymentSettingsLoading || paymentSettingsSaving}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Marge partenaire (%)</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={paymentSettingsForm.marginPercent}
                    onChange={(e) => setPaymentSettingsForm((s) => ({ ...s, marginPercent: e.target.value }))}
                    disabled={paymentSettingsLoading || paymentSettingsSaving}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Reversement</Label>
                  <Select
                    value={paymentSettingsForm.payoutWithdrawMode}
                    onChange={(e) => setPaymentSettingsForm((s) => ({ ...s, payoutWithdrawMode: e.target.value }))}
                    options={PARTNER_PAYOUT_WITHDRAW_OPTIONS}
                    disabled={paymentSettingsLoading || paymentSettingsSaving}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Statut paiement</Label>
                  <Select
                    value={paymentSettingsForm.payoutEnabled ? "true" : "false"}
                    onChange={(e) => setPaymentSettingsForm((s) => ({ ...s, payoutEnabled: e.target.value === "true" }))}
                    options={[
                      { value: "true", label: "Paiement activé" },
                      { value: "false", label: "Paiement désactivé" }
                    ]}
                    disabled={paymentSettingsLoading || paymentSettingsSaving}
                  />
                </div>
              </div>
              {paymentSettings ? (
                <div className="mt-3 text-xs text-muted-foreground">
                  Configuration active pour {paymentSettings.partnerId || paymentPartnerId}.
                </div>
              ) : null}
            </div>
          </>
        ) : null}

        {transactionError ? <div className="text-sm text-destructive">{transactionError}</div> : null}

        <Table>
          <THead>
            <TRow>
              <TCell>Commande</TCell>
              <TCell>Date commande</TCell>
              <TCell>Paiement prévu</TCell>
              <TCell>Montant commande</TCell>
              <TCell>Montant article</TCell>
              <TCell title="Frais de ramassage partenaire → entrepôt (option B), déduits du reversement. La livraison payée par le client n'est jamais déduite.">Ramassage (opt. B)</TCell>
              <TCell>Retour</TCell>
              <TCell>Commission LID HT</TCell>
              <TCell>TVA sur commission ({vatPercentLabel(transactionRows[0])})</TCell>
              <TCell>Commission TTC</TCell>
              <TCell>Frais paiement (partenaire / LID)</TCell>
              <TCell>À verser</TCell>
              <TCell>Statut</TCell>
              <TCell className="text-right">Action</TCell>
            </TRow>
          </THead>
          <tbody>
            {!selectedPartnerSummary ? (
              <TRow>
                <TCell>Sélectionnez un partenaire via le bouton “Paiements”.</TCell>
                <TCell />
                <TCell />
                <TCell />
                <TCell />
                <TCell />
                <TCell />
                <TCell />
                <TCell />
                <TCell />
              </TRow>
            ) : transactionLoading ? (
              <TRow>
                <TCell>Chargement...</TCell>
                <TCell />
                <TCell />
                <TCell />
                <TCell />
                <TCell />
                <TCell />
                <TCell />
                <TCell />
                <TCell />
              </TRow>
            ) : transactionRows.length === 0 ? (
              <TRow>
                <TCell>Aucune transaction sur cette période.</TCell>
                <TCell />
                <TCell />
                <TCell />
                <TCell />
                <TCell />
                <TCell />
                <TCell />
                <TCell />
                <TCell />
              </TRow>
            ) : (
              transactionRows.map((row) => {
                const payout = payoutUi(row.payoutStatus);
                const payoutAmount = computePartnerPayoutAmount(row);
                return (
                <TRow key={`ledger-${row.id}`}>
                  <TCell>{row.orderNumber || (row.orderId ? `ORD-${row.orderId}` : "-")}</TCell>
                  <TCell>{formatDate(row.orderCreatedAt)}</TCell>
                  <TCell>{formatDate(row.scheduledAt || row.eligibleAt)}</TCell>
                  <TCell>{formatMoney(row.orderAmount)}</TCell>
                  <TCell>{formatMoney(row.grossAmount)}</TCell>
                  <TCell>{formatMoney(collectionFee(row))}</TCell>
                  <TCell>{formatMoney(row.returnCostAllocation)}</TCell>
                  <TCell>{formatMoney(row.marginAmount)}</TCell>
                  <TCell>{formatMoney(row.commissionVatAmount)}</TCell>
                  <TCell>{formatMoney(commissionTtc(row))}</TCell>
                  <TCell>
                    {formatMoney(row.paymentFeeAmount)} / {formatMoney(row.paymentFeeBorneByPlatformAmount)}
                  </TCell>
                  <TCell className="font-semibold text-foreground">{formatMoney(payoutAmount)}</TCell>
                  <TCell>
                    <Badge label={payout.label} variant={payout.variant} />
                  </TCell>
                  <TCell className="text-right">
                    <Button variant="outline" size="sm" onClick={() => openPaymentModal(row)}>
                      <Wallet className="mr-2 h-4 w-4" />
                      Gérer
                    </Button>
                  </TCell>
                </TRow>
              )})
            )}
          </tbody>
        </Table>

        {selectedPartnerSummary ? (
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Page {transactionPage + 1} / {Math.max(transactionTotalPages, 1)}</span>
            <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={transactionPage <= 0 || transactionLoading}
                  onClick={() => loadTransactions(paymentPartnerId, Math.max(0, transactionPage - 1), transactionFilters)}
                >
                Précédent
              </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={transactionLoading || transactionTotalPages === 0 || transactionPage >= transactionTotalPages - 1}
                  onClick={() => loadTransactions(paymentPartnerId, transactionPage + 1, transactionFilters)}
                >
                Suivant
              </Button>
            </div>
          </div>
        ) : null}
      </Card>

      <Modal
        isOpen={Boolean(paymentModalTransaction)}
        onClose={closePaymentModal}
        title="Ordre de paiement partenaire"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-muted-foreground">
              {paymentModalTransaction ? `Commande ${paymentModalTransaction.orderNumber || (paymentModalTransaction.orderId ? `ORD-${paymentModalTransaction.orderId}` : "")}` : ""}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(() => {
                const currentStatus = `${paymentModalTransaction?.payoutStatus || ""}`.trim().toUpperCase();
                const isAlreadyClosed = ["DIRECT_PAID", "SCHEDULED_PAID", "PAID_MANUAL", "RETURN_ADJUSTED", "PAID_AUTOMATIC", "AWAITING_DELIVERY", "CANCELLED_ORDER"].includes(currentStatus);
                const isAlreadyCancelled = ["CANCELLED_MANUAL", "FAILED_MANUAL"].includes(currentStatus);
                return (
                  <>
              <Button variant="outline" onClick={closePaymentModal} disabled={paymentActionLoading}>
                Fermer
              </Button>
              <Button
                variant="outline"
                onClick={manualPayTransaction}
                disabled={paymentActionLoading || !paymentModalTransaction || isAlreadyClosed}
              >
                {paymentActionLoading ? "Traitement..." : "Paiement manuel"}
              </Button>
              <Button
                variant="outline"
                onClick={cancelTransaction}
                disabled={paymentActionLoading || !paymentModalTransaction || isAlreadyClosed || isAlreadyCancelled}
              >
                {paymentActionLoading ? "Traitement..." : "Annulation manuelle"}
              </Button>
              <Button
                variant="outline"
                onClick={scheduleTransaction}
                disabled={paymentActionLoading || !paymentModalTransaction || !paymentModalScheduledAt || isAlreadyClosed}
              >
                {paymentActionLoading ? "Traitement..." : "Enregistrer le paiement programmé"}
              </Button>
              <Button
                onClick={directPayTransaction}
                disabled={paymentActionLoading || !paymentModalTransaction || isAlreadyClosed}
              >
                {paymentActionLoading ? "Traitement..." : "Paiement direct"}
              </Button>
                  </>
                );
              })()}
            </div>
          </div>
        }
      >
        {paymentModalTransaction ? (
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-xs text-muted-foreground">Partenaire</div>
                <div className="font-semibold text-foreground">{paymentModalTransaction.partnerName || "-"}</div>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-xs text-muted-foreground">Statut courant</div>
                <div className="mt-1">
                  <Badge {...payoutUi(paymentModalTransaction.payoutStatus)} />
                </div>
              </div>
              {Number(paymentModalTransaction.deductedAdjustmentAmount) > 0 ? (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 md:col-span-2">
                  <div className="text-xs text-amber-800">Dette déduite (retours après un versement précédent)</div>
                  <div className="font-semibold text-amber-900">
                    {formatMoney(paymentModalTransaction.deductedAdjustmentAmount)} · versé :{" "}
                    {formatMoney(paymentModalTransaction.paidNetAmount)}
                  </div>
                </div>
              ) : null}
              {paymentModalTransaction.payoutError ? (
                <div className="rounded-xl border border-red-300 bg-red-50 p-3 md:col-span-2">
                  <div className="text-xs text-red-800">Dernier échec du versement</div>
                  <div className="font-semibold text-red-900">{paymentModalTransaction.payoutError}</div>
                </div>
              ) : null}
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-xs text-muted-foreground">Montant commande</div>
                <div className="font-semibold text-foreground">{formatMoney(paymentModalTransaction.orderAmount)}</div>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3 md:col-span-2">
                <div className="text-xs text-muted-foreground">Détail de la commission (assiette : prix TTC des articles conservés)</div>
                <div className="text-sm text-foreground">
                  Commission LID HT : {formatMoney(paymentModalTransaction.marginAmount)} · TVA sur commission (
                  {vatPercentLabel(paymentModalTransaction)}) : {formatMoney(paymentModalTransaction.commissionVatAmount)} · Commission TTC :{" "}
                  {formatMoney(commissionTtc(paymentModalTransaction))}
                </div>
                <div className="text-xs text-muted-foreground">
                  Frais de paiement déduits du partenaire : {formatMoney(paymentModalTransaction.paymentFeeAmount)} · pris en charge par LID
                  (parts remboursées sans faute du partenaire) : {formatMoney(paymentModalTransaction.paymentFeeBorneByPlatformAmount)}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-xs text-muted-foreground">À verser</div>
                <div className="font-semibold text-foreground">
                  {formatMoney(computePartnerPayoutAmount(paymentModalTransaction))}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-xs text-muted-foreground">Date d’éligibilité</div>
                <div className="font-semibold text-foreground">{formatDate(paymentModalTransaction.eligibleAt)}</div>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-xs text-muted-foreground">Paiement réellement effectué</div>
                <div className="font-semibold text-foreground">{formatDate(paymentModalTransaction.paidOutAt)}</div>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="partner-payment-scheduled-at">Paiement programmé</Label>
              <Input
                id="partner-payment-scheduled-at"
                type="datetime-local"
                value={paymentModalScheduledAt}
                onChange={(e) => setPaymentModalScheduledAt(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Par défaut, la date vient de la date prévue en base. L’enregistrement met à jour l’ordre de paiement programmé qui sera exécuté par le worker backend.
              </p>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        isOpen={Boolean(detailPartnerId)}
        onClose={closeDetail}
        title="Détails partenaire"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <div className="min-w-0 max-w-full break-all text-xs text-muted-foreground font-mono">{detailPartnerId || ""}</div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={closeDetail}>
                Fermer
              </Button>
              <Button
                variant="destructive"
                onClick={() => setConfirmAction("reject")}
                disabled={decisionLoading || detailLoading}
              >
                <X className="mr-2 h-4 w-4" />
                Refuser
              </Button>
              <Button
                onClick={openApprove}
                disabled={decisionLoading || detailLoading || !detail}
                variant={needsOverride ? "destructive" : undefined}
                title={missingItems.length > 0 ? `Pièces manquantes : ${missingItems.join(", ")}` : undefined}
              >
                <Check className="mr-2 h-4 w-4" />
                Approuver
              </Button>
            </div>
          </div>
        }
      >
        {detailLoading ? (
          <div className="text-sm text-muted-foreground">Chargement...</div>
        ) : detailError ? (
          <div className="text-sm text-destructive">{detailError}</div>
        ) : detail ? (
          <div className="space-y-5 min-w-0">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Nom</div>
                <div className={`font-semibold text-foreground ${WRAP_TEXT}`}>
                  {`${detail.firstName || ""} ${detail.lastName || ""}`.trim() || "-"}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Email</div>
                <div className={`font-semibold text-foreground ${WRAP_TEXT}`}>{detail.email || "-"}</div>
              </div>
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Téléphone</div>
                <div className={`font-semibold text-foreground ${WRAP_TEXT}`}>{detail.phoneNumber || "-"}</div>
              </div>
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Statut</div>
                <div className="mt-1">
                  <div className="flex flex-wrap items-center gap-1">
                    <Badge {...statusUi(detail.registrationStatus)} />
                    {detail.verifiedWithOverride ? (
                      <span title={overrideBadgeTitle(detail)} data-testid="override-badge">
                        <Badge label="Validé avec dérogation" variant="warning" />
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Boutique</div>
                <div className={`font-semibold text-foreground ${WRAP_TEXT}`}>{detail.shopName || "-"}</div>
              </div>
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Catégorie principale</div>
                <div className={`font-semibold text-foreground ${WRAP_TEXT}`}>{detail.mainCategoryId ?? "-"}</div>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Adresse</div>
                <div className={`font-semibold text-foreground whitespace-pre-wrap ${WRAP_TEXT}`}>{detail.headOfficeAddress || "-"}</div>
              </div>
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Ville / Pays</div>
                <div className={`font-semibold text-foreground ${WRAP_TEXT}`}>
                  {[detail.city, detail.country].filter(Boolean).join(" / ") || "-"}
                </div>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Contrat</div>
                <Badge label={detail.contractAccepted ? "Accepté" : "Non accepté"} variant={detail.contractAccepted ? "success" : "warning"} />
                {detail.contractAccepted && (
                  <div className={`mt-1 text-xs text-muted-foreground ${WRAP_TEXT}`}>
                    Version {detail.contractVersion || "inconnue (avant traçage)"}
                    {detail.contractAcceptedAt ? ` - accepté le ${formatDate(detail.contractAcceptedAt)}` : ""}
                    {!detail.contractUpToDate && " - version périmée, ré-acceptation demandée au partenaire"}
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Documents</div>
                <div className="mt-2 grid gap-3">
                  <DocumentPreview label="Registre commerce" url={detail.businessRegistrationDocumentUrl} />
                  <DocumentPreview label="Pièce identité" url={detail.idDocumentUrl} />
                  <DocumentPreview label="NINEA" url={detail.nineaDocumentUrl} />
                  <DocumentPreview label="DFE (Déclaration Fiscale d'Existence)" url={detail.dfeDocumentUrl} />
                </div>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">N° DFE</div>
                <div className={`font-semibold text-foreground ${WRAP_TEXT}`}>{detail.dfeNumber || "-"}</div>
              </div>
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Pièces de vérification</div>
                {Array.isArray(detail.missingVerificationItems) && detail.missingVerificationItems.length > 0 ? (
                  <Badge
                    label={`Manquant : ${detail.missingVerificationItems.join(", ")}`}
                    variant="warning"
                    className="max-w-full whitespace-normal rounded-lg text-left [overflow-wrap:anywhere]"
                  />
                ) : (
                  <Badge label="Dossier complet" variant="success" />
                )}
              </div>
            </div>

            <PartnerLogisticsModeSection partnerId={detail.partnerId || detailPartnerId} onChanged={() => loadPartners(page).catch(() => {})} />

            {confirmAction === "reject" ? (
              <div className="min-w-0 rounded-lg border border-border bg-muted/30 p-4 space-y-3">
                <div className="text-sm font-semibold text-foreground">Confirmer le refus</div>
                <div className="space-y-2">
                  <Label htmlFor="rejectComment">Motif (optionnel)</Label>
                  <Textarea
                    id="rejectComment"
                    rows={3}
                    maxLength={REJECT_COMMENT_MAX}
                    value={rejectComment}
                    onChange={(e) => setRejectComment(e.target.value)}
                    placeholder="Ex: documents incomplets"
                    aria-describedby="rejectComment-count"
                  />
                  <p id="rejectComment-count" className="text-right text-xs text-muted-foreground">
                    {rejectComment.length} / {REJECT_COMMENT_MAX} caractères
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" onClick={() => setConfirmAction(null)} disabled={decisionLoading}>
                    Annuler
                  </Button>
                  <Button variant="destructive" onClick={reject} disabled={decisionLoading}>
                    {decisionLoading ? "Traitement..." : "Confirmer"}
                  </Button>
                </div>
              </div>
            ) : null}

            {confirmAction === "approve" && !needsOverride ? (
              <div className="min-w-0 rounded-lg border border-border bg-muted/30 p-4 space-y-3">
                <div className="text-sm font-semibold text-foreground">Confirmer l’approbation</div>
                {decisionError ? <div role="alert" className="text-sm text-destructive break-words [overflow-wrap:anywhere]">{decisionError}</div> : null}
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" onClick={() => setConfirmAction(null)} disabled={decisionLoading}>
                    Annuler
                  </Button>
                  <Button onClick={approve} disabled={decisionLoading}>
                    {decisionLoading ? "Traitement..." : "Confirmer"}
                  </Button>
                </div>
              </div>
            ) : null}

            {confirmAction === "approve" && needsOverride ? (
              <div className="min-w-0 rounded-lg border border-destructive/50 bg-destructive/5 p-4 space-y-3" data-testid="override-confirm">
                <div className="text-sm font-semibold text-destructive">Valider un dossier incomplet (dérogation)</div>
                <div className="text-sm text-foreground">Pièces manquantes :</div>
                <ul className="max-h-40 min-w-0 overflow-y-auto list-disc pl-5 text-sm text-foreground" data-testid="override-missing-list">
                  {missingItems.map((item) => (
                    <li key={item} className="break-words [overflow-wrap:anywhere]">{item}</li>
                  ))}
                </ul>
                <div className="text-sm text-muted-foreground break-words">
                  Attention : en validant, le partenaire pourra publier des produits, vendre et être payé (reversements) sans dossier complet.
                  La dérogation est tracée (auteur, date, pièces manquantes, motif) et le dossier restera marqué « Validé avec dérogation ».
                  Le motif reste interne et n’est pas communiqué au partenaire.
                </div>
                {!overrideAllowed ? (
                  <div role="alert" className="text-sm text-destructive break-words">
                    Seul un super administrateur peut valider un dossier incomplet. Demandez-lui de le faire ou faites compléter le dossier.
                  </div>
                ) : (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="overrideReason">Motif de la dérogation (obligatoire, {OVERRIDE_REASON_MIN} caractères minimum)</Label>
                      <Textarea
                        id="overrideReason"
                        rows={3}
                        maxLength={OVERRIDE_REASON_MAX}
                        value={overrideReason}
                        onChange={(e) => setOverrideReason(e.target.value)}
                        placeholder="Ex: dossier papier reçu en main propre, scan à venir"
                        aria-describedby="overrideReason-count"
                      />
                      <p id="overrideReason-count" className={`text-right text-xs ${overrideReasonOk ? "text-muted-foreground" : "text-destructive"}`}>
                        {overrideReason.trim().length < OVERRIDE_REASON_MIN
                          ? `Encore ${OVERRIDE_REASON_MIN - overrideReason.trim().length} caractère(s) minimum · `
                          : ""}
                        {overrideReason.length} / {OVERRIDE_REASON_MAX}
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="overrideTyped">Tapez {OVERRIDE_CONFIRM_WORD} pour confirmer</Label>
                      <Input
                        id="overrideTyped"
                        value={overrideTyped}
                        onChange={(e) => setOverrideTyped(e.target.value)}
                        placeholder={OVERRIDE_CONFIRM_WORD}
                        autoComplete="off"
                      />
                    </div>
                  </>
                )}
                {decisionError ? <div role="alert" className="text-sm text-destructive break-words [overflow-wrap:anywhere]">{decisionError}</div> : null}
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" onClick={() => setConfirmAction(null)} disabled={decisionLoading}>
                    Annuler
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={approve}
                    disabled={decisionLoading || !overrideAllowed || !overrideReasonOk || !overrideTypedOk}
                  >
                    {decisionLoading ? "Traitement..." : "Valider malgré les pièces manquantes"}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="text-sm text-muted-foreground">Aucun contenu.</div>
        )}
      </Modal>
    </div>
  );
}
