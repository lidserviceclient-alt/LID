import PageSEO from "@/components/PageSEO";
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Store,
  MapPin,
  Phone, 
  Mail, 
  Globe, 
  Instagram, 
  Facebook, 
  Save, 
  Upload,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Wallet
} from 'lucide-react';
import { motion } from 'framer-motion';
import { updateMyPartnerPreferences } from '@/services/partnerBackofficePreferencesService';
import {
  getMyPartnerSettingsCollection,
  getMyPayoutSettings,
  updateMyPartnerSettings,
  updateMyPayoutSettings,
} from '@/services/partnerBackofficeSettingsService';
import { PAYOUT_MODE_OPTIONS, payoutModeForPhone, payoutModeLabel, payoutOperatorMismatch } from '@/utils/payoutOperator';
import { uploadFile, uploadErrorMessage } from '@/services/fileStorageService';
import { usePartnerBackofficeBootstrap } from '@/features/partnerBackoffice/PartnerBackofficeBootstrapContext';
import { PartnerLogisticsPanel } from '@/components/partner/PartnerLogistics';
import { friendlyErrorMessage } from '@/utils/errorMessages';

// Seuil d'alerte de stock par défaut (identique à l'API) quand la préférence n'est pas encore renseignée.
const DEFAULT_STOCK_THRESHOLD = 5;

// Libellés métier des champs, pour expliquer un refus 400 (« le champ … est manquant ou mal formé »).
const FIELD_LABELS = {
  firstName: 'Prénom',
  lastName: 'Nom',
  phoneNumber: 'Téléphone',
  shopName: 'Nom de la boutique',
  shopDescription: 'Description courte',
  description: 'Description complète',
  logoUrl: 'Logo',
  backgroundUrl: 'Bannière de couverture',
  headOfficeAddress: 'Adresse physique',
  city: 'Ville',
  country: 'Pays',
  mainCategoryId: 'Catégorie principale',
  stockThreshold: "Seuil d'alerte de stock",
  websiteUrl: 'Site Web',
  instagramHandle: 'Instagram',
  facebookPage: 'Facebook',
  openingHoursJson: 'Horaires',
};

const saveErrorMessage = (e, fallback) => friendlyErrorMessage(e, fallback, { fieldLabels: FIELD_LABELS });

/** Seuil entier ≥ 1, valeur par défaut si absent ou invalide. */
const toStockThreshold = (value) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= 1 ? n : DEFAULT_STOCK_THRESHOLD;
};

/** Identifiant de catégorie valide (entier > 0) ou null. */
const toCategoryId = (value) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/**
 * Mise à jour partielle : seuls les champs renseignés sont envoyés (un champ absent conserve sa valeur côté API).
 * Jamais de null, et jamais les champs calculés par l'API (contractUpToDate, verifiedWithOverride, statut…).
 */
const compactPayload = (payload) =>
  Object.fromEntries(Object.entries(payload).filter(([, v]) => v !== null && v !== undefined && v !== ''));

