import { useEffect, useMemo, useRef } from "react";
import { Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Zap, Sun, Moon, Globe } from "lucide-react";
import { cn } from "@/utils/cn";
import { useTheme } from "@/features/theme/theme-provider.jsx";
import Avatar from "./Avatar";
import {
  MAIN_NAV, UTILITY_NAV, CONTACT_NAV, CATEGORIES_LABEL, FLASH_SALE_LABEL, LOCALE, NOTIFICATIONS, FAVORITES, CART,
  canOpenShop, getAccountEntry, getAccountMenu, getOrdersEntry, isNavItemActive,
} from "@/config/navigation";
import { useLogout } from "@/features/navigation/useLogout";
import { useNavCategories } from "@/features/catalog/navCategories";
import { groupCategoriesByUniverse } from "@/features/catalog/categoryGroups";
import { useMenuVariant } from "@/features/catalog/useMenuVariant";
import ListGridMobile from "./megamenu/mobile/ListGridMobile";
import ColumnsMobile from "./megamenu/mobile/ColumnsMobile";
import TabsMobile from "./megamenu/mobile/TabsMobile";
import GroupedMobile from "./megamenu/mobile/GroupedMobile";

const VARIANT_COMPONENTS = {
  "list-grid": ListGridMobile,
  "columns": ColumnsMobile,
  "tabs": TabsMobile,
  "grouped": GroupedMobile,
};

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

const ROW_BASE = "flex items-center gap-3 px-4 py-3 rounded-xl text-base font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#6aa200]";
const rowClass = (active, danger) => cn(
  ROW_BASE,
  danger
    ? "w-full text-red-500 hover:bg-red-50 dark:hover:bg-red-900/10"
    : active
      ? "bg-[#6aa200]/10 dark:bg-[#6aa200]/20 text-[#4d7a00] dark:text-[#8bc34a] font-bold"
      : "text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-900"
);

function Badge({ value }) {
  if (!value) return null;
  return (
    <span className="ml-auto min-w-[20px] h-5 px-1.5 rounded-full bg-[#6aa200] text-white text-[11px] font-bold flex items-center justify-center">
      {value}
    </span>
  );
}

/**
 * Tiroir de navigation mobile. Libellés, routes et visibilité viennent de src/config/navigation.js
 * (la même source que le Header desktop). Se ferme au changement de route, sur Échap et au clic sur le fond ;
 * le focus est placé dans le tiroir à l'ouverture et rendu au bouton « Ouvrir le menu » à la fermeture.
 *
 * variant: "list-grid" (default) | "columns" | "tabs" | "grouped".
 * Falls back to the live-switchable design variant (see MenuVariantSwitcher)
 * when no explicit variant prop is passed.
 */
