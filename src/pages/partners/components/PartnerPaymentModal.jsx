import { useEffect, useState } from "react";
import Badge from "../../../components/ui/Badge.jsx";
import Button from "../../../components/ui/Button.jsx";
import Input from "../../../components/ui/Input.jsx";
import Label from "../../../components/ui/Label.jsx";
import Modal from "../../../components/ui/Modal.jsx";
import { backofficeApi } from "../../../services/api.js";
import {
  CANCELLED_PAYOUT_STATUSES,
  CLOSED_PAYOUT_STATUSES,
  commissionTtc,
  computePartnerPayoutAmount,
  formatDate,
  formatMoney,
  orderLabel,
  payoutModeLabel,
  payoutUi,
  toDateTimeLocalValue,
  vatPercentLabel
} from "../partnersUtils.js";

/**
 * Ordre de paiement d'une ligne de reversement : paiement manuel / direct, programmation, annulation manuelle.
 * Les actions visent le partenaire de la ligne (`transaction.partnerId`), donc valables dans la vue globale.
 * `onDone` est appelé après une action réussie (le parent recharge la liste) ; `onClose` ferme sans action.
 * Mode de retrait : celui qu'utilisera le versement (réglage du partenaire, sinon global LID). S'il ne correspond pas à
 * l'opérateur du numéro, « Utiliser Moov Money et relancer » corrige le réglage (journalisé) puis relance le versement.
 * Un versement direct en échec laisse la fenêtre ouverte sur le nouveau motif.
 */
