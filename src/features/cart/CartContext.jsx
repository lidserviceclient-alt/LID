import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getCurrentUserPayload } from "@/services/authService";
import { AUTH_TOKEN_CHANGED_EVENT } from "@/services/auth";
import { clearCustomerCart, getCustomerCart, syncCustomerCart } from "@/services/cartService";
import { CUSTOMER_SESSION_CLEARED_EVENT } from "@/services/sessionCleanup";

const CartContext = createContext({
  cartItems: [],
  addToCart: () => {},
  removeFromCart: () => {},
  updateQuantity: () => {},
  clearCart: () => {},
  consumePurchasedItems: () => {},
  cartTotal: 0,
  cartCount: 0,
  isCartOpen: false,
  setIsCartOpen: () => {},
});

// Contrat de prix : `price` d'une ligne est TOUJOURS TTC (TVA incluse), comme sur la fiche produit et
// dans l'API panier (price/subtotal/totalPrice). Ne jamais y rajouter ni en retirer de TVA ici.
const LOCAL_CART_KEY = "cart";
const ITEM_TYPES = {
  ARTICLE: "ARTICLE",
};

const normalizeVariant = (value) => {
  const normalized = `${value ?? ""}`.trim();
  return normalized || null;
};

const lineKey = (item) => {
  const itemType = ITEM_TYPES.ARTICLE;
  const articleId = Number(item?.articleId ?? item?.id);
  const color = `${normalizeVariant(item?.color) || ""}`.toLowerCase();
  const size = `${normalizeVariant(item?.size) || ""}`.toLowerCase();
  return `${itemType}::${articleId || 0}::${color}::${size}`;
};

const toPositiveInt = (value, fallback = 0) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.trunc(n));
};

const toSignedInt = (value, fallback = 0) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.trunc(n);
};

const normalizeCartItem = (item) => {
  if (!item) return null;
  // La billetterie n'existe plus : une ancienne ligne « ticket » restee dans un panier local est ecartee
  if (item?.ticketEventId || item?.type === "ticket" || `${item?.itemType || ""}`.toUpperCase() === "TICKET") return null;
  const itemType = ITEM_TYPES.ARTICLE;
  const articleId = toPositiveInt(item?.articleId ?? item?.id, 0);
  if (!articleId) return null;
  const quantity = toPositiveInt(item?.quantity, 0);
  if (!quantity) return null;
  const price = Number(item?.price);
  return {
    ...item,
    id: articleId,
    itemType,
    articleId,
    quantity,
    color: normalizeVariant(item?.color),
    size: normalizeVariant(item?.size),
    price: Number.isFinite(price) ? price : 0,
    name: `${item?.name ?? item?.articleName ?? item?.title ?? ""}`.trim(),
    image: `${item?.image ?? item?.articleImage ?? item?.imageUrl ?? ""}`.trim(),
    imageUrl: `${item?.imageUrl ?? item?.articleImage ?? item?.image ?? ""}`.trim(),
    referenceProduitPartenaire: `${item?.referenceProduitPartenaire ?? item?.referencePartenaire ?? item?.sku ?? ""}`.trim(),
  };
};

const localCartSnapshot = () => {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(LOCAL_CART_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return (Array.isArray(parsed) ? parsed : []).map(normalizeCartItem).filter(Boolean);
  } catch {
    return [];
  }
};

const saveLocalCartSnapshot = (items) => {
  if (typeof window === "undefined") return;
  localStorage.setItem(LOCAL_CART_KEY, JSON.stringify(Array.isArray(items) ? items : []));
};

const readCustomerId = () => {
  const payload = getCurrentUserPayload();
  if (!payload?.sub) return null;
  return payload.sub;
};

