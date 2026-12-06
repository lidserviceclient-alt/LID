import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronRight } from "lucide-react";
import { categoryHref, formatProductCount } from "@/features/catalog/navCategories";

const MAX_LEAVES = 6;

/**
 * Variante par défaut du menu « Nos Catégories » : liste des catégories à gauche,
 * aperçu utile à droite (nombre de produits, sous-catégories, « Voir tout »).
 * Clavier : flèches haut/bas dans la liste, flèche droite vers l'aperçu,
 * flèche gauche pour revenir, Début/Fin, Échap (géré par MegaMenu).
 */
export default function ListGridDesktop({ menuCategories, onClose }) {
  const [activeCategoryId, setActiveCategoryId] = useState(null);
  const listRef = useRef(null);
  const panelRef = useRef(null);

  const activeCategory = useMemo(() => {
    if (menuCategories.length === 0) return null;
    return menuCategories.find((c) => c.id === activeCategoryId) || menuCategories[0];
  }, [menuCategories, activeCategoryId]);

  const focusItem = (index) => {
    const items = listRef.current?.querySelectorAll('[role="menuitem"]');
    if (!items || items.length === 0) return;
    items[(index + items.length) % items.length].focus();
  };

  const onListKeyDown = (event) => {
    const items = Array.from(listRef.current?.querySelectorAll('[role="menuitem"]') || []);
    const current = items.indexOf(document.activeElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusItem(current + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusItem(current <= 0 ? items.length - 1 : current - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusItem(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusItem(items.length - 1);
    } else if (event.key === "ArrowRight") {
      const firstLink = panelRef.current?.querySelector("a");
      if (firstLink) {
        event.preventDefault();
        firstLink.focus();
      }
    }
  };

  const onPanelKeyDown = (event) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      const items = listRef.current?.querySelectorAll('[role="menuitem"]');
      const index = menuCategories.findIndex((c) => c.id === activeCategory?.id);
      items?.[Math.max(index, 0)]?.focus();
    }
  };

  const count = formatProductCount(activeCategory?.productCount);
  const children = activeCategory?.children || [];

  return (
    <div className="flex min-h-[320px] max-h-[min(520px,calc(100vh-160px))]">
      <div
        ref={listRef}
        role="menu"
        aria-label="Catégories"
        aria-orientation="vertical"
        onKeyDown={onListKeyDown}
        className="w-[260px] flex-shrink-0 border-r border-neutral-100 dark:border-neutral-800 overflow-y-auto py-3 bg-neutral-50 dark:bg-neutral-900/50"
      >
        {menuCategories.map((category) => {
          const isActive = activeCategory?.id === category.id;
          return (
            <Link
              key={category.id}
              role="menuitem"
              to={categoryHref(category.slug)}
              onClick={() => onClose()}
              onMouseEnter={() => setActiveCategoryId(category.id)}
              onFocus={() => setActiveCategoryId(category.id)}
              aria-current={isActive ? "true" : undefined}
              className={`w-full px-6 py-3 flex items-center justify-between group transition-colors border-l-4 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#6aa200] ${
                isActive
                  ? "bg-white dark:bg-neutral-800 shadow-sm border-[#6aa200] text-neutral-900 dark:text-white"
                  : "border-transparent text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              }`}
            >
              <span className="font-medium truncate">{category.label}</span>
              {isActive ? <ChevronRight size={16} className="text-[#6aa200] flex-shrink-0" aria-hidden="true" /> : null}
            </Link>
          );
        })}
      </div>

      <div
        ref={panelRef}
        onKeyDown={onPanelKeyDown}
        className="flex-1 p-8 overflow-y-auto"
        aria-live="polite"
      >
        {activeCategory ? (
          <>
            <div className="flex items-start justify-between gap-6 mb-6">
              <div className="min-w-0">
                <h2 className="text-2xl font-black text-neutral-900 dark:text-white truncate">{activeCategory.label}</h2>
                {count ? <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">{count}</p> : null}
              </div>
              <Link
                to={categoryHref(activeCategory.slug)}
                onClick={() => onClose()}
                className="flex-shrink-0 inline-flex items-center gap-2 rounded-full bg-[#6aa200] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#587f00] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#6aa200]"
              >
                Voir tout <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>

            {activeCategory.imageUrl ? (
              <img
                src={activeCategory.imageUrl}
                alt=""
                loading="lazy"
                className="w-full h-28 object-cover rounded-2xl mb-6"
              />
            ) : null}

            {children.length > 0 ? (
              <ul className="grid grid-cols-2 xl:grid-cols-3 gap-x-8 gap-y-6">
                {children.map((child) => {
                  const childCount = formatProductCount(child.totalCount);
                  const leaves = child.children.slice(0, MAX_LEAVES);
                  const extra = child.children.length - leaves.length;
                  return (
                    <li key={child.id}>
                      <Link
                        to={categoryHref(child.slug)}
                        onClick={() => onClose()}
                        className="font-bold text-neutral-900 dark:text-white hover:text-[#6aa200] transition-colors outline-none focus-visible:underline focus-visible:text-[#6aa200]"
                      >
                        {child.label}
                      </Link>
                      {childCount ? (
                        <span className="ml-2 text-xs text-neutral-400">{childCount}</span>
                      ) : null}
                      {leaves.length > 0 ? (
                        <ul className="mt-2 space-y-1.5">
                          {leaves.map((leaf) => (
                            <li key={leaf.id}>
                              <Link
                                to={categoryHref(leaf.slug)}
                                onClick={() => onClose()}
                                className="text-sm text-neutral-500 dark:text-neutral-400 hover:text-[#6aa200] transition-colors outline-none focus-visible:underline focus-visible:text-[#6aa200]"
                              >
                                {leaf.label}
                              </Link>
                            </li>
                          ))}
                          {extra > 0 ? (
                            <li>
                              <Link
                                to={categoryHref(child.slug)}
                                onClick={() => onClose()}
                                className="text-xs font-semibold text-[#4d7a00] hover:underline"
                              >
                                +{extra} autre{extra > 1 ? "s" : ""}
                              </Link>
                            </li>
                          ) : null}
                        </ul>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                Découvrez tous les produits de la catégorie {activeCategory.label}.
              </p>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}
