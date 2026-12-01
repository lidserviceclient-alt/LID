import React, { useEffect, useMemo, useState } from "react";
import PageSEO from "@/components/PageSEO";
import { motion, AnimatePresence } from "framer-motion";
import { Link, useNavigate } from "react-router-dom";
import { 
  Trash2, Minus, Plus, ShoppingBag, ArrowRight, ArrowLeft, 
  Truck, ShieldCheck, Tag, CreditCard, Star, Package, CheckCircle2 
} from "lucide-react";
import { useCart } from "@/features/cart/CartContext";
import { toast } from "sonner";
import CheckoutFlow from "../components/CheckoutFlow";
import { getCurrentUserPayload, isAuthenticated } from "@/services/authService.js";
import { quoteCheckout } from "@/services/orderService.js";
import { getCatalogProductsPage, getFeaturedCatalogProducts } from "@/services/productService";
import { resolveBackendAssetUrl } from "@/services/categoryService";
import { useAppConfig } from "@/features/appConfig/useAppConfig";
import { friendlyErrorMessage } from '@/utils/errorMessages';
import { readStoredZone, storeZone, useShippingZones } from '@/services/shippingZoneService';
import { ShippingBreakdown, ShippingZoneSelect } from '@/components/shipping/ShippingZone';

const normalizeVatRate = (raw) => {
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return 0.18;
  return value > 1 ? value / 100 : value;
};

const roundAmount = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100) / 100;
};

const formatShippingLeadTime = (method) => {
  const unit = `${method?.leadTimeUnit || ""}`.toUpperCase();
  const min = Number(method?.leadTimeMin);
  const max = Number(method?.leadTimeMax);
  if (Number.isFinite(min) && Number.isFinite(max) && max >= min) {
    if (unit === "HOURS") {
      return min === max ? `${min}h` : `${min}-${max}h`;
    }
    return min === max ? `${min} jour${min > 1 ? "s" : ""}` : `${min}-${max} jours ouvrables`;
  }
  return `${method?.description || ""}`.trim();
};

