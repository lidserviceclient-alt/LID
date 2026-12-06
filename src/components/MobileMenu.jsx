import { useEffect, useMemo } from "react";
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, User, ShoppingBag, Heart, Zap } from "lucide-react";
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

/**
 * variant: "list-grid" (default) | "columns" | "tabs" | "grouped".
 * Falls back to the live-switchable design variant (see MenuVariantSwitcher)
 * when no explicit variant prop is passed.
 */
export default function MobileMenu({ isOpen, onClose, onOpenOffer, variant }) {
  const liveVariant = useMenuVariant();
  const activeVariant = variant || liveVariant;
  const VariantComponent = VARIANT_COMPONENTS[activeVariant] || ListGridMobile;

  const { menuCategories, isLoading: isLoadingCategories, error } = useNavCategories();
  const categoriesError = error?.message || "";

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const groupedMenuCategories = useMemo(
    () => groupCategoriesByUniverse(menuCategories),
    [menuCategories]
  );

  const sidebarVariants = {
    closed: { x: '-100%', transition: { type: 'spring', stiffness: 300, damping: 30 } },
    open: { x: 0, transition: { type: 'spring', stiffness: 300, damping: 30 } }
  };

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
                onClick={onClose}
                aria-label="Fermer le menu"
                className="p-2 -mr-2 text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
              >
                <X size={24} />
              </button>
            </div>

            {/* Auth Section */}
            <div className="p-6 bg-neutral-50 dark:bg-neutral-900/50 border-b border-neutral-100 dark:border-neutral-800">
              <Link to="/login" onClick={onClose} className="flex items-center gap-4 group">
                <div className="w-12 h-12 rounded-full bg-[#6aa200]/10 dark:bg-[#6aa200]/20 flex items-center justify-center text-[#6aa200] group-hover:bg-[#6aa200] group-hover:text-white transition-all">
                  <User size={24} />
                </div>
                <div>
                  <div className="text-xs text-neutral-500 font-medium">Bienvenue</div>
                  <div className="font-bold text-neutral-900 dark:text-white text-lg leading-tight">Se connecter</div>
                </div>
              </Link>
            </div>

            {/* Special Offer */}
            {onOpenOffer && (
              <div className="p-4 pb-0">
                <button
                  onClick={onOpenOffer}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-gradient-to-r from-[#6aa200] via-[#8bc34a] to-[#6aa200] bg-[length:200%_auto] animate-shine text-white rounded-xl font-bold shadow-[0_4px_15px_rgba(106,162,0,0.3)] hover:shadow-[0_6px_20px_rgba(106,162,0,0.4)] transition-all transform hover:-translate-y-1"
                >
                  <Zap size={20} className="fill-white" />
                  <span>OFFRE SPÉCIALE</span>
                </button>
              </div>
            )}

            {/* Main Links */}
            <nav className="p-4 space-y-1">
              {[
                { label: 'Accueil', path: '/' },
                { label: 'Boutique', path: '/shop' },
                { label: 'Organisateurs', path: '/sellers' },
                { label: 'Blog', path: '/blog' },
                { label: 'Contact', path: '/contact' },
              ].map((link) => (
                <Link
                  key={link.path}
                  to={link.path}
                  onClick={onClose}
                  className="block px-4 py-3 text-lg font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-900 rounded-xl transition-colors"
                >
                  {link.label}
                </Link>
              ))}
            </nav>

            <div className="h-px bg-neutral-100 dark:bg-neutral-800 mx-6 my-2" />

            {/* Categories, rendered by the active menu design variant */}
            <div className="p-4">
              <h3 className="px-4 text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2">Catégories</h3>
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

            {/* Bottom Actions */}
            <div className="p-6 border-t border-neutral-100 dark:border-neutral-800 mt-4 space-y-4 pb-24">
              <Link to="/wishlist" onClick={onClose} className="flex items-center gap-3 text-neutral-600 dark:text-neutral-400 hover:text-[#6aa200]">
                <Heart size={20} />
                <span>Mes souhaits</span>
              </Link>
              <Link to="/orders" onClick={onClose} className="flex items-center gap-3 text-neutral-600 dark:text-neutral-400 hover:text-[#6aa200]">
                <ShoppingBag size={20} />
                <span>Mes commandes</span>
              </Link>
            </div>

          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