const mapServerCartToItems = (cart) => {
  const fromItems = Array.isArray(cart?.items) ? cart.items : [];
  if (fromItems.length > 0) {
    return fromItems.map((item) => normalizeCartItem(item)).filter(Boolean);
  }
  const fromArticles = Array.isArray(cart?.articles) ? cart.articles : [];
  return fromArticles
    .map((line) =>
      normalizeCartItem({
        id: line?.article?.id,
        articleId: line?.article?.id,
        itemType: ITEM_TYPES.ARTICLE,
        quantity: line?.quantity,
        color: line?.color,
        size: line?.size,
        name: line?.article?.name,
        price: line?.article?.price,
        image: line?.article?.mainImageUrl,
        imageUrl: line?.article?.mainImageUrl,
        sku: line?.article?.sku,
        stock: line?.article?.stock,
        referenceProduitPartenaire: line?.article?.referenceProduitPartenaire || line?.article?.sku,
      })
    )
    .filter(Boolean);
};

/**
 * Articles retirés par le serveur parce que la boutique de leur vendeur n'est plus ouverte (vendeur bloqué ou non
 * validé) : le client est prévenu une fois (CartDto.unavailableItemsRemoved).
 */
const notifyUnavailableItemsRemoved = (cart) => {
  const names = Array.isArray(cart?.unavailableItemsRemoved) ? cart.unavailableItemsRemoved.filter(Boolean) : [];
  if (names.length === 0) return;
  const list = names.slice(0, 3).join(", ") + (names.length > 3 ? "…" : "");
  toast.warning(
    names.length === 1
      ? `« ${list} » a été retiré de votre panier : la boutique du vendeur n'est plus disponible.`
      : `${names.length} articles ont été retirés de votre panier (${list}) : la boutique de leur vendeur n'est plus disponible.`,
    { duration: 8000 }
  );
};

const toServerPayload = (items) =>
  (Array.isArray(items) ? items : [])
    .map((item) => normalizeCartItem(item))
    .filter(Boolean)
    .map((item) => ({
      itemType: item.itemType || ITEM_TYPES.ARTICLE,
      articleId: item.articleId || undefined,
      quantity: item.quantity,
      color: item.color || null,
      size: item.size || null,
    }));

const mergeItems = (baseItems, incomingItems) => {
  const merged = new Map();
  for (const raw of Array.isArray(baseItems) ? baseItems : []) {
    const item = normalizeCartItem(raw);
    if (!item) continue;
    merged.set(lineKey(item), item);
  }
  for (const raw of Array.isArray(incomingItems) ? incomingItems : []) {
    const item = normalizeCartItem(raw);
    if (!item) continue;
    const key = lineKey(item);
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, item);
    } else {
      merged.set(key, { ...existing, ...item, quantity: Math.max(existing.quantity, item.quantity) });
    }
  }
  return Array.from(merged.values());
};

