import { useEffect, useState } from "react";
import { backofficeApi } from "../../../services/api.js";
import { patchSettingsResolver } from "../../../resolvers/settingsResolver.js";
import { toVatPercentInput } from "../settingsUtils.js";
import { useSettingsSeed } from "./useSettingsSeed.js";

const INITIAL_SHOP_FORM = {
  storeName: "",
  contactEmail: "",
  contactPhone: "",
  city: "",
  logoUrl: "",
  slogan: "",
  activitySector: "ECOMMERCE",
  shippingPolicyNote: "",
  vatPercent: "18",
  returnWindowUnit: "DAYS",
  returnWindowMin: "7",
  returnWindowMax: "7",
  internationalReturnWindowDays: "21",
  customerRefundMode: "FULL_WITH_SHIPPING",
  partnerSettlementMode: "DEDUCT_SHIPPING_AND_RETURN_COST",
  returnShippingCostAmount: "0",
  partnerPayoutWithdrawMode: "",
  returnPolicyText: "",
  legalName: "",
  legalAddress: "",
  legalRccm: "",
  legalNinea: "",
  legalDfeNumber: "",
  legalCapital: ""
};

// Même mapping pour `settingsCollection().shopProfile` et `appConfig()`.
const toShopForm = (cfg) => ({
  storeName: cfg?.storeName || "",
  contactEmail: cfg?.contactEmail || "",
  contactPhone: cfg?.contactPhone || "",
  city: cfg?.city || "",
  logoUrl: cfg?.logoUrl || "",
  slogan: cfg?.slogan || "",
  activitySector: cfg?.activitySector || "ECOMMERCE",
  shippingPolicyNote: cfg?.shippingPolicyNote || "",
  vatPercent: toVatPercentInput(cfg?.vatPercent),
  returnWindowUnit: cfg?.returnWindowUnit || "DAYS",
  returnWindowMin: `${cfg?.returnWindowMin ?? 7}`,
  returnWindowMax: `${cfg?.returnWindowMax ?? 7}`,
  internationalReturnWindowDays: `${cfg?.internationalReturnWindowDays ?? 21}`,
  customerRefundMode: cfg?.customerRefundMode || "FULL_WITH_SHIPPING",
  partnerSettlementMode: cfg?.partnerSettlementMode || "DEDUCT_SHIPPING_AND_RETURN_COST",
  returnShippingCostAmount: `${cfg?.returnShippingCostAmount ?? 0}`,
  partnerPayoutWithdrawMode: cfg?.partnerPayoutWithdrawMode || "",
  returnPolicyText: cfg?.returnPolicyText || "",
  legalName: cfg?.legalName || "",
  legalAddress: cfg?.legalAddress || "",
  legalRccm: cfg?.legalRccm || "",
  legalNinea: cfg?.legalNinea || "",
  legalDfeNumber: cfg?.legalDfeNumber || "",
  legalCapital: cfg?.legalCapital || ""
});

/**
 * Configuration boutique (`appConfig`) partagée par les pages Boutique, Retours (politique) et Livraison (note de livraison).
 * La commission et les frais partenaires n'en font plus partie : Partenaires > Commission et frais (endpoint dédié) ;
 * l'API conserve ces deux taux quand ils sont absents du PUT /app-config.
 *
 * L'objet est TOUJOURS envoyé en entier à `updateAppConfig` : chaque page part des dernières
 * valeurs serveur (cache de la collection, rafraîchi après chaque sauvegarde), de sorte qu'une
 * sauvegarde depuis une page n'écrase pas les champs gérés par une autre.
 *
 * - `useShopProfile()` : pages de /settings et Retours, alimentées par l'agrégation Paramètres.
 * - `useShopProfileFromAppConfig()` : hors /settings (Livraison), chargé par GET /app-config sans l'agrégation.
 */
