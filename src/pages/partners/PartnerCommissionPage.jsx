import Input from "../../components/ui/Input.jsx";
import SettingsCard from "../settings/components/SettingsCard.jsx";
import SettingsField from "../settings/components/SettingsField.jsx";
import SettingsStatus from "../settings/components/SettingsStatus.jsx";
import SaveBar from "../settings/components/SaveBar.jsx";
import { usePartnerCommission } from "./hooks/usePartnerCommission.js";

/**
 * /partners/reversements (ancienne URL /partners/commission redirigée) : réglages globaux appliqués à tous les partenaires (commission LID, frais de transaction).
 * Anciennement /settings/reversements (redirigée ici). Les versements eux-mêmes sont dans /partners/payments.
 * Données : appel ciblé /partners/commission-settings (plus l'agrégation Paramètres).
 */
export default function PartnerCommissionPage() {
  const { form, setField, loading, saving, error, success, load, submit } = usePartnerCommission();
  const disabled = loading || saving;

  return (
    <form onSubmit={submit} className="space-y-6">
      <SettingsStatus error={error} success={success} />

      <SettingsCard
        title="Reversements"
        description="Commission LID et frais de transaction retenus sur les ventes des partenaires avant reversement."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <SettingsField
            id="partner-margin"
            label="Commission LID sur les ventes partenaires (%)"
            hint="Saisir 10 pour 10 %."
          >
            <Input
              id="partner-margin"
              placeholder="10"
              type="number"
              min="0"
              step="0.1"
              value={form.partnerMarginPercent}
              onChange={(e) => setField("partnerMarginPercent")(e.target.value)}
              disabled={disabled}
            />
          </SettingsField>
          <SettingsField
            id="payment-fee"
            label="Frais de transaction déduits du partenaire (%)"
            hint="Saisir 3 pour 3 % (tarif Paiement Pro négocié : encaissement 3 %, reversement 2,5 %)."
          >
            <Input
              id="payment-fee"
              placeholder="3"
              type="number"
              min="0"
              step="0.1"
              value={form.paymentFeePercent}
              onChange={(e) => setField("paymentFeePercent")(e.target.value)}
              disabled={disabled}
            />
          </SettingsField>
        </div>
      </SettingsCard>

      <SaveBar saving={saving} loading={loading} onRefresh={load} />
    </form>
  );
}
