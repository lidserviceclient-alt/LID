import { useMemo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useNavCategories } from "@/features/catalog/navCategories";
import { groupCategoriesByUniverse } from "@/features/catalog/categoryGroups";
import { useMenuVariant } from "@/features/catalog/useMenuVariant";
import ListGridDesktop from "./megamenu/desktop/ListGridDesktop";
import ColumnsDesktop from "./megamenu/desktop/ColumnsDesktop";
import TabsDesktop from "./megamenu/desktop/TabsDesktop";
import GroupedDesktop from "./megamenu/desktop/GroupedDesktop";

const VARIANT_COMPONENTS = {
  "list-grid": ListGridDesktop,
  "columns": ColumnsDesktop,
  "tabs": TabsDesktop,
  "grouped": GroupedDesktop,
};

/**
 * variant: "list-grid" (default) | "columns" | "tabs" | "grouped".
 * Falls back to the live-switchable design variant (see MenuVariantSwitcher)
 * when no explicit variant prop is passed.
 */
export default function MegaMenu({ isOpen, onClose, variant }) {
  const liveVariant = useMenuVariant();
  const activeVariant = variant || liveVariant;
  const VariantComponent = VARIANT_COMPONENTS[activeVariant] || ListGridDesktop;
  const containerRef = useRef(null);
  const { pathname } = useLocation();

  const { menuCategories, isLoading: isLoadingCategories, error } = useNavCategories();
  const categoriesError = error?.message || "";

  const isDefaultVariant = VariantComponent === ListGridDesktop;

  // Panneau compact (variante par défaut) : ancré sous le bouton « Nos Catégories ».
  const [anchor, setAnchor] = useState(null);
  useLayoutEffect(() => {
    if (!isOpen || !isDefaultVariant) return undefined;
    const update = () => {
      const trigger = document.querySelector("[data-megamenu-trigger]");
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const maxWidth = Math.min(720, window.innerWidth - 32);
      const left = Math.max(16, Math.min(rect.left, window.innerWidth - maxWidth - 16));
      setAnchor({ top: rect.bottom + 8, left });
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [isOpen, isDefaultVariant]);

  // Variantes de design (DEV) : le menu plein écran verrouille le scroll de la page.
  // La variante par défaut, compacte, ne bloque ni ne masque la page.
  useEffect(() => {
    if (isDefaultVariant) return undefined;
    if (isOpen && typeof document !== 'undefined') {
      document.body.style.overflow = 'hidden';
    } else if (typeof document !== 'undefined') {
      document.body.style.overflow = '';
    }
    return () => {
      if (typeof document !== 'undefined') {
        document.body.style.overflow = '';
      }
    };
  }, [isOpen, isDefaultVariant]);

  // Échap, clic extérieur et changement de route ferment le menu (un seul panneau ouvert).
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose({ restoreFocus: true });
    };
    const onPointerDown = (event) => {
      const target = event.target;
      if (containerRef.current?.contains(target)) return;
      if (target?.closest?.("[data-megamenu-trigger]")) return;
      onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [isOpen, onClose]);

  const firstPathRef = useRef(pathname);
  useEffect(() => {
    if (firstPathRef.current === pathname) return;
    firstPathRef.current = pathname;
    if (isOpen) onClose();
  }, [pathname, isOpen, onClose]);

  const groupedMenuCategories = useMemo(
    () => groupCategoriesByUniverse(menuCategories),
    [menuCategories]
  );
  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop (Portaled to document.body) */}
          {!isDefaultVariant && typeof document !== 'undefined' && createPortal(
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
              className="fixed inset-0 bg-neutral-950/60 backdrop-blur-sm z-40"
            />,
            document.body
          )}

          {/* Menu Container */}
          <motion.div
            ref={containerRef}
            id="megamenu-panel"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ type: 'tween', duration: 0.2 }}
            style={isDefaultVariant ? { top: anchor?.top ?? 0, left: anchor?.left ?? 0, maxHeight: `min(70vh, calc(100vh - ${(anchor?.top ?? 0) + 16}px))` } : undefined}
            className={
              isDefaultVariant
                ? "fixed z-50 w-[720px] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl bg-white dark:bg-neutral-900 shadow-xl ring-1 ring-neutral-200 dark:ring-neutral-800"
                : "absolute left-0 top-full w-full bg-white dark:bg-neutral-900 shadow-2xl border-t border-neutral-200 dark:border-neutral-800 max-h-[calc(100vh-60px)] h-[600px]"
            }
          >
            <div className={isDefaultVariant ? "" : "max-w-[1400px] mx-auto h-full"}>
              {isLoadingCategories ? (
                <div className="px-6 py-6 space-y-3" role="status" aria-live="polite">
                  <span className="sr-only">Chargement des catégories…</span>
                  {[0, 1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-8 w-56 rounded-lg bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
                  ))}
                </div>
              ) : categoriesError ? (
                <div className="px-6 py-6 text-sm text-red-600" role="alert">Impossible de charger les catégories. Réessayez dans un instant.</div>
              ) : menuCategories.length === 0 ? (
                <div className="px-6 py-6 text-sm text-neutral-500 dark:text-neutral-400">
                  Aucune catégorie disponible pour le moment.
                </div>
              ) : (
                <VariantComponent
                  menuCategories={menuCategories}
                  groupedMenuCategories={groupedMenuCategories}
                  onClose={onClose}
                />
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