export default function PartnerPaymentModal({ transaction, onClose, onDone }) {
  const [scheduledAt, setScheduledAt] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [payoutSettings, setPayoutSettings] = useState(null);

  useEffect(() => {
    setScheduledAt(toDateTimeLocalValue(transaction?.scheduledAt || transaction?.eligibleAt));
    setError("");
    setActionLoading(false);
    setResult(null);
    setPayoutSettings(null);
    if (!transaction?.partnerId) return undefined;
    let cancelled = false;
    backofficeApi.partnerPaymentSettings(transaction.partnerId)
      .then((res) => { if (!cancelled) setPayoutSettings(res || null); })
      .catch(() => { if (!cancelled) setPayoutSettings(null); });
    return () => { cancelled = true; };
  }, [transaction]);

  // Ligne affichée : celle renvoyée par la dernière relance si elle a échoué, sinon celle de la liste
  const shown = result || transaction;
  const suggestedMode = payoutSettings?.suggestedWithdrawMode || "";
  const mismatch = Boolean(payoutSettings?.operatorMismatch && suggestedMode);

  const close = () => {
    if (actionLoading) return;
    if (result) onDone?.(); // la liste est rechargée : elle montre le dernier échec
    else onClose?.();
  };

  const payDirect = async (alignFirst) => {
    if (!transaction?.id || !transaction?.partnerId) return;
    setActionLoading(true);
    setError("");
    try {
      if (alignFirst) {
        setPayoutSettings(await backofficeApi.alignPartnerPayoutOperator(transaction.partnerId));
      }
      const res = await backofficeApi.payPartnerTransactionDirect(transaction.partnerId, transaction.id);
      setActionLoading(false);
      if (`${res?.payoutStatus || ""}`.toUpperCase().includes("FAILED")) {
        setResult(res);
        return;
      }
      await onDone?.();
    } catch (err) {
      setError(err?.message || "Impossible de lancer le paiement direct du partenaire.");
      setActionLoading(false);
    }
  };

  const run = async (action, fallbackMessage) => {
    if (!transaction?.id || !transaction?.partnerId) return;
    setActionLoading(true);
    setError("");
    try {
      await action();
      setActionLoading(false);
      await onDone?.();
    } catch (err) {
      setError(err?.message || fallbackMessage);
      setActionLoading(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(transaction)}
      onClose={close}
      title="Ordre de paiement partenaire"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-muted-foreground">
            {transaction ? `Commande ${orderLabel(transaction)}` : ""}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(() => {
              const currentStatus = `${shown?.payoutStatus || ""}`.trim().toUpperCase();
              const isAlreadyClosed = CLOSED_PAYOUT_STATUSES.includes(currentStatus);
              const isAlreadyCancelled = CANCELLED_PAYOUT_STATUSES.includes(currentStatus);
              return (
                <>
            <Button variant="outline" onClick={close} disabled={actionLoading}>
              Fermer
            </Button>
            <Button
              variant="outline"
              onClick={() => run(() => backofficeApi.payPartnerTransactionManual(transaction.partnerId, transaction.id), "Impossible d'enregistrer le paiement manuel du partenaire.")}
              disabled={actionLoading || !transaction || isAlreadyClosed}
            >
              {actionLoading ? "Traitement..." : "Paiement manuel"}
            </Button>
            <Button
              variant="outline"
              onClick={() => run(() => backofficeApi.cancelPartnerTransaction(transaction.partnerId, transaction.id), "Impossible d'annuler manuellement ce paiement partenaire.")}
              disabled={actionLoading || !transaction || isAlreadyClosed || isAlreadyCancelled}
            >
              {actionLoading ? "Traitement..." : "Annulation manuelle"}
            </Button>
            <Button
              variant="outline"
              onClick={() => run(() => backofficeApi.schedulePartnerTransaction(transaction.partnerId, transaction.id, scheduledAt.length === 16 ? `${scheduledAt}:00` : scheduledAt), "Impossible de programmer le paiement partenaire.")}
              disabled={actionLoading || !transaction || !scheduledAt || isAlreadyClosed}
            >
              {actionLoading ? "Traitement..." : "Enregistrer le paiement programmé"}
            </Button>
            <Button
              onClick={() => payDirect(false)}
              disabled={actionLoading || !transaction || isAlreadyClosed}
            >
              {actionLoading ? "Traitement..." : "Paiement direct"}
            </Button>
                </>
              );
            })()}
          </div>
        </div>
      }
    >
      {transaction ? (
        <div className="space-y-4">
          {error ? <div role="alert" className="rounded-lg border border-border bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</div> : null}
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-border bg-muted/20 p-3">
              <div className="text-xs text-muted-foreground">Partenaire</div>
              <div className="font-semibold text-foreground">{transaction.partnerName || "-"}</div>
            </div>
            <div className="rounded-xl border border-border bg-muted/20 p-3">
              <div className="text-xs text-muted-foreground">Statut courant</div>
              <div className="mt-1">
                <Badge {...payoutUi(shown.payoutStatus)} />
              </div>
            </div>
            {Number(transaction.deductedAdjustmentAmount) > 0 ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 md:col-span-2">
                <div className="text-xs text-amber-800">Dette déduite (retours après un versement précédent)</div>
                <div className="font-semibold text-amber-900">
                  {formatMoney(transaction.deductedAdjustmentAmount)} · versé :{" "}
                  {formatMoney(transaction.paidNetAmount)}
                </div>
              </div>
            ) : null}
            {shown.payoutError ? (
              <div className="rounded-xl border border-red-300 bg-red-50 p-3 md:col-span-2">
                <div className="text-xs text-red-800">Dernier échec du versement</div>
                <div className="font-semibold text-red-900">{shown.payoutError}</div>
              </div>
            ) : null}
            {payoutSettings ? (
              <div className={`rounded-xl border p-3 md:col-span-2 ${mismatch ? "border-red-300 bg-red-50" : "border-border bg-muted/20"}`}>
                <div className="text-xs text-muted-foreground">Mode de retrait utilisé par le versement</div>
                <div className="font-semibold text-foreground">
                  {payoutSettings.payoutWithdrawMode ? payoutModeLabel(payoutSettings.payoutWithdrawMode) : "Aucun"}
                  {payoutSettings.inheritedWithdrawMode ? " (réglage global LID, le partenaire n'a pas de réglage propre)" : ""}
                  {payoutSettings.payoutEnabled ? "" : " · versements désactivés pour ce partenaire"}
                </div>
                {mismatch ? (
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <span className="text-sm text-red-900">{payoutSettings.operatorMismatch}</span>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => payDirect(true)}
                      disabled={actionLoading || CLOSED_PAYOUT_STATUSES.includes(`${shown?.payoutStatus || ""}`.toUpperCase())}
                    >
                      {actionLoading ? "Traitement..." : `Utiliser ${payoutModeLabel(suggestedMode)} et relancer`}
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}
            <div className="rounded-xl border border-border bg-muted/20 p-3">
              <div className="text-xs text-muted-foreground">Montant commande</div>
              <div className="font-semibold text-foreground">{formatMoney(transaction.orderAmount)}</div>
            </div>
            <div className="rounded-xl border border-border bg-muted/20 p-3 md:col-span-2">
              <div className="text-xs text-muted-foreground">Détail de la commission (assiette : prix TTC des articles conservés)</div>
              <div className="text-sm text-foreground">
                Commission LID HT : {formatMoney(transaction.marginAmount)} · TVA sur commission (
                {vatPercentLabel(transaction)}) : {formatMoney(transaction.commissionVatAmount)} · Commission TTC :{" "}
                {formatMoney(commissionTtc(transaction))}
              </div>
              <div className="text-xs text-muted-foreground">
                Frais de paiement déduits du partenaire : {formatMoney(transaction.paymentFeeAmount)} · pris en charge par LID
                (parts remboursées sans faute du partenaire) : {formatMoney(transaction.paymentFeeBorneByPlatformAmount)}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-muted/20 p-3">
              <div className="text-xs text-muted-foreground">À verser</div>
              <div className="font-semibold text-foreground">
                {formatMoney(computePartnerPayoutAmount(transaction))}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-muted/20 p-3">
              <div className="text-xs text-muted-foreground">Date d’éligibilité</div>
              <div className="font-semibold text-foreground">{formatDate(transaction.eligibleAt)}</div>
            </div>
            <div className="rounded-xl border border-border bg-muted/20 p-3">
              <div className="text-xs text-muted-foreground">Paiement réellement effectué</div>
              <div className="font-semibold text-foreground">{formatDate(transaction.paidOutAt)}</div>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="partner-payment-scheduled-at">Paiement programmé</Label>
            <Input
              id="partner-payment-scheduled-at"
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Par défaut, la date vient de la date prévue en base. L’enregistrement met à jour l’ordre de paiement programmé qui sera exécuté par le worker backend.
            </p>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
