import { useCallback, useEffect, useState } from "react";
import { backofficeApi } from "../../../services/api.js";
import { toPercentInput } from "../../settings/settingsUtils.js";

const toForm = (dto) => ({
  partnerMarginPercent: toPercentInput(dto?.partnerMarginPercent, "10"),
  paymentFeePercent: toPercentInput(dto?.paymentFeePercent, "3")
});

const parsePercent = (raw) => Number(`${raw ?? ""}`.trim().replace(",", "."));

/**
 * Partenaires > Commission et frais : appel ciblé GET / PUT /api/v1/backoffice/partners/commission-settings
 * (ni l'agrégation Paramètres, ni tout le profil boutique). Le PUT ne modifie que ces deux taux ; la réponse
 * remplace le formulaire, il n'y a pas d'autre cache front à invalider (règlements et fiches partenaires relisent
 * le taux côté serveur).
 */
export function usePartnerCommission() {
  const [form, setForm] = useState(() => toForm(null));
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      setForm(toForm(await backofficeApi.partnerCommissionSettings()));
    } catch (err) {
      setError(err?.message || "Impossible de charger la commission et les frais.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const setField = (field) => (value) => setForm((s) => ({ ...s, [field]: value }));

  const submit = async (e) => {
    e?.preventDefault?.();
    if (saving) return;
    setError("");
    setSuccess("");
    const margin = parsePercent(form.partnerMarginPercent);
    const fee = parsePercent(form.paymentFeePercent);
    if (!Number.isFinite(margin) || margin < 0) {
      setError("Commission LID invalide.");
      return;
    }
    if (!Number.isFinite(fee) || fee < 0) {
      setError("Frais de transaction invalides.");
      return;
    }
    setSaving(true);
    try {
      // Fraction (0,10 = 10 %) : évite qu'une saisie de « 1 » soit lue comme 100 %
      const saved = await backofficeApi.updatePartnerCommissionSettings({
        partnerMarginPercent: margin / 100,
        paymentFeePercent: fee / 100
      });
      setForm(toForm(saved));
      setSuccess("Commission et frais sauvegardés.");
    } catch (err) {
      setError(err?.message || "Impossible de sauvegarder la commission et les frais.");
    } finally {
      setSaving(false);
    }
  };

  return { form, setField, loading, saving, error, success, load, submit };
}