export default function Settings() {
  const bootstrap = usePartnerBackofficeBootstrap();
  const [loading, setLoading] = useState(false);
  const [loadingPage, setLoadingPage] = useState(true);
  const [success, setSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const logoInputRef = useRef(null);
  const bannerInputRef = useRef(null);
  const [mainCategories, setMainCategories] = useState([]);

  const [settings, setSettings] = useState({
    partnerId: "",
    firstName: "",
    lastName: "",
    email: "",
    phoneNumber: "",
    headOfficeAddress: "",
    city: "",
    country: "",
    shopName: "",
    shopDescription: "",
    description: "",
    logoUrl: "",
    backgroundUrl: "",
    mainCategoryId: null,
  });

  // Mode de retrait des versements : proposé d'après le numéro tant que le partenaire n'a pas choisi lui-même
  const [payout, setPayout] = useState({ loaded: false, savedMode: "", mode: "", enabled: false, proposed: false });
  const [payoutModeChosen, setPayoutModeChosen] = useState(false);

  const applyPayoutSettings = (res) => {
    const saved = res?.payoutWithdrawMode || "";
    const proposed = res?.operatorMismatch && res?.suggestedWithdrawMode ? res.suggestedWithdrawMode : "";
    setPayoutModeChosen(false);
    setPayout({
      loaded: true,
      savedMode: saved,
      mode: proposed || saved || res?.suggestedWithdrawMode || "",
      enabled: Boolean(res?.payoutEnabled),
      proposed: Boolean(proposed) || (!saved && Boolean(res?.suggestedWithdrawMode)),
    });
  };

  const loadPayoutSettings = async () => {
    try {
      applyPayoutSettings(await getMyPayoutSettings());
    } catch {
      setPayout((p) => ({ ...p, loaded: false }));
    }
  };

  const changePhone = (value) => {
    setSettings((p) => ({ ...p, phoneNumber: value }));
    if (!payoutModeChosen) {
      const suggested = payoutModeForPhone(value);
      if (suggested) {
        setPayout((p) => ({ ...p, mode: suggested, proposed: suggested !== p.savedMode }));
      }
    }
  };

  const payoutMismatch = payout.loaded ? payoutOperatorMismatch(settings.phoneNumber, payout.mode) : "";

  const [prefs, setPrefs] = useState({
    stockThreshold: DEFAULT_STOCK_THRESHOLD,
    websiteUrl: "",
    instagramHandle: "",
    facebookPage: "",
    openingHoursJson: "{}",
  });

  const [hours, setHours] = useState({
    Lundi: { open: "09:00", close: "18:00" },
    Mardi: { open: "09:00", close: "18:00" },
    Mercredi: { open: "09:00", close: "18:00" },
    Jeudi: { open: "09:00", close: "18:00" },
    Vendredi: { open: "09:00", close: "18:00" },
    Samedi: { open: "09:00", close: "18:00" },
    Dimanche: { closed: true },
  });

  const weekdays = useMemo(() => ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"], []);

  const applySettingsCollection = (collection) => {
      const s = collection?.settings || {};
      const p = collection?.preferences || {};
      setSettings((prev) => ({
        ...prev,
        partnerId: s?.partnerId || "",
        firstName: s?.firstName || "",
        lastName: s?.lastName || "",
        email: s?.email || "",
        phoneNumber: s?.phoneNumber || "",
        headOfficeAddress: s?.headOfficeAddress || "",
        city: s?.city || "",
        country: s?.country || "",
        shopName: s?.shopName || "",
        shopDescription: s?.shopDescription || "",
        description: s?.description || "",
        logoUrl: s?.logoUrl || "",
        backgroundUrl: s?.backgroundUrl || "",
        mainCategoryId: toCategoryId(s?.mainCategoryId),
      }));

      setPrefs({
        stockThreshold: toStockThreshold(p?.stockThreshold),
        websiteUrl: p?.websiteUrl || "",
        instagramHandle: p?.instagramHandle || "",
        facebookPage: p?.facebookPage || "",
        openingHoursJson: p?.openingHoursJson || "{}",
      });

      try {
        const parsed = JSON.parse(p?.openingHoursJson || "{}");
        if (parsed && typeof parsed === "object") {
          setHours((prev) => ({ ...prev, ...parsed }));
        }
      } catch {
      }
  };

  const applyCategoriesCollection = (collection, currentMainCategoryId) => {
      const cats = collection?.categories || [];
      const mains = (Array.isArray(cats) ? cats : [])
        .filter((c) => !c?.parentId && !c?.parent_id)
        .map((c) => ({ id: Number(c?.id), name: c?.nom || c?.name }))
        .filter((c) => Number.isFinite(c.id) && c.name);
      setMainCategories(mains);
      if ((currentMainCategoryId || 0) <= 0 && mains.length > 0) {
        setSettings((prev) => ({ ...prev, mainCategoryId: mains[0].id }));
      }
  };

  const hydrate = async () => {
    setLoadingPage(true);
    setErrorMsg("");
    try {
      const collection = await getMyPartnerSettingsCollection();
      applySettingsCollection(collection);
    } catch (e) {
      setErrorMsg(friendlyErrorMessage(e, "Impossible de charger les paramètres."));
    } finally {
      setLoadingPage(false);
    }
  };

  useEffect(() => {
    if (bootstrap?.routeKey !== 'settings') {
      return;
    }
    if (!bootstrap?.isSettingsCollectionResolved || !bootstrap?.isCategoriesCollectionResolved) {
      setLoadingPage(true);
      return;
    }
    if (bootstrap?.settingsCollection) {
      applySettingsCollection(bootstrap.settingsCollection);
      loadPayoutSettings();
      applyCategoriesCollection(bootstrap.categoriesCollection, bootstrap.settingsCollection?.settings?.mainCategoryId);
      setLoadingPage(false);
      setErrorMsg("");
      return;
    }
    setLoadingPage(false);
    setErrorMsg("Impossible de charger les paramètres.");
    // loadPayoutSettings ne lit que des setters : rechargé à chaque collection résolue, pas à chaque rendu
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bootstrap]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg("");
    if (payoutMismatch) {
      setErrorMsg(payoutMismatch);
      setLoading(false);
      return;
    }
    try {
      // Mode de retrait d'abord : il est vérifié contre le numéro saisi, que PUT /settings vérifie ensuite
      if (payout.loaded && payout.mode && (payout.mode !== payout.savedMode || payout.proposed)) {
        applyPayoutSettings(await updateMyPayoutSettings({
          payoutWithdrawMode: payout.mode,
          phoneNumber: settings.phoneNumber || null,
        }));
      }
      await updateMyPartnerSettings(compactPayload({
        firstName: settings.firstName,
        lastName: settings.lastName,
        phoneNumber: settings.phoneNumber,
        shopName: settings.shopName,
        shopDescription: settings.shopDescription,
        description: settings.description,
        logoUrl: settings.logoUrl,
        backgroundUrl: settings.backgroundUrl,
        headOfficeAddress: settings.headOfficeAddress,
        city: settings.city,
        country: settings.country,
        mainCategoryId: toCategoryId(settings.mainCategoryId),
      }));
      await updateMyPartnerPreferences({
        stockThreshold: toStockThreshold(prefs.stockThreshold),
        websiteUrl: prefs.websiteUrl || null,
        instagramHandle: prefs.instagramHandle || null,
        facebookPage: prefs.facebookPage || null,
        openingHoursJson: JSON.stringify(hours || {}),
      });
      await hydrate();
      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
    } catch (e) {
      setErrorMsg(saveErrorMessage(e, "Échec de l'enregistrement. Veuillez réessayer."));
    } finally {
      setLoading(false);
    }
  };

  const handleLogoPick = async (file) => {
    if (!file) return;
    setErrorMsg("");
    setUploadingLogo(true);
    try {
      const res = await uploadFile(file, { folder: "partners" });
      const url = res?.url || "";
      if (url) {
        setSettings((p) => ({ ...p, logoUrl: url }));
      }
    } catch (e) {
      setErrorMsg(uploadErrorMessage(e, "Upload du logo impossible."));
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleBannerPick = async (file) => {
    if (!file) return;
    setErrorMsg("");
    setUploadingBanner(true);
    try {
      const res = await uploadFile(file, { folder: "partners" });
      const url = res?.url || "";
      if (url) {
        setSettings((p) => ({ ...p, backgroundUrl: url }));
      }
    } catch (e) {
      setErrorMsg(uploadErrorMessage(e, "Upload de la bannière impossible."));
    } finally {
      setUploadingBanner(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto p-2 space-y-8">
      <PageSEO title="Paramètres boutique" noindex />
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Paramètres de la Boutique</h1>
          <p className="text-gray-500 text-sm mt-1">Gérez les informations visibles par vos clients</p>
        </div>
        {success && (
          <motion.div 
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            className="flex items-center gap-2 text-green-600 bg-green-50 px-4 py-2 rounded-lg text-sm font-medium"
          >
            <CheckCircle2 size={18} />
            Modifications enregistrées
          </motion.div>
        )}
      </div>
      {errorMsg ? (
        <div className="rounded-xl border border-red-200 bg-red-50 text-red-700 px-4 py-3 text-sm font-medium">
          {errorMsg}
        </div>
      ) : null}
      {loadingPage ? (
        <div className="rounded-xl border border-gray-200 bg-white px-4 py-5 text-sm text-gray-500">Chargement des paramètres...</div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-8">
        {/* Branding Section */}
        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm space-y-6">
          <div className="flex items-center gap-3 border-b border-gray-100 pb-4">
            <Store className="text-blue-600" size={24} />
            <h2 className="text-lg font-bold text-gray-900">Identité Visuelle</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="space-y-4">
              <label className="block text-sm font-medium text-gray-700">Logo</label>
              <div className="flex items-center gap-4">
                <div
                  className="w-24 h-24 bg-gray-100 rounded-xl border-2 border-dashed border-gray-300 flex items-center justify-center text-gray-400 overflow-hidden relative group cursor-pointer hover:border-blue-500 transition-colors"
                  onClick={() => logoInputRef.current?.click()}
                >
                  <img src={settings.logoUrl || "/imgs/logo.png"} alt="Logo" className="w-full h-full object-cover" />
                  <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    {uploadingLogo ? (
                      <span className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <Upload className="text-white" size={24} />
                    )}
                  </div>
                </div>
                <div className="text-xs text-gray-500">
                  <p>PNG, JPG ou SVG.</p>
                  <p>Max 2MB.</p>
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="mt-2 text-blue-600 font-medium hover:underline"
                  >
                    Changer le logo
                  </button>
                </div>
              </div>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleLogoPick(e.target.files?.[0])}
              />
            </div>

            <div className="space-y-4">
              <label className="block text-sm font-medium text-gray-700">Bannière de couverture</label>
              <div
                className="w-full h-24 bg-gray-100 rounded-xl border-2 border-dashed border-gray-300 flex items-center justify-center text-gray-400 cursor-pointer hover:border-blue-500 transition-colors overflow-hidden relative"
                onClick={() => bannerInputRef.current?.click()}
              >
                {settings.backgroundUrl ? (
                  <img src={settings.backgroundUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />
                ) : null}
                <div className="relative flex items-center gap-2">
                  {uploadingBanner ? (
                    <span className="w-5 h-5 border-2 border-gray-400/30 border-t-gray-500 rounded-full animate-spin" />
                  ) : (
                    <Upload size={20} />
                  )}
                  <span className="text-sm">{settings.backgroundUrl ? "Changer l'image" : "Téléverser une image"}</span>
                </div>
              </div>
              <input
                ref={bannerInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleBannerPick(e.target.files?.[0])}
              />
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Nom de la boutique</label>
              <input 
                type="text" 
                value={settings.shopName}
                onChange={(e) => setSettings((p) => ({ ...p, shopName: e.target.value }))}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Description courte</label>
              <textarea 
                rows={3}
                value={settings.shopDescription}
                onChange={(e) => setSettings((p) => ({ ...p, shopDescription: e.target.value }))}
                className="bg-gray-50 w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all resize-none"
                maxLength={150}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Description complète</label>
              <textarea
                rows={4}
                value={settings.description}
                onChange={(e) => setSettings((p) => ({ ...p, description: e.target.value }))}
                className="bg-gray-50 w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all resize-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Catégorie principale</label>
              <select
                value={settings.mainCategoryId ?? ""}
                onChange={(e) => setSettings((p) => ({ ...p, mainCategoryId: Number(e.target.value) || p.mainCategoryId }))}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              >
                {(mainCategories.length > 0 ? mainCategories : [{ id: 1, name: "Mode & Accessoires" }]).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Inventory Settings */}
        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm space-y-6">
          <div className="flex items-center gap-3 border-b border-gray-100 pb-4">
            <AlertTriangle className="text-yellow-600" size={24} />
            <h2 className="text-lg font-bold text-gray-900">Préférences d'Inventaire</h2>
          </div>
          
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Seuil d'alerte de stock faible</label>
              <p className="text-sm text-gray-500 mb-4">
                Recevoir une alerte lorsque le stock d'un produit descend en dessous de ce nombre.
              </p>
              <div className="flex items-center gap-4">
                <input 
                  type="number" 
                  min="1"
                  max="100"
                  value={prefs.stockThreshold}
                  onChange={(e) => setPrefs((p) => ({ ...p, stockThreshold: parseInt(e.target.value || "0") }))}
                  className="w-24 px-4 py-2 border border-gray-200 rounded-lg bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium text-center"
                />
                <span className="text-sm text-gray-600">unités</span>
              </div>
            </div>
          </div>
        </div>

        {/* Contact & Location */}
        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm space-y-6">
          <div className="flex items-center gap-3 border-b border-gray-100 pb-4">
            <MapPin className="text-orange-600" size={24} />
            <h2 className="text-lg font-bold text-gray-900">Contact & Localisation</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Email professionnel</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                <input 
                  type="email" 
                  value={settings.email}
                  disabled
                  className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Téléphone</label>
              <div className="relative">
                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                <input 
                  type="tel" 
                  value={settings.phoneNumber}
                  onChange={(e) => changePhone(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                />
              </div>
            </div>
            {payout.loaded ? (
              <div className="md:col-span-2 rounded-xl border border-gray-100 bg-gray-50 p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <Wallet className="text-orange-600" size={18} />
                  <label htmlFor="payout-mode" className="text-sm font-medium text-gray-700">Réception de vos versements</label>
                </div>
                <p className="text-xs text-gray-500">
                  LID vous verse vos ventes par mobile money sur le numéro ci-dessus. L'opérateur doit correspondre au
                  numéro (01 Moov, 05 MTN, 07 Orange) ; Wave accepte tout numéro.
                </p>
                <select
                  id="payout-mode"
                  value={payout.mode}
                  onChange={(e) => {
                    setPayoutModeChosen(true);
                    setPayout((p) => ({ ...p, mode: e.target.value, proposed: false }));
                  }}
                  className="w-full md:w-1/2 px-4 py-2 border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                >
                  {!payout.mode ? <option value="">Choisissez votre opérateur</option> : null}
                  {PAYOUT_MODE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
                {payout.proposed && !payoutModeChosen && payout.mode ? (
                  <p className="text-xs text-amber-700">
                    {payoutModeLabel(payout.mode)} proposé d'après votre numéro : enregistrez pour l'appliquer.
                  </p>
                ) : null}
                {payoutMismatch ? <p className="text-xs text-red-600">{payoutMismatch}</p> : null}
                {!payout.enabled ? (
                  <p className="text-xs text-gray-500">Vos versements automatiques ne sont pas encore activés par LID.</p>
                ) : null}
              </div>
            ) : null}
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Adresse physique</label>
              <div className="relative">
                <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                <input 
                  type="text" 
                  value={settings.headOfficeAddress}
                  onChange={(e) => setSettings((p) => ({ ...p, headOfficeAddress: e.target.value }))}
                  className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Ville</label>
              <input
                type="text"
                value={settings.city}
                onChange={(e) => setSettings((p) => ({ ...p, city: e.target.value }))}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Pays</label>
              <input
                type="text"
                value={settings.country}
                onChange={(e) => setSettings((p) => ({ ...p, country: e.target.value }))}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              />
            </div>
          </div>
        </div>

        {/* Socials & Hours */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm space-y-6">
            <div className="flex items-center gap-3 border-b border-gray-100 pb-4">
              <Globe className="text-purple-600" size={24} />
              <h2 className="text-lg font-bold text-gray-900">Réseaux Sociaux</h2>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Site Web</label>
                <div className="relative">
                  <Globe className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                  <input 
                    type="url" 
                    placeholder="https://votre-site.com"
                    value={prefs.websiteUrl}
                    onChange={(e) => setPrefs((p) => ({ ...p, websiteUrl: e.target.value }))}
                    className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Instagram</label>
                <div className="relative">
                  <Instagram className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                  <input 
                    type="text" 
                    placeholder="@votre_boutique"
                    value={prefs.instagramHandle}
                    onChange={(e) => setPrefs((p) => ({ ...p, instagramHandle: e.target.value }))}
                    className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Facebook</label>
                <div className="relative">
                  <Facebook className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                  <input 
                    type="text" 
                    placeholder="Page Facebook"
                    value={prefs.facebookPage}
                    onChange={(e) => setPrefs((p) => ({ ...p, facebookPage: e.target.value }))}
                    className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm space-y-6">
            <div className="flex items-center gap-3 border-b border-gray-100 pb-4">
              <Clock className="text-teal-600" size={24} />
              <h2 className="text-lg font-bold text-gray-900">Horaires</h2>
            </div>
            <div className="space-y-3">
              {weekdays.map((day) => (
                <div key={day} className="flex items-center justify-between text-sm">
                  <span className="font-medium text-gray-700">{day}</span>
                  <div className="flex items-center gap-2">
                    <input 
                      type="time" 
                      value={hours?.[day]?.open || "09:00"}
                      onChange={(e) => setHours((p) => ({ ...p, [day]: { ...(p?.[day] || {}), open: e.target.value } }))}
                      className="px-2 py-1 border border-gray-200 rounded-md bg-gray-50 text-xs"
                    />
                    <span className="text-gray-400">-</span>
                    <input 
                      type="time" 
                      value={hours?.[day]?.close || "18:00"}
                      onChange={(e) => setHours((p) => ({ ...p, [day]: { ...(p?.[day] || {}), close: e.target.value } }))}
                      className="px-2 py-1 border border-gray-200 rounded-md bg-gray-50 text-xs"
                    />
                  </div>
                </div>
              ))}
              <div className="flex items-center justify-between text-sm pt-2 border-t border-gray-100">
                <span className="font-medium text-red-500">Dimanche</span>
                <div className="flex items-center gap-2">
                  <label className="text-xs text-gray-500">Fermé</label>
                  <input
                    type="checkbox"
                    checked={!!hours?.Dimanche?.closed}
                    onChange={(e) => setHours((p) => ({ ...p, Dimanche: { ...(p?.Dimanche || {}), closed: e.target.checked, open: p?.Dimanche?.open || "09:00", close: p?.Dimanche?.close || "13:00" } }))}
                  />
                </div>
              </div>
              {!hours?.Dimanche?.closed ? (
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-gray-700">Dimanche</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="time"
                      value={hours?.Dimanche?.open || "09:00"}
                      onChange={(e) => setHours((p) => ({ ...p, Dimanche: { ...(p?.Dimanche || {}), open: e.target.value } }))}
                      className="px-2 py-1 border border-gray-200 rounded-md bg-gray-50 text-xs"
                    />
                    <span className="text-gray-400">-</span>
                    <input
                      type="time"
                      value={hours?.Dimanche?.close || "13:00"}
                      onChange={(e) => setHours((p) => ({ ...p, Dimanche: { ...(p?.Dimanche || {}), close: e.target.value } }))}
                      className="px-2 py-1 border border-gray-200 rounded-md bg-gray-50 text-xs"
                    />
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* Save Button */}
        <div className="sticky bottom-4 bg-white/80 backdrop-blur-md p-4 rounded-2xl border border-gray-200 shadow-lg flex justify-end">
          <button 
            type="submit" 
            disabled={loading}
            className="flex items-center gap-2 bg-black text-white px-8 py-3 rounded-xl hover:bg-gray-800 transition-all font-medium disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? (
              <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <Save size={20} />
            )}
            {loading ? 'Enregistrement...' : 'Enregistrer les modifications'}
          </button>
        </div>
      </form>

      {/* Regle R4 : mode de livraison (A/B), adresse de retrait et frais de collecte */}
      <PartnerLogisticsPanel />
    </div>
  );
}