export default function Cart() {
  const { cartItems, addToCart, removeFromCart, updateQuantity, cartTotal, clearCart, isCartHydrating } = useCart();
  const { data: appConfig } = useAppConfig();
  const [promoCode, setPromoCode] = useState("");
  const [appliedPromo, setAppliedPromo] = useState(null);
  const [loyaltyPricing, setLoyaltyPricing] = useState({ applied: false, tier: "", percent: 0, discountAmount: 0, points: 0 });
  const [shippingMethod, setShippingMethod] = useState("STANDARD");
  // Totaux renvoyés par le devis du serveur, par couple (mode de livraison, code promo) : le serveur fait foi.
  const [quotedTotals, setQuotedTotals] = useState({});
  // Devis complet (livraison par colis et par zone) par couple (mode, promo, commune)
  const [quotedShipping, setQuotedShipping] = useState({});
  // Grille par zone : la livraison depend de la commune (meme choix que dans le tunnel de commande)
  const { groups: zoneGroups } = useShippingZones();
  const [shippingZoneCode, setShippingZoneCodeState] = useState(() => readStoredZone());
  const setShippingZoneCode = (code) => {
    setShippingZoneCodeState(code);
    storeZone(code);
  };
  const [showCheckout, setShowCheckout] = useState(false);
  const [recommendations, setRecommendations] = useState([]);
  const [isLoadingRecommendations, setIsLoadingRecommendations] = useState(false);
  const navigate = useNavigate();

  const freeShipping = appConfig?.freeShipping;
  const configuredShippingMethods = useMemo(() => {
    const list = Array.isArray(appConfig?.shippingMethods) ? appConfig.shippingMethods : [];
    return list.filter((m) => m?.code && m?.label);
  }, [appConfig?.shippingMethods]);
  const freeShippingThreshold = useMemo(() => {
    const raw = freeShipping?.thresholdAmount;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [freeShipping?.thresholdAmount]);
  const isFreeShippingEnabled = Boolean(freeShipping?.enabled) && Boolean(freeShippingThreshold);
  const shippingMethods = useMemo(() => {
    // La base est la seule source de vérité : aucune modalité inventée côté front
    return configuredShippingMethods.filter((m) => Boolean(m?.enabled));
  }, [configuredShippingMethods]);
  const defaultShippingCode = useMemo(() => {
    const found = shippingMethods.find((m) => Boolean(m?.isDefault)) || shippingMethods[0];
    return found?.code || "STANDARD";
  }, [shippingMethods]);
  useEffect(() => {
    if (!shippingMethods.some((m) => m?.code === shippingMethod)) {
      setShippingMethod(defaultShippingCode);
    }
  }, [defaultShippingCode, shippingMethod, shippingMethods]);
  const selectedShippingMethod = useMemo(() => {
    return shippingMethods.find((m) => m?.code === shippingMethod) || shippingMethods[0] || null;
  }, [shippingMethod, shippingMethods]);
  const selectedBaseCost = useMemo(() => {
    const n = Number(selectedShippingMethod?.costAmount);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }, [selectedShippingMethod?.costAmount]);
  const isStandardSelected = `${selectedShippingMethod?.code || ""}`.toUpperCase() === "STANDARD";
  const shippingCost =
    isStandardSelected && isFreeShippingEnabled && cartTotal >= freeShippingThreshold
      ? 0
      : selectedBaseCost;
  
  const quoteKey = (method, promo) => `${`${method || ""}`.toUpperCase()}|${`${promo || ""}`.toUpperCase()}|${shippingZoneCode || ""}`;
  const rememberQuotedTotal = (method, promo, total, quote) => {
    const n = Number(total);
    if (total === null || total === undefined || total === "" || !Number.isFinite(n) || n < 0) return;
    setQuotedTotals((prev) => ({ ...prev, [quoteKey(method, promo)]: n }));
    if (quote) setQuotedShipping((prev) => ({ ...prev, [quoteKey(method, promo)]: quote }));
  };

  const handleIncreaseQuantity = (item) => {
    const stock = Number(item?.stock);
    if (Number.isFinite(stock) && stock > 0 && Number(item.quantity) >= stock) {
      toast.error(`Stock limité : seulement ${stock} exemplaire${stock > 1 ? "s" : ""} disponible${stock > 1 ? "s" : ""}.`);
      return;
    }
    updateQuantity(item.id, item.color, item.size, 1);
  };

  const handleCheckout = () => {
    if (!isAuthenticated()) {
      // Le panier est conservé (local) ; retour au panier après connexion.
      toast.info("Connectez-vous pour finaliser votre commande. Votre panier est conservé.");
      navigate('/login', { state: { from: { pathname: '/cart' } } });
      return;
    }
    if (currentQuote?.shippingQuoteRequired) {
      toast.error("Livraison sur devis : contactez-nous pour finaliser cette commande (colis de plus de 10 kg).");
      return;
    }
    setShowCheckout(true);
  };
  
  const handlePaymentSuccess = () => {
    clearCart();
    setShowCheckout(false);
    toast.success("Commande effectuée avec succès !");
    navigate('/profile?tab=orders');
  };
  
  const handleApplyPromo = async () => {
    const code = (promoCode || "").trim().toUpperCase();
    if (!code) {
      setAppliedPromo(null);
      return;
    }
    if (!isAuthenticated()) {
      toast.info("Connectez-vous pour utiliser un code promo. Votre panier est conservé.");
      navigate('/login', { state: { from: { pathname: '/cart' } } });
      return;
    }
    const payload = getCurrentUserPayload();
    if (!payload?.sub) {
      toast.error("Veuillez vous connecter.");
      return;
    }
    try {
      const toArticleId = (value) => {
        const numeric = Number(value);
        if (!Number.isFinite(numeric) || numeric <= 0) return null;
        return Math.trunc(numeric);
      };
      const items = cartItems
        .map((item) => {
          const quantity = Number(item?.quantity) || 0;
          if (quantity <= 0) return null;
          const itemType = "ARTICLE";
          const referenceProduitPartenaire = item?.referenceProduitPartenaire || item?.referencePartenaire || item?.sku;
          const articleId = item?.articleId ?? toArticleId(item?.id);
          if (itemType === "ARTICLE" && !articleId && !referenceProduitPartenaire) return null;
          return {
            itemType,
            articleId: itemType === "ARTICLE" ? articleId ?? undefined : undefined,
            referenceProduitPartenaire: itemType === "ARTICLE" ? referenceProduitPartenaire ?? undefined : undefined,
            quantity
          };
        })
        .filter(Boolean);
      if (items.length === 0) {
        toast.error("Panier invalide.");
        return;
      }
      const res = await quoteCheckout(payload.sub, {
        currency: "XOF",
        email: payload?.email || "",
        phone: "",
        promoCode: code,
        shippingMethodCode: selectedShippingMethod?.code || shippingMethod || "STANDARD",
        shippingMethodLabel: selectedShippingMethod?.label || undefined,
        shippingZoneCode: shippingZoneCode || undefined,
        items
      });
      rememberQuotedTotal(selectedShippingMethod?.code || shippingMethod, res?.promoApplied ? (res?.promoCode || code) : "", res?.total, res);

      if (!res?.promoApplied) {
        setAppliedPromo(null);
        toast.error(res?.promoMessage || "Code promo invalide.");
        return;
      }

      const discount = Number(res?.discountAmount) || 0;
      setAppliedPromo({ code: res?.promoCode || code, discountAmount: discount });
      toast.success(res?.promoMessage || "Code promo appliqué.");
    } catch (err) {
      setAppliedPromo(null);
      console.error(err);
      toast.error(friendlyErrorMessage(err, "Impossible d'appliquer le code promo."));
    }
  };

  const discountAmount = appliedPromo ? (Number(appliedPromo.discountAmount) || 0) : 0;
  const loyaltyDiscountAmount = appliedPromo ? 0 : (Number(loyaltyPricing?.discountAmount) || 0);
  const vatRate = normalizeVatRate(appConfig?.vatPercent);
  const vatPercentLabel = Math.round(vatRate * 100);
  const currentQuote = quotedShipping[quoteKey(selectedShippingMethod?.code || shippingMethod, appliedPromo?.code || "")]
    || quotedShipping[quoteKey(selectedShippingMethod?.code || shippingMethod, "")] || null;
  // Livraison du devis serveur (zone de la commune, un tarif par colis) ; a defaut, tarif de la modalite
  const quotedShippingCost = Number(currentQuote?.shippingCost);
  const effectiveShippingCost = currentQuote && Number.isFinite(quotedShippingCost) ? quotedShippingCost : shippingCost;
  const localTotal = Math.max(0, roundAmount(cartTotal - discountAmount - loyaltyDiscountAmount + effectiveShippingCost));
  const serverTotal = quotedTotals[quoteKey(selectedShippingMethod?.code || shippingMethod, appliedPromo?.code || "")];
  // Le total du devis serveur (livraison comprise) prime sur le calcul local lorsqu'il est disponible.
  const finalTotal = Number.isFinite(serverTotal) ? serverTotal : localTotal;
  const taxAmount = vatRate > 0 ? roundAmount(finalTotal - (finalTotal / (1 + vatRate))) : 0;
  const remainingToFreeShipping = isFreeShippingEnabled ? Math.max(freeShippingThreshold - cartTotal, 0) : 0;
  const progressToFreeShipping = isFreeShippingEnabled ? Math.min((cartTotal / freeShippingThreshold) * 100, 100) : 0;
  const freeShippingMessage = useMemo(() => {
    if (!isFreeShippingEnabled) return "";
    const remaining = remainingToFreeShipping.toLocaleString();
    const threshold = freeShippingThreshold.toLocaleString();
    if (cartTotal >= freeShippingThreshold) {
      return `${freeShipping?.unlockedMessage || "Livraison gratuite débloquée ! 🎉"}`.trim();
    }
    const tpl = `${freeShipping?.progressMessageTemplate || "Plus que {remaining} FCFA pour la livraison gratuite"}`.trim();
    return tpl.replaceAll("{remaining}", remaining).replaceAll("{threshold}", threshold);
  }, [cartTotal, freeShipping?.progressMessageTemplate, freeShipping?.unlockedMessage, freeShippingThreshold, isFreeShippingEnabled, remainingToFreeShipping]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setIsLoadingRecommendations(true);
      try {
        let data = await getFeaturedCatalogProducts(12);
        if (!Array.isArray(data) || data.length === 0) {
          const page = await getCatalogProductsPage(0, 12);
          data = Array.isArray(page?.content) ? page.content : [];
        }

        const normalized = (Array.isArray(data) ? data : [])
          .filter((p) => p?.id)
          .map((p) => ({
            id: p.id,
            name: p.name,
            brand: p.brand,
            price: Number(p.price) || 0,
            imageUrl: p.imageUrl || "",
            referenceProduitPartenaire: p.referenceProduitPartenaire,
          }))
          .filter((p) => p?.id);

        if (!cancelled) setRecommendations(normalized);
      } catch {
        if (!cancelled) setRecommendations([]);
      } finally {
        if (!cancelled) setIsLoadingRecommendations(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!isAuthenticated()) {
          if (!cancelled) setLoyaltyPricing({ applied: false, tier: "", percent: 0, discountAmount: 0, points: 0 });
          return;
        }
        if (appliedPromo) {
          if (!cancelled) setLoyaltyPricing({ applied: false, tier: "", percent: 0, discountAmount: 0, points: 0 });
          return;
        }
        const payload = getCurrentUserPayload();
        if (!payload?.sub) {
          if (!cancelled) setLoyaltyPricing({ applied: false, tier: "", percent: 0, discountAmount: 0, points: 0 });
          return;
        }
        const toArticleId = (value) => {
          const numeric = Number(value);
          if (!Number.isFinite(numeric) || numeric <= 0) return null;
          return Math.trunc(numeric);
        };
        const items = cartItems
          .map((item) => {
            const quantity = Number(item?.quantity) || 0;
            if (quantity <= 0) return null;
            const itemType = "ARTICLE";
            const referenceProduitPartenaire = item?.referenceProduitPartenaire || item?.referencePartenaire || item?.sku;
            const articleId = item?.articleId ?? toArticleId(item?.id);
            if (itemType === "ARTICLE" && !articleId && !referenceProduitPartenaire) return null;
            return {
              itemType,
              articleId: itemType === "ARTICLE" ? articleId ?? undefined : undefined,
              referenceProduitPartenaire: itemType === "ARTICLE" ? referenceProduitPartenaire ?? undefined : undefined,
              quantity
            };
          })
          .filter(Boolean);
        if (items.length === 0) {
          if (!cancelled) setLoyaltyPricing({ applied: false, tier: "", percent: 0, discountAmount: 0, points: 0 });
          return;
        }
        const res = await quoteCheckout(payload.sub, {
          currency: "XOF",
          email: payload?.email || "",
          phone: "",
          promoCode: null,
          shippingMethodCode: selectedShippingMethod?.code || shippingMethod || "STANDARD",
          shippingMethodLabel: selectedShippingMethod?.label || undefined,
          shippingZoneCode: shippingZoneCode || undefined,
          items
        });
        if (cancelled) return;
        rememberQuotedTotal(selectedShippingMethod?.code || shippingMethod, "", res?.total, res);
        setLoyaltyPricing({
          applied: Boolean(res?.loyaltyApplied),
          tier: res?.loyaltyTier || "",
          percent: Number(res?.loyaltyDiscountPercent) || 0,
          discountAmount: Number(res?.loyaltyDiscountAmount) || 0,
          points: Number(res?.loyaltyPoints) || 0
        });
      } catch {
        if (!cancelled) setLoyaltyPricing({ applied: false, tier: "", percent: 0, discountAmount: 0, points: 0 });
      }
    })();
    return () => {
      cancelled = true;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartItems, appliedPromo, selectedShippingMethod?.code, shippingZoneCode]);

  const recommendedProducts = useMemo(() => {
    const cartIdSet = new Set((cartItems || []).map((item) => `${item?.id || ""}`));
    return (recommendations || [])
      .filter((p) => p?.id && !cartIdSet.has(`${p.id}`))
      .slice(0, 3);
  }, [cartItems, recommendations]);

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: { 
      opacity: 1, 
      transition: { staggerChildren: 0.1 } 
    }
  };

  const itemVariants = {
    hidden: { opacity: 0, x: -20 },
    visible: { opacity: 1, x: 0 }
  };

  if (cartItems.length === 0 && isCartHydrating) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center bg-white dark:bg-neutral-950" role="status" aria-live="polite" data-testid="cart-loading">
        <span className="sr-only">Chargement du panier…</span>
        <div className="w-8 h-8 border-2 border-neutral-300 border-t-orange-600 rounded-full animate-spin" />
      </div>
    );
  }

  if (cartItems.length === 0) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center bg-white dark:bg-neutral-950 px-4">
        <motion.div 
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.5 }}
          className="w-24 h-24 bg-neutral-100 dark:bg-neutral-900 rounded-full flex items-center justify-center mb-6 relative"
        >
          <ShoppingBag className="w-10 h-10 text-neutral-400" />
          <motion.div 
            animate={{ scale: [1, 1.2, 1] }}
            transition={{ repeat: Infinity, duration: 2 }}
            className="absolute -top-2 -right-2 w-8 h-8 bg-orange-100 dark:bg-orange-900/30 rounded-full flex items-center justify-center"
          >
            <span className="text-orange-600 font-bold text-lg">0</span>
          </motion.div>
        </motion.div>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-white mb-2">Votre panier est vide</h1>
        <p className="text-neutral-500 dark:text-neutral-400 mb-8 text-center max-w-md">
          Il semblerait que vous n'ayez pas encore ajouté d'articles. Explorez notre catalogue pour trouver votre bonheur.
        </p>
        <Link 
          to="/shop" 
          className="px-8 py-3 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 rounded-full font-medium hover:opacity-90 transition-opacity flex items-center gap-2"
        >
          <ArrowLeft size={18} />
          Retourner à la boutique
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950 py-12">
      <PageSEO title="Panier" description="Votre panier Lid." noindex />
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
        <motion.div 
          initial="hidden"
          animate="visible"
          variants={containerVariants}
          className="grid grid-cols-1 lg:grid-cols-3 lg:grid-rows-[auto_1fr] gap-x-8 gap-y-8 lg:gap-y-6"
        >
          {/* Cart Items Section */}
          <div className="lg:col-span-2 lg:col-start-1 lg:row-start-1 space-y-6">
            <div className="flex items-center justify-between mb-6">
              <h1 className="text-2xl font-bold text-neutral-900 dark:text-white flex items-center gap-3">
                <ShoppingBag className="text-orange-600" />
                Mon Panier <span className="text-neutral-500 text-lg font-normal">({cartItems.length} article{cartItems.length > 1 ? "s" : ""})</span>
              </h1>
              <button 
                onClick={clearCart}
                className="text-sm text-red-500 hover:text-red-600 font-medium underline-offset-4 hover:underline"
              >
                Vider le panier
              </button>
            </div>

            {isFreeShippingEnabled ? (
              <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 shadow-sm border border-neutral-200 dark:border-neutral-800">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm font-medium text-neutral-900 dark:text-white">{freeShippingMessage}</span>
                  <span className="text-xs text-neutral-500">{Math.round(progressToFreeShipping)}%</span>
                </div>
                <div className="w-full h-2 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${progressToFreeShipping}%` }}
                    transition={{ duration: 1, ease: "easeOut" }}
                    className={`h-full rounded-full ${cartTotal >= freeShippingThreshold ? "bg-green-500" : "bg-orange-600"}`}
                  />
                </div>
              </div>
            ) : null}

            {/* Cart List */}
            <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-sm border border-neutral-200 dark:border-neutral-800 overflow-hidden">
              <div className="hidden md:grid grid-cols-12 gap-4 p-4 border-b border-neutral-100 dark:border-neutral-800 text-sm font-medium text-neutral-500">
                <div className="col-span-6">Produit</div>
                <div className="col-span-2 text-center">Prix</div>
                <div className="col-span-2 text-center">Quantité</div>
                <div className="col-span-2 text-right">Total</div>
              </div>

              <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                <AnimatePresence>
                  {cartItems.map((item) => (
                    (() => {
                      const detailId = item?.articleId ?? item?.id;
                      const detailPath = `/product/${detailId}`;
                      const imageSrc = resolveBackendAssetUrl(item?.image || item?.imageUrl) || "/imgs/logo.png";
                      return (
                    <motion.div 
                      key={`${item.itemType || "ARTICLE"}-${item.id}-${item.color}-${item.size}`}
                      variants={itemVariants}
                      layout
                      exit={{ opacity: 0, height: 0 }}
                      className="p-4 md:p-6 grid grid-cols-2 md:grid-cols-12 gap-4 md:gap-6 items-center group"
                    >
                      {/* Product Info */}
                      <div className="col-span-2 md:col-span-6 flex gap-4">
                        <Link
                          to={detailPath}
                          className={`w-20 h-20 md:w-24 md:h-24 rounded-xl overflow-hidden flex-shrink-0 cursor-pointer ${
                            "bg-neutral-100 dark:bg-neutral-800 p-2"
                          }`}
                        >
                          <img 
                            src={imageSrc}
                            alt={item.name} 
                            className={`w-full h-full transition-transform duration-500 group-hover:scale-105 ${
                              "object-contain mix-blend-multiply dark:mix-blend-normal"
                            }`}
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = "/imgs/logo.png";
                            }}
                          />
                        </Link>
                        <div className="flex flex-col justify-between py-1">
                          <div>
                            <h3 className="font-bold text-neutral-900 dark:text-white text-base md:text-lg mb-1 hover:text-orange-600 transition-colors cursor-pointer line-clamp-1 md:line-clamp-none">
                              <Link to={detailPath}>{item.name}</Link>
                            </h3>
                            <p className="text-sm text-neutral-500 dark:text-neutral-400">
                              {item.sellerName && item.sellerName !== "LID" ? `Vendu par ${item.sellerName}` : "Vendu et expédié par LID"}
                              {item.brand ? ` • ${item.brand}` : ""}
                            </p>
                          </div>
                          <div className="flex items-center gap-3 text-sm text-neutral-500">
                            <span className="px-2 py-0.5 bg-neutral-100 dark:bg-neutral-800 rounded text-xs uppercase font-medium">
                              {item.size || "TU"}
                            </span>
                            <span className="flex items-center gap-1.5">
                              <span className="w-3 h-3 rounded-full border border-neutral-200 shadow-sm" style={{ backgroundColor: item.hex || item.color }}></span>
                              <span className="hidden md:inline">{item.color}</span>
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Price */}
                      <div className="col-span-1 md:col-span-2 md:text-center flex flex-col md:block">
                        <span className="md:hidden text-xs text-neutral-500 mb-1">Prix unitaire</span>
                        <span className="font-medium text-neutral-900 dark:text-white">{item.price.toLocaleString()} FCFA <span className="text-[10px] font-normal text-neutral-400">TTC</span></span>
                      </div>

                      {/* Quantity */}
                      <div className="col-span-1 md:col-span-2 flex flex-col md:flex-row items-end md:items-center md:justify-center gap-1 md:gap-3">
                        <span className="md:hidden text-xs text-neutral-500 mb-1">Quantité</span>
                        <div className="flex items-center gap-1 bg-neutral-100 dark:bg-neutral-800 rounded-full px-2 py-1">
                          <button
                            onClick={() => updateQuantity(item.id, item.color, item.size, -1)}
                            className="w-8 h-8 flex items-center justify-center hover:bg-white dark:hover:bg-neutral-700 rounded-full text-neutral-600 dark:text-neutral-300 transition-colors shadow-sm disabled:opacity-50"
                            disabled={item.quantity <= 1}
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-8 text-center font-medium text-neutral-900 dark:text-white">{item.quantity}</span>
                          <button
                            onClick={() => handleIncreaseQuantity(item)}
                            className="w-8 h-8 flex items-center justify-center hover:bg-white dark:hover:bg-neutral-700 rounded-full text-neutral-600 dark:text-neutral-300 transition-colors shadow-sm disabled:opacity-50"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {/* Total & Remove */}
                      <div className="col-span-2 md:col-span-2 flex items-center justify-between md:justify-end gap-4 mt-2 md:mt-0 pt-3 md:pt-0 border-t md:border-t-0 border-neutral-100 dark:border-neutral-800">
                        <span className="md:hidden text-sm font-medium text-neutral-500">Total</span>
                        <div className="flex items-center gap-4">
                          <div className="font-bold text-lg text-neutral-900 dark:text-white">
                            {(item.price * item.quantity).toLocaleString()} FCFA
                          </div>
                          <button
                            onClick={() => removeFromCart(item.id, item.color, item.size)}
                            className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-full transition-colors"
                            title="Retirer du panier"
                          >
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </div>
                      </div>
                    </motion.div>
                      );
                    })()
                  ))}
                </AnimatePresence>
              </div>
            </div>

          </div>

          {/* Order Summary Section : dans le DOM avant les recommandations (mobile), colonne droite sur toute la hauteur (lg) */}
          <div className="lg:col-span-1 lg:col-start-3 lg:row-start-1 lg:row-span-2">
            <motion.div 
              variants={itemVariants}
              className="bg-white dark:bg-neutral-900 rounded-2xl shadow-sm border border-neutral-200 dark:border-neutral-800 p-6 sticky top-24"
            >
              <h2 className="text-xl font-bold text-neutral-900 dark:text-white mb-6">Résumé de la commande</h2>
              
              {/* Promo Code */}
              <div className="mb-6">
                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-2">
                  Code promo
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Tag className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
                    <input 
                      type="text" 
                      value={promoCode}
                      onChange={(e) => setPromoCode(e.target.value)}
                      placeholder="Code de réduction"
                      className="w-full pl-9 pr-4 py-2.5 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all text-sm"
                    />
                  </div>
                  <button 
                    onClick={handleApplyPromo}
                    className="px-4 py-2 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 rounded-lg font-medium text-sm hover:opacity-90 transition-opacity"
                  >
                    Appliquer
                  </button>
                </div>
                {appliedPromo && (
                  <div className="mt-2 text-sm text-green-600 flex items-center gap-1">
                    <CheckCircle2 size={14} />
                    Code "{appliedPromo.code}" appliqué (-{discountAmount.toLocaleString()} FCFA)
                  </div>
                )}
              </div>

              <div className="space-y-4 mb-6">
                <div className="flex justify-between text-neutral-600 dark:text-neutral-400">
                  <span>Sous-total (TTC)</span>
                  <span>{cartTotal.toLocaleString()} FCFA</span>
                </div>
                
                {appliedPromo && (
                  <div className="flex justify-between text-green-600">
                    <span>Réduction</span>
                    <span>-{discountAmount.toLocaleString()} FCFA</span>
                  </div>
                )}

                {!appliedPromo && loyaltyPricing?.applied ? (
                  <div className="flex justify-between text-green-600">
                    <span>{`VIP ${loyaltyPricing.tier || ""} (-${Number(loyaltyPricing.percent || 0).toLocaleString()}%)`}</span>
                    <span>-{loyaltyDiscountAmount.toLocaleString()} FCFA</span>
                  </div>
                ) : null}

                {/* Shipping Selection */}
                <div className="py-4 border-y border-neutral-100 dark:border-neutral-800 space-y-3">
                  <label htmlFor="cart-shipping-zone" className="text-sm font-medium text-neutral-900 dark:text-white block">Commune de livraison</label>
                  <ShippingZoneSelect id="cart-shipping-zone" groups={zoneGroups} value={shippingZoneCode} onChange={setShippingZoneCode}
                    className="w-full rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-3 py-2 text-sm" />
                  {!shippingZoneCode ? (
                    <p className="text-xs text-neutral-500">Choisissez votre commune pour connaître les frais de livraison exacts.</p>
                  ) : null}
                  <span className="text-sm font-medium text-neutral-900 dark:text-white block mb-2">Mode de livraison</span>
                  
                  {shippingMethods.map((m) => {
                    const code = `${m?.code || ""}`.toUpperCase();
                    const checked = code === `${shippingMethod || ""}`.toUpperCase();
                    const baseCost = Number(m?.costAmount);
                    const cost = Number.isFinite(baseCost) && baseCost >= 0 ? baseCost : 0;
                    const isStandard = code === "STANDARD";
                    const zoneCost = checked && currentQuote && Number.isFinite(quotedShippingCost) ? quotedShippingCost : null;
                    const displayCost = checked && currentQuote?.shippingQuoteRequired
                      ? "Sur devis"
                      : zoneCost !== null
                      ? (zoneCost === 0 ? "Gratuit" : `${zoneCost.toLocaleString()} FCFA${currentQuote?.shippingEstimate ? " (estimation)" : ""}`)
                      : shippingZoneCode || !checked
                        ? (isStandard && isFreeShippingEnabled && cartTotal >= freeShippingThreshold ? "Gratuit" : "Selon la zone")
                        : (isStandard && isFreeShippingEnabled && cartTotal >= freeShippingThreshold ? "Gratuit" : `${cost.toLocaleString()} FCFA`);
                    return (
                      <label
                        key={code}
                        className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${checked ? 'border-orange-600 bg-orange-50 dark:bg-orange-900/10' : 'border-neutral-200 dark:border-neutral-800 hover:border-neutral-300'}`}
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="radio"
                            name="shipping"
                            value={code}
                            checked={checked}
                            onChange={(e) => setShippingMethod(e.target.value)}
                            className="text-orange-600 focus:ring-orange-600"
                          />
                          <div className="flex flex-col">
                            <span className="text-sm font-medium text-neutral-900 dark:text-white">{m?.label || code}</span>
                            <span className="text-xs text-neutral-500">{formatShippingLeadTime(m)}</span>
                          </div>
                        </div>
                        <span className="text-sm font-bold text-neutral-900 dark:text-white">{displayCost}</span>
                      </label>
                    );
                  })}
                  <ShippingBreakdown quote={currentQuote} />
                </div>
              </div>

              <div className="flex justify-between items-end mb-8">
                <span className="text-lg font-bold text-neutral-900 dark:text-white">Total</span>
                <div className="text-right">
                  <span className="block text-2xl font-bold text-neutral-900 dark:text-white">{finalTotal.toLocaleString()} FCFA</span>
                  <span className="text-xs text-neutral-500">TTC, dont TVA incluse ({vatPercentLabel}%) : {taxAmount.toLocaleString()} FCFA</span>
                </div>
              </div>

              <button 
                onClick={handleCheckout}
                className="w-full py-4 bg-orange-600 hover:bg-orange-700 text-white rounded-xl font-bold text-lg shadow-lg shadow-orange-600/20 hover:shadow-orange-600/40 transition-all flex items-center justify-center gap-2 transform active:scale-[0.98]"
              >
                Payer maintenant
                <ArrowRight size={20} />
              </button>

              <div className="mt-6 space-y-3">
                <div className="flex items-center justify-center gap-4 opacity-50 grayscale hover:grayscale-0 transition-all duration-300">
                  <CreditCard className="w-8 h-8" />
                  <div className="w-8 h-8 bg-neutral-200 rounded flex items-center justify-center font-bold text-[10px]">VISA</div>
                  <div className="w-8 h-8 bg-neutral-200 rounded flex items-center justify-center font-bold text-[10px]">MC</div>
                </div>
                <div className="flex items-center gap-3 text-sm text-neutral-500 dark:text-neutral-400 pt-4 border-t border-neutral-100 dark:border-neutral-800">
                  <ShieldCheck size={16} className="text-green-600 flex-shrink-0" />
                  <span>Paiement 100% sécurisé et crypté</span>
                </div>
                <div className="flex items-center gap-3 text-sm text-neutral-500 dark:text-neutral-400">
                  <Package size={16} className="text-blue-600 flex-shrink-0" />
                  <span>Retours gratuits sous 30 jours</span>
                </div>
              </div>
            </motion.div>
          </div>

          {/* Recommendations Section */}
          <div className="lg:col-span-2 lg:col-start-1 lg:row-start-2 lg:self-start">
            <div className="lg:pt-8">
              <h3 className="text-xl font-bold text-neutral-900 dark:text-white mb-4">Vous aimerez aussi</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {(isLoadingRecommendations ? [] : recommendedProducts).map(product => (
                  <motion.div 
                    key={product.id}
                    whileHover={{ y: -5 }}
                    className="bg-white dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 flex flex-col gap-3"
                  >
                    <div className="aspect-square bg-neutral-100 dark:bg-neutral-800 rounded-lg overflow-hidden p-4">
                      <img
                        src={resolveBackendAssetUrl(product?.imageUrl) || "/imgs/logo.png"}
                        alt={product?.name || ""}
                        className="w-full h-full object-contain mix-blend-multiply dark:mix-blend-normal"
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = "/imgs/logo.png";
                        }}
                      />
                    </div>
                    <div>
                      <h4 className="font-medium text-neutral-900 dark:text-white line-clamp-1">{product.name}</h4>
                      <p className="text-sm text-neutral-500 dark:text-neutral-400">{product.brand}</p>
                    </div>
                    <div className="flex items-center justify-between mt-auto">
                      <span className="font-bold text-neutral-900 dark:text-white">{product.price.toLocaleString()} FCFA</span>
                      <button 
                        onClick={() =>
                          addToCart({
                            id: product.id,
                            name: product.name,
                            brand: product.brand,
                            price: Number(product.price) || 0,
                            quantity: 1,
                            size: "Unique",
                            color: "Standard",
                            imageUrl: product.imageUrl,
                            referenceProduitPartenaire: product.referenceProduitPartenaire
                          })
                        }
                        className="p-2 bg-orange-100 dark:bg-orange-900/20 text-orange-600 rounded-full hover:bg-orange-600 hover:text-white transition-colors"
                      >
                        <Plus size={16} />
                      </button>
                    </div>
                  </motion.div>
                ))}
              </div>
            </div>

            <div className="flex justify-between items-center mt-6">
              <Link to="/shop" className="flex items-center gap-2 text-neutral-600 hover:text-orange-600 transition-colors font-medium">
                <ArrowLeft size={18} />
                Continuer mes achats
              </Link>
            </div>
          </div>


        </motion.div>
      </div>
      
      <CheckoutFlow 
        isOpen={showCheckout}
        onClose={() => setShowCheckout(false)}
        cartItems={cartItems}
        onSuccess={handlePaymentSuccess}
        shippingCost={effectiveShippingCost}
        shippingMethodCode={selectedShippingMethod?.code || "STANDARD"}
        shippingMethodLabel={selectedShippingMethod?.label || "Standard"}
        discountAmount={discountAmount}
        loyaltyDiscountAmount={loyaltyDiscountAmount}
        quotedTotal={Number.isFinite(serverTotal) ? serverTotal : null}
        promoCode={appliedPromo?.code || ""}
      />
    </div>
  );
}