export function CartProvider({ children }) {
  const [cartItems, setCartItems] = useState(() => localCartSnapshot());
  const [customerId, setCustomerId] = useState(() => readCustomerId());
  const syncTimerRef = useRef(null);
  const pendingSyncRef = useRef(null);
  const hydratingRef = useRef(false);
  // Vrai tant que le panier serveur d'un client connecté n'est pas arrivé : évite d'afficher « panier vide » à tort.
  const [isCartHydrating, setIsCartHydrating] = useState(() => Boolean(readCustomerId()));

  const [isCartOpen, setIsCartOpen] = useState(false);

  const refreshCustomerId = useCallback(() => {
    setCustomerId(readCustomerId());
  }, []);

  const flushSync = useCallback(async () => {
    if (!customerId) return;
    if (!pendingSyncRef.current) return;
    const payload = pendingSyncRef.current;
    pendingSyncRef.current = null;
    try {
      const cart = await syncCustomerCart(customerId, payload);
      setCartItems(mapServerCartToItems(cart));
      notifyUnavailableItemsRemoved(cart);
    } catch {
      // Keep optimistic local state, backend sync will retry on next mutation.
    }
  }, [customerId]);

  const scheduleSync = useCallback(
    (items) => {
      if (!customerId) return;
      pendingSyncRef.current = toServerPayload(items);
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
      syncTimerRef.current = window.setTimeout(() => {
        syncTimerRef.current = null;
        flushSync();
      }, 250);
    },
    [customerId, flushSync]
  );

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const onStorage = (event) => {
      if (event?.key && event.key !== "lid_session") return;
      refreshCustomerId();
    };
    const onFocus = () => refreshCustomerId();
    window.addEventListener(AUTH_TOKEN_CHANGED_EVENT, refreshCustomerId);
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener(AUTH_TOKEN_CHANGED_EVENT, refreshCustomerId);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocus);
    };
  }, [refreshCustomerId]);

  useEffect(() => {
    const clearLocalSessionCart = () => {
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      pendingSyncRef.current = null;
      setCustomerId(null);
      setCartItems([]);
      saveLocalCartSnapshot([]);
    };
    window.addEventListener(CUSTOMER_SESSION_CLEARED_EVENT, clearLocalSessionCart);
    return () => window.removeEventListener(CUSTOMER_SESSION_CLEARED_EVENT, clearLocalSessionCart);
  }, []);

  useEffect(() => {
    if (!customerId) {
      setCartItems(localCartSnapshot());
      setIsCartHydrating(false);
      return;
    }
    if (hydratingRef.current) return;
    setIsCartHydrating(true);
    hydratingRef.current = true;
    (async () => {
      try {
        const dbCart = await getCustomerCart(customerId).catch((err) => (err?.response?.status === 404 ? null : Promise.reject(err)));
        const dbItems = mapServerCartToItems(dbCart);
        const localItems = localCartSnapshot();
        const merged = mergeItems(dbItems, localItems);
        const payloadKey = (items) =>
          JSON.stringify(toServerPayload(items).map((l) => `${l.itemType}|${l.articleId || ""}|${l.color || ""}|${l.size || ""}|${l.quantity}`).sort());
        notifyUnavailableItemsRemoved(dbCart);
        if (payloadKey(merged) === payloadKey(dbItems)) {
          // Panier inchangé : aucune écriture inutile.
          setCartItems(dbItems);
        } else {
          const synced = await syncCustomerCart(customerId, toServerPayload(merged));
          setCartItems(mapServerCartToItems(synced));
          notifyUnavailableItemsRemoved(synced);
        }
        saveLocalCartSnapshot([]);
      } catch {
        // 401/429/réseau : on garde l'état local, la synchro sera retentée à la prochaine mutation.
      } finally {
        hydratingRef.current = false;
        setIsCartHydrating(false);
      }
    })();
  }, [customerId]);

  useEffect(() => {
    if (customerId) return;
    saveLocalCartSnapshot(cartItems);
  }, [cartItems, customerId]);

  const playSuccessSound = () => {
    const audioObj = new Audio('/sound/click.wav'); 
    audioObj.volume = 0.5;
    audioObj.play().catch(() => {});
  };

  const addToCart = (product) => {
    playSuccessSound();
    toast.success("Ajouté au panier !");
    const qtyToAdd = Math.max(1, toPositiveInt(product?.quantity, 1));
    setCartItems((prevItems) => {
      const normalized = normalizeCartItem({ ...product, quantity: qtyToAdd });
      if (!normalized) return prevItems;
      const existingItem = prevItems.find((item) => lineKey(item) === lineKey(normalized));
      if (existingItem) {
        const next = prevItems.map((item) =>
          lineKey(item) === lineKey(normalized)
            ? { ...item, quantity: toPositiveInt(item.quantity, 0) + qtyToAdd }
            : item
        );
        scheduleSync(next);
        return next;
      }
      const next = [...prevItems, normalized];
      scheduleSync(next);
      return next;
    });
  };

  const removeFromCart = (itemId, color, size) => {
    setCartItems((prevItems) => {
      const targetKey = lineKey({ id: itemId, color, size, itemType: prevItems.find((item) => `${item?.id}` === `${itemId}` && `${item?.color || ""}` === `${color || ""}` && `${item?.size || ""}` === `${size || ""}`)?.itemType });
      const next = prevItems.filter((item) => lineKey(item) !== targetKey);
      scheduleSync(next);
      return next;
    });
  };

  const updateQuantity = (itemId, color, size, delta) => {
    setCartItems((prevItems) => {
      const targetKey = lineKey({ id: itemId, color, size, itemType: prevItems.find((item) => `${item?.id}` === `${itemId}` && `${item?.color || ""}` === `${color || ""}` && `${item?.size || ""}` === `${size || ""}`)?.itemType });
      const next = prevItems
        .map((item) => {
          if (lineKey(item) !== targetKey) return item;
          const newQuantity = Math.max(1, toPositiveInt(item.quantity, 1) + toSignedInt(delta, 0));
          return { ...item, quantity: newQuantity };
        })
        .filter(Boolean);
      scheduleSync(next);
      return next;
    });
  };

  const clearCart = () => {
    setCartItems([]);
    saveLocalCartSnapshot([]);
    if (customerId) {
      clearCustomerCart(customerId).catch(() => {});
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      pendingSyncRef.current = null;
      return;
    }
    saveLocalCartSnapshot([]);
  };

  const consumePurchasedItems = (purchasedItems) => {
    const normalized = Array.isArray(purchasedItems) ? purchasedItems : [];
    if (normalized.length === 0) return;

    const toNumberId = (value) => {
      const n = Number(value);
      return Number.isFinite(n) && n > 0 ? Math.trunc(n) : null;
    };
    const normalizeRef = (value) => `${value || ''}`.trim().toLowerCase();

    setCartItems((prevItems) => {
      let nextItems = [...prevItems];

      normalized.forEach((line) => {
        let remaining = Math.max(0, Math.trunc(Number(line?.quantity) || 0));
        if (remaining <= 0) return;

        const lineId = toNumberId(line?.articleId);
        const lineRef = normalizeRef(line?.referenceProduitPartenaire);

        for (let i = 0; i < nextItems.length && remaining > 0; i += 1) {
          const item = nextItems[i];
          const itemId = toNumberId(item?.articleId ?? item?.id);
          const itemRef = normalizeRef(item?.referenceProduitPartenaire || item?.referencePartenaire || item?.sku);
          const idMatch = lineId !== null && itemId !== null && lineId === itemId;
          const refMatch = !!lineRef && !!itemRef && lineRef === itemRef;
          if (!idMatch && !refMatch) continue;

          const itemQty = Math.max(0, Math.trunc(Number(item?.quantity) || 0));
          if (itemQty <= remaining) {
            remaining -= itemQty;
            nextItems[i] = null;
          } else {
            nextItems[i] = { ...item, quantity: itemQty - remaining };
            remaining = 0;
          }
        }
      });

      const next = nextItems.filter(Boolean);
      scheduleSync(next);
      return next;
    });
  };

  /**
   * Recharge le panier depuis le serveur (ex. commande refusée car un vendeur n'est plus disponible) : les articles
   * devenus invisibles sont retirés et le client en est prévenu.
   */
  const refreshCart = useCallback(async () => {
    if (!customerId) return;
    try {
      const cart = await getCustomerCart(customerId);
      setCartItems(mapServerCartToItems(cart));
      notifyUnavailableItemsRemoved(cart);
    } catch {
      // Réseau / session : l'état local est conservé.
    }
  }, [customerId]);

  const cartTotal = cartItems.reduce((total, item) => {
    const price = Number(item?.price);
    const qty = Number(item?.quantity);
    if (!Number.isFinite(price) || !Number.isFinite(qty)) return total;
    return total + price * qty;
  }, 0);
  const cartCount = cartItems.reduce((count, item) => count + (Number(item?.quantity) || 0), 0);

  return (
    <CartContext.Provider
      value={{
        cartItems,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        consumePurchasedItems,
        refreshCart,
        cartTotal,
        cartCount,
        isCartHydrating,
        isCartOpen,
        setIsCartOpen,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export const useCart = () => {
  const context = useContext(CartContext);
  if (context === undefined) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return context;
};
