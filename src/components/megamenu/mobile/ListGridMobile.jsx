import { useState } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { categoryHref, formatProductCount } from "@/features/catalog/navCategories";

/** Accordéon catégorie → sous-catégories, avec « Voir tout » et compteur de produits. */
export default function ListGridMobile({ menuCategories, onClose }) {
  const [expandedCategory, setExpandedCategory] = useState(null);
  const toggle = (id) => setExpandedCategory((cur) => (cur === id ? null : id));

  return (
    <div className="space-y-1">
      {menuCategories.map((cat) => {
        const expanded = expandedCategory === cat.id;
        const count = formatProductCount(cat.productCount);
        const panelId = `mobile-cat-${cat.id}`;
        return (
          <div key={cat.id} className="rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => toggle(cat.id)}
              aria-expanded={expanded}
              aria-controls={panelId}
              className={`w-full flex items-center justify-between px-4 py-3 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#6aa200] ${
                expanded
                  ? "bg-[#6aa200]/10 dark:bg-[#6aa200]/20 text-[#4d7a00] dark:text-[#6aa200]"
                  : "hover:bg-neutral-50 dark:hover:bg-neutral-900 text-neutral-700 dark:text-neutral-300"
              }`}
            >
              <span className="font-medium text-left">{cat.label}</span>
              <ChevronDown size={16} className={`text-neutral-400 transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden="true" />
            </button>

            <AnimatePresence initial={false}>
              {expanded && (
                <motion.div
                  id={panelId}
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="bg-neutral-50 dark:bg-neutral-900/30 overflow-hidden"
                >
                  <ul className="px-4 py-3 space-y-1">
                    <li>
                      <Link
                        to={categoryHref(cat.slug)}
                        onClick={onClose}
                        className="flex items-center justify-between py-2 text-sm font-bold text-[#4d7a00] dark:text-[#6aa200]"
                      >
                        <span>Voir tout</span>
                        {count ? <span className="text-xs font-normal text-neutral-400">{count}</span> : null}
                      </Link>
                    </li>
                    {cat.children.map((child) => (
                      <li key={child.id}>
                        <Link
                          to={categoryHref(child.slug)}
                          onClick={onClose}
                          className="block py-2 text-sm font-semibold text-neutral-800 dark:text-neutral-200"
                        >
                          {child.label}
                        </Link>
                        {child.children.length > 0 ? (
                          <ul className="pl-3 mb-1 border-l border-neutral-200 dark:border-neutral-700">
                            {child.children.map((leaf) => (
                              <li key={leaf.id}>
                                <Link
                                  to={categoryHref(leaf.slug)}
                                  onClick={onClose}
                                  className="block pl-3 py-1.5 text-sm text-neutral-500 dark:text-neutral-400 hover:text-[#6aa200]"
                                >
                                  {leaf.label}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}
