import { useMemo } from "react";
import { buildCategoryTree, resolveBackendAssetUrl } from "@/services/categoryService";
import { useCatalogCategories } from "@/features/catalog/useCatalogCategories";

/**
 * Source unique des catégories de navigation (menu « Nos Catégories », menu mobile,
 * suggestions de la barre de recherche). Un seul arbre, un seul ordre (ordre
 * back-office puis nom), un seul libellé par catégorie.
 */

export function categoryHref(slug) {
  return `/shop?category=${encodeURIComponent(slug)}`;
}

function readCount(raw) {
  const value = raw?.productCount ?? raw?.productsCount ?? raw?.nbProduits;
  const n = Number(value);
  return value !== null && value !== undefined && Number.isFinite(n) && n >= 0 ? n : null;
}

/** Total des produits du sous-arbre, ou null si le backend ne fournit pas de compteur. */
function subtreeCount(node) {
  let total = node.productCount;
  let known = total !== null;
  for (const child of node.children) {
    if (child.totalCount !== null) {
      total = (total || 0) + child.totalCount;
      known = true;
    }
  }
  return known ? total : null;
}

function decorate(node, depth) {
  const slug = `${node.slug || node.id || ""}`.trim();
  const children = (node.children || [])
    .map((child) => decorate(child, depth + 1))
    .filter(Boolean);
  const productCount = readCount(node);
  const out = {
    id: node.id,
    slug,
    label: `${node.nom || ""}`.trim(),
    imageUrl: resolveBackendAssetUrl(node.imageUrl),
    depth,
    productCount,
    children,
    univers: node.univers || node.groupe || node.group,
  };
  out.totalCount = subtreeCount(out);
  // Catégorie inactive, sans libellé/slug, ou connue comme vide : masquée.
  if (node.estActive === false || !out.label || !out.slug) return null;
  if (out.totalCount === 0) return null;
  return out;
}

/** Arbre filtré + liste à plat dans l'ordre d'affichage (parcours en profondeur). */
export function buildNavCategories(rawCategories) {
  const roots = buildCategoryTree(rawCategories)
    .map((root) => decorate(root, 0))
    .filter(Boolean);
  const flat = [];
  const walk = (nodes) => {
    for (const n of nodes) {
      flat.push(n);
      walk(n.children);
    }
  };
  walk(roots);
  return { roots, flat };
}

/**
 * Forme historique consommée par les variantes de menu (columns, tabs, grouped) :
 * { id, slug, label, imageUrl, subcategories: [{ title, items }] }, enrichie de
 * `children` et `productCount` pour la variante par défaut.
 */
export function toMenuCategories(roots) {
  return roots.map((root) => ({
    id: root.id,
    slug: root.slug,
    univers: root.univers,
    label: root.label,
    imageUrl: root.imageUrl,
    productCount: root.totalCount,
    children: root.children,
    subcategories: root.children
      .filter((child) => child.children.length > 0)
      .slice(0, 6)
      .map((child) => ({
        title: child.label,
        items: child.children.map((leaf) => ({ label: leaf.label, slug: leaf.slug })),
      })),
  }));
}

export function useNavCategories() {
  const { data, isLoading, error } = useCatalogCategories();
  const tree = useMemo(() => buildNavCategories(data), [data]);
  const menuCategories = useMemo(() => toMenuCategories(tree.roots), [tree.roots]);
  return { ...tree, menuCategories, isLoading, error };
}

export function formatProductCount(count) {
  if (count === null || count === undefined) return "";
  return `${count.toLocaleString("fr-FR")} produit${count > 1 ? "s" : ""}`;
}