export default function MobileMenu({
  isOpen, onClose, onOpenOffer, variant, returnFocusRef,
  badges = {}, onOpenNotifications, onOpenCart,
  isAuthenticated = false, displayName = "", avatarUrl = "", tokenPayload = null,
}) {
  const liveVariant = useMenuVariant();
  const activeVariant = variant || liveVariant;
  const VariantComponent = VARIANT_COMPONENTS[activeVariant] || ListGridMobile;
  const location = useLocation();
  const { theme, setTheme } = useTheme();
  const handleLogout = useLogout();
  const panelRef = useRef(null);
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const { menuCategories, isLoading: isLoadingCategories, error } = useNavCategories();
  const categoriesError = error?.message || "";

  const accountEntry = getAccountEntry(isAuthenticated);
  const ordersEntry = getOrdersEntry(isAuthenticated);
  const accountMenu = getAccountMenu({ isAuthenticated, shopAccess: canOpenShop(tokenPayload) });
  const accountSecondary = accountMenu.filter((item) => !item.quickAction);

  // Échap + piège de focus (Tab reste dans le tiroir).
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const nodes = [...panelRef.current.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null);
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  // Focus : au bouton de fermeture à l'ouverture, rendu au déclencheur à la fermeture.
  useEffect(() => {
    if (!isOpen) return undefined;
    const trigger = returnFocusRef?.current;
    const frame = requestAnimationFrame(() => closeRef.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      trigger?.focus?.();
    };
  }, [isOpen, returnFocusRef]);

  // Fermeture au changement de route (chemin ou onglet ?tab=).
  const routeKey = `${location.pathname}${location.search}`;
  const previousRouteKey = useRef(routeKey);
  useEffect(() => {
    if (previousRouteKey.current === routeKey) return;
    previousRouteKey.current = routeKey;
    if (isOpen) onCloseRef.current();
  }, [routeKey, isOpen]);

  const groupedMenuCategories = useMemo(
    () => groupCategoriesByUniverse(menuCategories),
    [menuCategories]
  );

  const sidebarVariants = {
    closed: { x: '-100%', transition: { type: 'spring', stiffness: 300, damping: 30 } },
    open: { x: 0, transition: { type: 'spring', stiffness: 300, damping: 30 } }
  };

  const renderLink = (item, { badge, label = item.label } = {}) => {
    const active = isNavItemActive(item, location);
    const Icon = item.icon;
    return (
      <Link
        key={item.id}
        to={item.path}
        onClick={onClose}
        aria-current={active ? "page" : undefined}
        className={rowClass(active)}
      >
        {Icon ? <Icon size={20} className={active ? "text-[#6aa200]" : "text-neutral-400"} /> : null}
        <span>{label}</span>
        <Badge value={badge} />
      </Link>
    );
  };

  const accountActive = isNavItemActive({ path: accountEntry.path, activePaths: ["/profile", "/login"] }, location);

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[999]"
          />

          {/* Sidebar */}
          <motion.div
            ref={panelRef}
            id="mobile-menu-panel"
            data-lenis-prevent
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            initial="closed"
            animate="open"
            exit="closed"
            variants={sidebarVariants}
            className="fixed top-0 left-0 w-[85%] max-w-[320px] h-full bg-white dark:bg-neutral-950 z-[1000] overflow-y-auto shadow-2xl border-r border-neutral-200 dark:border-neutral-800"
          >
            {/* Header */}
            <div className="sticky top-0 z-10 bg-white dark:bg-neutral-950 px-6 py-4 border-b border-neutral-100 dark:border-neutral-800 flex justify-between items-center">
              <h2 className="text-xl font-black tracking-tighter">MENU</h2>
              <button
                ref={closeRef}
                type="button"
                onClick={onClose}
                aria-label="Fermer le menu"
                className="p-2 -mr-2 text-neutral-500 hover:text-neutral-900 dark:hover:text-white outline-none focus-visible:ring-2 focus-visible:ring-[#6aa200] rounded-lg"
              >
                <X size={24} />
              </button>
            </div>

            {/* Compte (même libellés que le Header desktop) */}
            <div className="p-6 bg-neutral-50 dark:bg-neutral-900/50 border-b border-neutral-100 dark:border-neutral-800">
              <Link
                to={accountEntry.path}
                onClick={onClose}
                aria-current={accountActive ? "page" : undefined}
                className="flex items-center gap-4 group outline-none focus-visible:ring-2 focus-visible:ring-[#6aa200] rounded-xl"
              >
                <div className="w-12 h-12 rounded-full bg-[#6aa200]/10 dark:bg-[#6aa200]/20 flex items-center justify-center text-[#6aa200] group-hover:bg-[#6aa200] group-hover:text-white transition-all overflow-hidden">
                  {isAuthenticated ? (
                    <Avatar src={avatarUrl} name={displayName} className="w-full h-full" textClassName="text-sm" />
                  ) : (
                    <accountEntry.icon size={24} />
                  )}
                </div>
                <div>
                  <div className="text-xs text-neutral-500 font-medium">{accountEntry.hint}</div>
                  <div className="font-bold text-neutral-900 dark:text-white text-lg leading-tight">
                    {isAuthenticated ? displayName : accountEntry.label}
                  </div>
                </div>
              </Link>
            </div>

            {/* Ventes Flash */}
            {onOpenOffer && (
              <div className="p-4 pb-0">
                <button
                  type="button"
                  onClick={onOpenOffer}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-gradient-to-r from-[#6aa200] via-[#8bc34a] to-[#6aa200] bg-[length:200%_auto] animate-shine text-white rounded-xl font-bold shadow-[0_4px_15px_rgba(106,162,0,0.3)] hover:shadow-[0_6px_20px_rgba(106,162,0,0.4)] transition-all transform hover:-translate-y-1 outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#6aa200]"
                >
                  <Zap size={20} className="fill-white" />
                  <span>{FLASH_SALE_LABEL}</span>
                </button>
              </div>
            )}

            {/* Navigation principale (identique à la barre desktop) */}
            <nav aria-label="Navigation principale" className="p-4 space-y-1">
              {MAIN_NAV.map((link) => renderLink(link))}
            </nav>

            <div className="h-px bg-neutral-100 dark:bg-neutral-800 mx-6 my-2" />

            {/* Actions : commandes, favoris, panier, nouveautés (comme les icônes du Header desktop) */}
            <div className="p-4 space-y-1">
              {renderLink(ordersEntry)}
              {renderLink(FAVORITES, { badge: badges.wishlist })}
              <button
                type="button"
                onClick={onOpenCart}
                className={cn(rowClass(false), "w-full text-left")}
              >
                <CART.icon size={20} className="text-neutral-400" />
                <span>{CART.label}</span>
                <Badge value={badges.cart} />
              </button>
              <button
                type="button"
                onClick={onOpenNotifications}
                className={cn(rowClass(false), "w-full text-left")}
              >
                <NOTIFICATIONS.icon size={20} className="text-neutral-400" />
                <span>{NOTIFICATIONS.label}</span>
                <Badge value={badges.notifications} />
              </button>
            </div>

            <div className="h-px bg-neutral-100 dark:bg-neutral-800 mx-6 my-2" />

            {/* Categories, rendered by the active menu design variant */}
            <div className="p-4">
              <h3 className="px-4 text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2">{CATEGORIES_LABEL}</h3>
              {isLoadingCategories ? (
                <div className="px-4 py-2 text-sm text-neutral-500 dark:text-neutral-400" role="status">Chargement…</div>
              ) : categoriesError ? (
                <div className="px-4 py-2 text-sm text-red-600" role="alert">Impossible de charger les catégories.</div>
              ) : menuCategories.length === 0 ? (
                <div className="px-4 py-2 text-sm text-neutral-500 dark:text-neutral-400">Aucune catégorie.</div>
              ) : (
                <VariantComponent
                  menuCategories={menuCategories}
                  groupedMenuCategories={groupedMenuCategories}
                  onClose={onClose}
                />
              )}
            </div>

            {/* Mon compte (client connecté) : mêmes entrées que la barre latérale du profil desktop */}
            {accountSecondary.length > 0 && (
              <nav aria-label="Mon compte" className="p-4 pt-0 space-y-1">
                <h3 className="px-4 text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2">{accountEntry.label}</h3>
                {accountSecondary.map((item) =>
                  item.action === "logout" ? (
                    <button
                      key={item.id}
                      type="button"
                      onClick={async () => {
                        onClose();
                        await handleLogout();
                      }}
                      className={cn(rowClass(false, true), "text-left")}
                    >
                      <item.icon size={20} />
                      <span>{item.label}</span>
                    </button>
                  ) : (
                    renderLink(item)
                  )
                )}
              </nav>
            )}

            {/* Aide (bandeau haut desktop + contact du pied de page) */}
            <nav aria-label="Aide" className="p-4 pt-0 space-y-1">
              <h3 className="px-4 text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2">{UTILITY_NAV.find((i) => i.id === "help").label}</h3>
              {[...UTILITY_NAV, CONTACT_NAV].map((item) => renderLink(item))}
            </nav>

            {/* Langue, devise, thème (comme le bandeau haut desktop) */}
            <div className="p-6 border-t border-neutral-100 dark:border-neutral-800 mt-2 flex items-center justify-between pb-24 text-neutral-600 dark:text-neutral-400">
              <span className="flex items-center gap-2 text-sm font-bold">
                <Globe size={16} />
                {LOCALE.language} · {LOCALE.currency}
              </span>
              <button
                type="button"
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                aria-label={theme === "dark" ? "Passer en thème clair" : "Passer en thème sombre"}
                className="p-2 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-900 hover:text-[#6aa200] outline-none focus-visible:ring-2 focus-visible:ring-[#6aa200]"
              >
                {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
              </button>
            </div>

          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
