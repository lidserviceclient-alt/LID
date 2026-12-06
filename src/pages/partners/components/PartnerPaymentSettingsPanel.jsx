import { useEffect, useState } from "react";
import Badge from "../../../components/ui/Badge.jsx";
import Button from "../../../components/ui/Button.jsx";
import Input from "../../../components/ui/Input.jsx";
import Label from "../../../components/ui/Label.jsx";
import Select from "../../../components/ui/Select.jsx";
import { backofficeApi } from "../../../services/api.js";
import { PARTNER_PAYOUT_WITHDRAW_OPTIONS, PARTNER_SETTLEMENT_OPTIONS, statusUi } from "../partnersUtils.js";

const EMPTY_FORM = {
  settlementMode: "DEDUCT_SHIPPING_AND_RETURN_COST",
  marginPercent: "0",
  payoutWithdrawMode: "",
  payoutEnabled: false
};

/**
 * Fiche paiement d'un partenaire : identité (résumé) et paramètres de reversement (règlement, marge, mode, activation).
 * Affichée par la page Paiements quand la liste est filtrée sur un partenaire. `onSaved` : le parent recharge ses lignes.
 */
export default function PartnerPaymentSettingsPanel({ partnerId, onSaved, onPartnerLoaded }) {
  const [partner, setPartner] = useState(null);
  const [paymentSettings, setPaymentSettings] = useState(null);
  const [paymentSettingsForm, setPaymentSettingsForm] = useState(EMPTY_FORM);
  const [paymentSettingsLoading, setPaymentSettingsLoading] = useState(false);
  const [paymentSettingsSaving, setPaymentSettingsSaving] = useState(false);
  const [paymentSettingsError, setPaymentSettingsError] = useState("");
  const [paymentSettingsSuccess, setPaymentSettingsSuccess] = useState("");

  const applyPaymentSettings = (settings) => {
    setPaymentSettings(settings || null);
    setPaymentSettingsForm({
      settlementMode: settings?.settlementMode || "DEDUCT_SHIPPING_AND_RETURN_COST",
      marginPercent: Number.isFinite(Number(settings?.marginPercent)) ? String(settings.marginPercent) : "0",
      payoutWithdrawMode: settings?.payoutWithdrawMode || "",
      payoutEnabled: Boolean(settings?.payoutEnabled)
    });
  };

  // Changement de partenaire : les réponses du précédent sont ignorées (drapeau `cancelled`).
  useEffect(() => {
    if (!partnerId) return undefined;
    let cancelled = false;
    setPartner(null);
    setPaymentSettingsLoading(true);
    setPaymentSettingsError("");
    setPaymentSettingsSuccess("");
    backofficeApi.partner(partnerId)
      .then((res) => { if (!cancelled) { setPartner(res); onPartnerLoaded?.(res); } })
      .catch(() => { if (!cancelled) setPartner(null); });
    backofficeApi.partnerPaymentSettings(partnerId)
      .then((res) => { if (!cancelled) applyPaymentSettings(res); })
      .catch((err) => {
        if (cancelled) return;
        setPaymentSettingsError(err?.message || "Impossible de charger les paramètres de paiement partenaire.");
        applyPaymentSettings(null);
      })
      .finally(() => { if (!cancelled) setPaymentSettingsLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partnerId]);

  const savePaymentSettings = async () => {
    if (!partnerId || paymentSettingsSaving) return;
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
      const res = await backofficeApi.updatePartnerPaymentSettings(partnerId, payload);
      applyPaymentSettings(res);
      setPaymentSettingsSuccess("Paramètres de paiement sauvegardés.");
      await onSaved?.();
    } catch (err) {
      setPaymentSettingsError(err?.message || "Impossible de sauvegarder les paramètres de paiement partenaire.");
    } finally {
      setPaymentSettingsSaving(false);
    }
  };

  if (!partnerId) return null;

  return (
    <div className="space-y-4">
      {partner ? (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-border bg-muted/20 p-3">
          <div className="text-xs text-muted-foreground">Partenaire</div>
          <div className="font-semibold text-foreground">
            {`${partner.firstName || ""} ${partner.lastName || ""}`.trim() || "-"}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-muted/20 p-3">
          <div className="text-xs text-muted-foreground">Boutique</div>
          <div className="font-semibold text-foreground">{partner.shopName || "-"}</div>
        </div>
        <div className="rounded-lg border border-border bg-muted/20 p-3">
          <div className="text-xs text-muted-foreground">Email</div>
          <div className="font-semibold text-foreground">{partner.email || "-"}</div>
        </div>
        <div className="rounded-lg border border-border bg-muted/20 p-3">
          <div className="text-xs text-muted-foreground">Statut</div>
          <div className="mt-1">
            <Badge {...statusUi(partner.registrationStatus)} />
          </div>
        </div>
      </div>
      ) : (
        <div className="text-sm text-muted-foreground">Chargement du partenaire…</div>
      )}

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
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
            Configuration active pour {paymentSettings.partnerId || partnerId}.
          </div>
        ) : null}
      </div>

    </div>
  );
}