function useShopProfileState() {
  const [shopForm, setShopForm] = useState(INITIAL_SHOP_FORM);
  const [shopLoading, setShopLoading] = useState(false);
  const [shopSaving, setShopSaving] = useState(false);
  const [shopError, setShopError] = useState("");
  const [shopSuccess, setShopSuccess] = useState("");

  const setField = (field) => (value) => setShopForm((s) => ({ ...s, [field]: value }));

  async function loadShopProfile() {
    try {
      setShopLoading(true);
      setShopError("");
      const cfg = await backofficeApi.appConfig();
      setShopForm(toShopForm(cfg));
      patchSettingsResolver({ shopProfile: cfg });
    } catch (err) {
      setShopError(err?.message || "Impossible de charger les informations boutique.");
    } finally {
      setShopLoading(false);
    }
  }

  const saveShopProfile = async () => {
    if (shopSaving) return;
    setShopError("");
    setShopSuccess("");
    setShopSaving(true);
    try {
      const vatPercent = Number(`${shopForm.vatPercent || ""}`.trim().replace(",", "."));
      if (!Number.isFinite(vatPercent) || vatPercent < 0) {
        throw new Error("TVA invalide.");
      }
      const returnWindowMin = Number.parseInt(`${shopForm.returnWindowMin || ""}`.trim(), 10);
      const returnWindowMax = Number.parseInt(`${shopForm.returnWindowMax || ""}`.trim(), 10);
      const internationalReturnWindowDays = Number.parseInt(`${shopForm.internationalReturnWindowDays || ""}`.trim(), 10);
      const returnShippingCostAmount = Number(`${shopForm.returnShippingCostAmount || ""}`.trim().replace(",", "."));
      if (!Number.isInteger(returnWindowMin) || returnWindowMin <= 0) {
        throw new Error("Intervalle retour min invalide.");
      }
      if (!Number.isInteger(returnWindowMax) || returnWindowMax < returnWindowMin) {
        throw new Error("Intervalle retour max invalide.");
      }
      if (!Number.isInteger(internationalReturnWindowDays) || internationalReturnWindowDays <= 0) {
        throw new Error("Délai de retour international invalide.");
      }
      if (!Number.isFinite(returnShippingCostAmount) || returnShippingCostAmount < 0) {
        throw new Error("Coût de retour invalide.");
      }
      await backofficeApi.updateAppConfig({
        storeName: shopForm.storeName,
        contactEmail: shopForm.contactEmail,
        contactPhone: shopForm.contactPhone,
        city: shopForm.city,
        logoUrl: shopForm.logoUrl || null,
        slogan: shopForm.slogan || null,
        activitySector: shopForm.activitySector || null,
        shippingPolicyNote: shopForm.shippingPolicyNote || null,
        vatPercent,
        returnWindowUnit: shopForm.returnWindowUnit || "DAYS",
        returnWindowMin,
        returnWindowMax,
        internationalReturnWindowDays,
        customerRefundMode: shopForm.customerRefundMode || "FULL_WITH_SHIPPING",
        partnerSettlementMode: shopForm.partnerSettlementMode || "DEDUCT_SHIPPING_AND_RETURN_COST",
        returnShippingCostAmount,
        partnerPayoutWithdrawMode: shopForm.partnerPayoutWithdrawMode || null,
        returnPolicyText: shopForm.returnPolicyText || null,
        // Mentions légales des factures (chaîne vide = effacer ; l'API ignore un champ absent)
        legalName: shopForm.legalName,
        legalAddress: shopForm.legalAddress,
        legalRccm: shopForm.legalRccm,
        legalNinea: shopForm.legalNinea,
        legalDfeNumber: shopForm.legalDfeNumber,
        legalCapital: shopForm.legalCapital
      });
      setShopSuccess("Informations boutique sauvegardées.");
      await loadShopProfile();
    } catch (err) {
      setShopError(err?.message || "Impossible de sauvegarder les informations boutique.");
    } finally {
      setShopSaving(false);
    }
  };

  const submitShop = async (e) => {
    e.preventDefault();
    await saveShopProfile();
  };

  return {
    setShopForm,
    setShopLoading,
    setShopError,
    shopForm,
    setField,
    shopLoading,
    shopSaving,
    shopError,
    shopSuccess,
    loadShopProfile,
    submitShop
  };
}

const publicShopProfile = ({ setShopForm, setShopLoading, setShopError, ...rest }) => rest;

/** Pages de /settings (et Retours) : alimentées par l'agrégation Paramètres (`settingsCollection().shopProfile`). */
export function useShopProfile() {
  const state = useShopProfileState();
  const { setShopForm, setShopLoading, setShopError } = state;
  useSettingsSeed("shopProfile", {
    apply: (shopProfile) => setShopForm(toShopForm(shopProfile || {})),
    setLoading: setShopLoading,
    setError: setShopError
  });
  return publicShopProfile(state);
}

/** Hors /settings : chargement ciblé GET /app-config au montage, sans charger l'agrégation Paramètres. */
export function useShopProfileFromAppConfig() {
  const state = useShopProfileState();
  const { loadShopProfile } = state;
  useEffect(() => {
    loadShopProfile(); // chargement unique au montage
  }, []); // loadShopProfile est recréée à chaque rendu : ne pas la mettre en dépendance
  return publicShopProfile(state);
}
