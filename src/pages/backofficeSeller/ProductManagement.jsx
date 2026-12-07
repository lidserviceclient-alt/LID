import PageSEO from "@/components/PageSEO";
import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Search, Edit2, Trash2, MoreVertical, Package, Image as ImageIcon, DollarSign, Tag, Archive, Upload } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import Papa from 'papaparse';
import { bulkArchiveMyProducts, createMyProduct, deleteMyProduct, listMyProducts, updateMyProduct } from '@/services/partnerBackofficeProductService';
import { usePartnerBackofficeBootstrap } from '@/features/partnerBackoffice/PartnerBackofficeBootstrapContext';
import { uploadFile } from '@/services/fileStorageService';
import { PartnerLogisticsNotice } from '@/components/partner/PartnerLogistics';
import { WEIGHT_MAX_KG, WEIGHT_QUOTE_THRESHOLD_KG, isQuoteOnRequestWeight, weightEquivalent, weightFieldFromGrams, weightInputError, weightInputToGrams, weightPayload } from '@/utils/productWeight';

const DEFAULT_PRODUCT_IMAGE = "https://images.unsplash.com/photo-1560343090-f0409e92791a?auto=format&fit=crop&w=200&q=80";

const toIntPrice = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.round(n));
};

const formatFcfa = (value) => `${toIntPrice(value).toLocaleString("fr-FR")} FCFA`;

const BULK_ARCHIVE_MAX = 200;

/** Case « tout sélectionner » : état intermédiaire (indeterminate / aria-checked="mixed") si la liste est partiellement cochée. */
function SelectAllCheckbox({ checked, indeterminate, onChange, disabled, label }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = Boolean(indeterminate) && !checked;
  }, [checked, indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      onChange={onChange}
      disabled={disabled}
      aria-label={label}
      aria-checked={indeterminate && !checked ? "mixed" : checked}
      className="h-4 w-4 rounded border-gray-300 accent-black"
    />
  );
}

const normalizeProductRow = (p, categoryById) => ({
  id: p.id,
  sku: p.sku || "",
  name: p.name || "",
  price: toIntPrice(p.price || 0),
  stock: Number(p.stock || 0),
  categoryId: `${p.categoryId || ""}`.trim(),
  categorySlug: `${p.categorySlug || ""}`.trim(),
  category: `${p.category || categoryById.get(`${p.categoryId || ""}`) || ""}`.trim(),
  image: p.mainImageUrl || "",
  weightGrams: Number(p.weightGrams) > 0 ? Number(p.weightGrams) : null
});

export default function ProductManagement() {
  const bootstrap = usePartnerBackofficeBootstrap();
  const [products, setProducts] = useState([]);
  // Vue « active » (gestion) ou « archived » (consultation seule des produits supprimés côté partenaire)
  const [view, setView] = useState('active');
  const viewRef = useRef('active');
  // Compteurs des onglets (totalElements) ; null tant que inconnu
  const [totals, setTotals] = useState({ active: null, archived: null });
  // Numéro de la dernière requête : une réponse plus ancienne est ignorée
  const requestSeqRef = useRef(0);
  const isArchivedView = view === 'archived';
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [currentProduct, setCurrentProduct] = useState(null);
  const [autoSku, setAutoSku] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [importPreview, setImportPreview] = useState(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isImportGuideOpen, setIsImportGuideOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef(null);
  const productImageInputRef = useRef(null);
  const [productImageUrl, setProductImageUrl] = useState("");
  // Poids du produit (saisie libre en kg ou en g, convertie en grammes par le serveur) : frais de livraison par
  // tranche de poids et estimation des frais de ramassage (option B)
  const [weightInput, setWeightInput] = useState("");
  const [weightUnit, setWeightUnit] = useState("KG");
  const resetWeight = (grams) => {
    const field = weightFieldFromGrams(grams);
    setWeightInput(field.value);
    setWeightUnit(field.unit);
  };
  const weightError = weightInputError(weightInput, weightUnit);
  const weightGrams = weightError ? null : weightInputToGrams(weightInput, weightUnit);
  const [uploadingProductImage, setUploadingProductImage] = useState(false);
  const categoryOptions = useMemo(() => {
    const list = Array.isArray(bootstrap?.categoriesCollection?.categories)
      ? bootstrap.categoriesCollection.categories
      : [];
    return list
      .filter((c) => !c?.parentId && !c?.parent_id)
      .map((c) => ({
        id: `${c?.id ?? ''}`.trim(),
        label: `${c?.nom || c?.name || ''}`.trim(),
        slug: `${c?.slug || ''}`.trim(),
      }))
      .filter((c) => c.id && c.label);
  }, [bootstrap?.categoriesCollection?.categories]);
  const selectableCategoryOptions = useMemo(() => {
    if (categoryOptions.length > 0) return categoryOptions;
    const seen = new Set();
    return products
      .map((p) => ({
        id: `${p?.categoryId || ''}`.trim(),
        label: `${p?.category || ''}`.trim(),
      }))
      .filter((c) => c.id && c.label && !seen.has(c.id) && seen.add(c.id));
  }, [categoryOptions, products]);
  const defaultCategoryId = selectableCategoryOptions[0]?.id || '';

  const categoryById = useMemo(() => {
    const map = new Map();
    selectableCategoryOptions.forEach((c) => map.set(`${c.id}`, c.label));
    return map;
  }, [selectableCategoryOptions]);
  const categoryIdByLowerLabel = useMemo(() => {
    const map = new Map();
    selectableCategoryOptions.forEach((c) => map.set(`${c.label || ''}`.trim().toLowerCase(), `${c.id}`));
    return map;
  }, [selectableCategoryOptions]);
  const categoryIdByLowerSlug = useMemo(() => {
    const map = new Map();
    selectableCategoryOptions.forEach((c) => {
      const key = `${c.slug || ''}`.trim().toLowerCase();
      if (key) map.set(key, `${c.id}`);
    });
    return map;
  }, [selectableCategoryOptions]);
  const categorySlugById = useMemo(() => {
    const map = new Map();
    selectableCategoryOptions.forEach((c) => {
      map.set(`${c.id}`, `${c.slug || ''}`.trim());
    });
    return map;
  }, [selectableCategoryOptions]);
  const defaultCategorySlug = useMemo(
    () => `${selectableCategoryOptions.find((c) => `${c.slug || ''}`.trim())?.slug || 'categorie-exemple'}`,
    [selectableCategoryOptions]
  );

  // Charge la vue demandee (page 0, la liste n'est pas paginee cote interface) et le compteur de l'autre vue.
  // Une reponse obsolete (changement d'onglet entre-temps) est ignoree.
  const loadView = async (target) => {
    const seq = ++requestSeqRef.current;
    const other = target === 'archived' ? 'active' : 'archived';
    setLoading(true);
    try {
      const [current, counterpart] = await Promise.all([
        listMyProducts({ page: 0, size: 200, archived: target === 'archived' }),
        listMyProducts({ page: 0, size: 1, archived: other === 'archived' }),
      ]);
      if (seq !== requestSeqRef.current) return;
      const content = Array.isArray(current?.content) ? current.content : [];
      setProducts(content.map((p) => normalizeProductRow(p, categoryById)));
      setTotals((t) => ({
        ...t,
        [target]: current?.totalElements ?? null,
        [other]: counterpart?.totalElements ?? null,
      }));
    } finally {
      if (seq === requestSeqRef.current) setLoading(false);
    }
  };

  const refresh = () => loadView(view);

  const switchView = (next) => {
    if (next === viewRef.current) return;
    viewRef.current = next;
    setView(next);
    setProducts([]);
    loadView(next).catch(() => alert("Impossible de charger les produits. Réessayez."));
  };

  useEffect(() => {
    if (bootstrap?.routeKey !== 'products') {
      return;
    }
    // Le bootstrap ne concerne que la vue active : il ne doit pas écraser la vue « archivés »
    if (viewRef.current !== 'active') {
      return;
    }
    if (!bootstrap?.isResolved) {
      setLoading(true);
      return;
    }
    if (bootstrap?.data) {
      const content = Array.isArray(bootstrap.data?.content) ? bootstrap.data.content : [];
      setProducts(content.map((p) => normalizeProductRow(p, categoryById)));
      setTotals((t) => ({ ...t, active: bootstrap.data?.totalElements ?? null }));
      setLoading(false);
      return;
    }
    setLoading(false);
    setProducts([]);
  }, [bootstrap, categoryById]);

  // Compteur « Archivés » au premier affichage de la page (les produits actifs viennent du bootstrap)
  useEffect(() => {
    if (bootstrap?.routeKey !== 'products' || !bootstrap?.isResolved) {
      return;
    }
    listMyProducts({ page: 0, size: 1, archived: true })
      .then((page) => setTotals((t) => ({ ...t, archived: page?.totalElements ?? null })))
      .catch(() => {});
  }, [bootstrap?.routeKey, bootstrap?.isResolved]);

  const generateAutoSku = () => {
    const ts = Date.now().toString().slice(-8);
    const rnd = Math.floor(Math.random() * 9000 + 1000).toString();
    return `SKU-${ts}-${rnd}`;
  };

  const handleEdit = (product) => {
    setCurrentProduct(product);
    resetWeight(product?.weightGrams);
    setAutoSku(`${product?.sku || ""}`.trim());
    setProductImageUrl(`${product?.image || ""}`.trim());
    setIsModalOpen(true);
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Retirer ce produit de la boutique ? Il ne sera plus visible des clients ; les commandes déjà passées sont conservées.")) {
      return;
    }
    try {
      await deleteMyProduct(id);
    } catch (error) {
      const status = error?.response?.status;
      const reason = status === 404
        ? "Ce produit n'existe plus ou ne vous appartient pas."
        : status === 401 || status === 403
          ? "Votre session a expiré ou vous n'avez pas le droit de retirer ce produit. Reconnectez-vous."
          : error?.response?.data?.message || "Une erreur est survenue.";
      alert(`Impossible de retirer ce produit. ${reason}`);
      return;
    }
    try {
      await refresh();
    } catch (_error) {
      alert("Le produit a été retiré, mais la liste n'a pas pu être actualisée. Rechargez la page.");
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (weightError) return;
    const formData = new FormData(e.target);
    const categoryId = `${formData.get('categoryId') || ""}`.trim();
    const sku = currentProduct?.id ? `${currentProduct?.sku || ""}`.trim() : `${autoSku || generateAutoSku()}`.trim();
    const newProduct = {
      id: currentProduct ? currentProduct.id : Date.now(),
      sku,
      name: formData.get('name'),
      price: toIntPrice(formData.get('price')),
      stock: parseInt(formData.get('stock')),
      categoryId,
      category: categoryById.get(categoryId) || "",
      image: productImageUrl
    };

    const payload = {
      sku: newProduct.sku,
      name: newProduct.name,
      price: toIntPrice(newProduct.price),
      stock: Number.isFinite(newProduct.stock) ? newProduct.stock : 0,
      categoryId: newProduct.categoryId,
      categorySlug: categorySlugById.get(newProduct.categoryId) || null,
      img: productImageUrl || null,
      mainImageUrl: productImageUrl || null,
      // Vide = inchange (poids par defaut de LID pour un produit sans poids)
      ...weightPayload(weightInput, weightUnit),
      status: "ACTIF"
    };

    if (currentProduct?.id) {
      await updateMyProduct(currentProduct.id, payload);
    } else {
      await createMyProduct(payload);
    }
    await refresh();
    setIsModalOpen(false);
    setCurrentProduct(null);
    setAutoSku("");
    setProductImageUrl("");
    resetWeight(null);
  };

  const handleProductImageUpload = async (file) => {
    if (!file || uploadingProductImage) return;
    setUploadingProductImage(true);
    try {
      let res;
      try {
        res = await uploadFile(file, { folder: "partners/products" });
      } catch (error) {
        const message = error?.response?.data?.message || error?.message || "";
        if (!message.toLowerCase().includes("existe déjà") || !window.confirm(`${message}\n\nVoulez-vous écraser cette image ?`)) {
          throw error;
        }
        res = await uploadFile(file, { folder: "partners/products", overwrite: true });
      }
      const url = `${res?.url || ""}`.trim();
      if (!url) throw new Error("Upload terminé, mais URL manquante.");
      setProductImageUrl(url);
    } catch (error) {
      alert(error?.response?.data?.message || error?.message || "Upload de l'image impossible.");
    } finally {
      setUploadingProductImage(false);
    }
  };

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          const newProducts = results.data.map(item => {
            const categorySlug = `${item.categorySlug || item.category_slug || ""}`.trim();
            const categoryLabel = `${item.category || item.categorie || ""}`.trim();
            const categoryId = `${item.categoryId || ""}`.trim()
              || `${categoryIdByLowerSlug.get(categorySlug.toLowerCase()) || ""}`
              || `${categoryIdByLowerLabel.get(categoryLabel.toLowerCase()) || defaultCategoryId}`;
            return {
              categorySlug: categorySlug || categorySlugById.get(categoryId) || defaultCategorySlug,
              categoryId,
              id: Date.now() + Math.random(),
              name: item.name || item.nom,
              price: toIntPrice(item.price || item.prix || 0),
              stock: parseInt(item.stock || 0),
              category: categoryLabel || (categoryById.get(categoryId) || categoryById.get(defaultCategoryId) || 'Uncategorized'),
              image: item.image || item.mainImageUrl || ""
            };
          }).filter(p => p.name); // Filter out empty entries
          
          setImportPreview(newProducts);
          setIsImportModalOpen(true);
        },
        error: (error) => {
          console.error("Erreur d'importation:", error);
          alert("Erreur lors de l'importation du fichier CSV.");
        }
      });
    }
  };

  const downloadImportTemplate = () => {
    const rows = [
      ["name", "price", "stock", "categorySlug", "image"],
      ["Casque Bluetooth", "25000", "15", `${defaultCategorySlug}`, "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=400&q=80"],
      ["Chaussures Running", "32000", "8", `${defaultCategorySlug}`, "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=400&q=80"],
      ["Crème Hydratante", "8500", "30", `${defaultCategorySlug}`, "https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=400&q=80"]
    ];
    const csv = rows.map((r) => r.map((v) => `"${`${v}`.replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "modele-import-produits.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const confirmImport = async () => {
    if (!importPreview || importPreview.length === 0) return;
    setIsImportModalOpen(false);
    for (const p of importPreview) {
      const categoryId = `${p.categoryId || ""}`.trim() || defaultCategoryId;
      const payload = {
        sku: `${p.sku || p.reference || p.id}`.toString().trim(),
        name: `${p.name || ""}`.trim(),
        price: toIntPrice(p.price || 0),
        stock: Number(p.stock || 0),
        categoryId,
        categorySlug: `${p.categorySlug || ""}`.trim() || categorySlugById.get(categoryId) || null,
        img: p.image || null,
        mainImageUrl: p.image || null,
        status: "ACTIF"
      };
      if (!payload.sku || !payload.name) continue;
      await createMyProduct(payload);
    }
    setImportPreview(null);
    await refresh();
    alert(`Produits importés avec succès !`);
  };

  const filteredProducts = products.filter(p => 
    p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.category.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // --- Sélection et archivage en lot (onglet Actifs uniquement) ---
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [isBulkConfirmOpen, setIsBulkConfirmOpen] = useState(false);
  const [bulkArchiving, setBulkArchiving] = useState(false);
  const [bulkError, setBulkError] = useState("");
  const [bulkResult, setBulkResult] = useState(null);
  const visibleIds = filteredProducts.map((p) => p.id);
  const selectedCount = selectedIds.size;
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
  const someVisibleSelected = visibleIds.some((id) => selectedIds.has(id));

  // La sélection ne vaut que pour l'onglet et la recherche courants
  useEffect(() => {
    setSelectedIds(new Set());
  }, [view, searchTerm]);

  const toggleSelectOne = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectedIds(allVisibleSelected ? new Set() : new Set(visibleIds));
  };

  const openBulkConfirm = () => {
    setBulkError("");
    setIsBulkConfirmOpen(true);
  };

  const runBulkArchive = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (ids.length > BULK_ARCHIVE_MAX) {
      setBulkError(`Vous ne pouvez pas archiver plus de ${BULK_ARCHIVE_MAX} produits à la fois.`);
      return;
    }
    setBulkArchiving(true);
    setBulkError("");
    let result;
    try {
      result = await bulkArchiveMyProducts(ids);
    } catch (error) {
      const status = error?.response?.status;
      setBulkError(status === 401 || status === 403
        ? "Votre session a expiré ou vous n'avez pas le droit d'archiver ces produits. Reconnectez-vous."
        : error?.response?.data?.errorMessage || error?.response?.data?.message || "L'archivage a échoué. Réessayez.");
      setBulkArchiving(false);
      return;
    }
    const archived = Array.isArray(result?.archived) ? result.archived.length : 0;
    const skipped = Array.isArray(result?.skipped) ? result.skipped : [];
    setBulkResult({
      summary: `${archived} archivé${archived > 1 ? "s" : ""}, ${skipped.length} ignoré${skipped.length > 1 ? "s" : ""}`,
      skipped: skipped.map((s) => `#${s.id} : ${s.message || "produit introuvable dans votre boutique"}`),
    });
    setSelectedIds(new Set());
    setIsBulkConfirmOpen(false);
    setBulkArchiving(false);
    try {
      await refresh();
    } catch (_error) {
      alert("Les produits ont été archivés, mais la liste n'a pas pu être actualisée. Rechargez la page.");
    }
  };

  const getStockStatus = (stock) => {
    if (stock === 0) return { label: 'Rupture', color: 'bg-red-100 text-red-800', dot: 'bg-red-500' };
    if (stock <= 5) return { label: 'Critique', color: 'bg-orange-100 text-orange-800', dot: 'bg-orange-500' };
    if (stock <= 10) return { label: 'Faible', color: 'bg-yellow-100 text-yellow-800', dot: 'bg-yellow-500' };
    return { label: 'En stock', color: 'bg-green-100 text-green-800', dot: 'bg-green-500' };
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <PageSEO title="Gestion des produits" noindex />
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Produits</h1>
          <p className="text-gray-500 text-sm mt-1">Gérez votre catalogue</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setIsImportGuideOpen(true)}
            className="flex items-center gap-2 bg-white text-gray-700 px-4 py-2 rounded-lg border border-gray-200 hover:bg-gray-50 transition-colors shadow-sm"
          >
            <Archive size={18} />
            <span className="hidden sm:inline">Exemple Import</span>
          </button>
          {!isArchivedView && (
            <>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-2 bg-white text-gray-700 px-4 py-2 rounded-lg border border-gray-200 hover:bg-gray-50 transition-colors shadow-sm cursor-pointer"
              >
                <Upload size={18} />
                <span className="hidden sm:inline">Import CSV</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                className="hidden"
                onChange={handleFileUpload}
              />
              <button
                onClick={() => {
                  setCurrentProduct(null);
                  setAutoSku(generateAutoSku());
                  setProductImageUrl("");
                  resetWeight(null);
                  setIsModalOpen(true);
                }}
                className="flex items-center gap-2 bg-black text-white px-4 py-2 rounded-lg hover:bg-gray-800 transition-colors shadow-sm"
              >
                <Plus size={18} />
                <span className="hidden sm:inline">Nouveau Produit</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Search & Filters */}
      <div className="mb-6 relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
        <input 
          type="text"
          placeholder="Rechercher un produit..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full pl-10 pr-4 py-3 bg-white border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-black/5 transition-shadow"
        />
      </div>

      {/* Vues : produits actifs (gestion) / archives (consultation seule) */}
      <div role="tablist" aria-label="Statut des produits" className="mb-4 inline-flex rounded-xl border border-gray-200 bg-white p-1 shadow-sm">
        {[
          { key: 'active', label: 'Actifs' },
          { key: 'archived', label: 'Archivés' },
        ].map((tab) => {
          const selected = view === tab.key;
          const count = totals[tab.key];
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => switchView(tab.key)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${selected ? 'bg-black text-white' : 'text-gray-600 hover:bg-gray-50'}`}
            >
              {tab.label}
              {count != null && (
                <span className={`ml-2 text-xs ${selected ? 'text-gray-300' : 'text-gray-400'}`}>{count}</span>
              )}
            </button>
          );
        })}
      </div>
      {isArchivedView && (
        <p className="mb-4 text-sm text-gray-500">
          Produits retirés de la boutique : ils ne sont plus visibles des clients. Consultation uniquement ; les commandes passées sont conservées.
        </p>
      )}

      {bulkResult && (
        <div role="status" className="mb-4 flex items-start justify-between gap-4 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
          <div>
            <p className="font-medium">{bulkResult.summary}</p>
            {bulkResult.skipped.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-xs text-amber-800">
                {bulkResult.skipped.map((line) => <li key={line}>{line}</li>)}
              </ul>
            )}
          </div>
          <button type="button" onClick={() => setBulkResult(null)} className="text-xs text-green-800 hover:underline" aria-label="Fermer le résultat de l'archivage">
            Fermer
          </button>
        </div>
      )}

      {!isArchivedView && selectedCount > 0 && (
        <div role="region" aria-label="Actions sur la sélection" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm">
          <span aria-live="polite" className="font-medium text-gray-900">
            {selectedCount} sélectionné{selectedCount > 1 ? "s" : ""}
          </span>
          <button
            type="button"
            onClick={openBulkConfirm}
            disabled={bulkArchiving}
            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-3 py-1.5 text-white hover:bg-red-700 disabled:opacity-50"
          >
            <Trash2 size={16} />
            Archiver
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            disabled={bulkArchiving}
            className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-gray-700 hover:bg-gray-100 disabled:opacity-50"
          >
            Annuler la sélection
          </button>
        </div>
      )}

      {/* Product List */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {!isArchivedView && visibleIds.length > 0 && (
          <div className="md:hidden flex items-center gap-2 px-4 pt-4 text-sm text-gray-600">
            <SelectAllCheckbox
              checked={allVisibleSelected}
              indeterminate={someVisibleSelected}
              onChange={toggleSelectAllVisible}
              disabled={bulkArchiving}
              label="Sélectionner tous les produits affichés"
            />
            <span>Tout sélectionner</span>
          </div>
        )}
        <div className="hidden md:grid grid-cols-12 gap-4 p-4 border-b border-gray-100 bg-gray-50 text-xs font-semibold text-gray-500 uppercase tracking-wider">
          <div className="col-span-5 flex items-center gap-3">
            {!isArchivedView && (
              <SelectAllCheckbox
                checked={allVisibleSelected}
                indeterminate={someVisibleSelected}
                onChange={toggleSelectAllVisible}
                disabled={bulkArchiving || visibleIds.length === 0}
                label="Sélectionner tous les produits affichés"
              />
            )}
            Produit
          </div>
          <div className="col-span-2">Prix</div>
          <div className="col-span-2">Stock</div>
          <div className="col-span-2">Catégorie</div>
          <div className="col-span-1 text-right">Actions</div>
        </div>

        <div className="divide-y divide-gray-100">
          <AnimatePresence>
            {filteredProducts.map((product) => (
              <motion.div 
                key={product.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0 }}
                className="group flex flex-col md:grid md:grid-cols-12 gap-4 p-4 hover:bg-gray-50 transition-colors items-center"
              >
                {/* Mobile: Header with Image & Name */}
                <div className="col-span-5 flex items-center gap-4 w-full">
                  {!isArchivedView && (
                    <input
                      type="checkbox"
                      checked={selectedIds.has(product.id)}
                      onChange={() => toggleSelectOne(product.id)}
                      disabled={bulkArchiving}
                      aria-label={`Sélectionner le produit ${product.name || product.sku || product.id}`}
                      className="h-4 w-4 shrink-0 rounded border-gray-300 accent-black"
                    />
                  )}
                  <div className="h-12 w-12 rounded-lg bg-gray-100 overflow-hidden shrink-0 border border-gray-200">
                    <img src={product.image || DEFAULT_PRODUCT_IMAGE} alt={product.name} className="h-full w-full object-cover" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-medium text-gray-900 truncate">{product.name}</h3>
                    {isArchivedView && (
                      <span className="mt-1 inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-200 text-gray-700">Archivé</span>
                    )}
                    <p className="text-xs text-gray-500 md:hidden">{product.category} • {product.stock} en stock</p>
                  </div>
                </div>

                {/* Desktop Columns */}
                <div className="col-span-2 hidden md:block text-sm font-medium text-gray-900">
                  {formatFcfa(product.price)}
                </div>
                <div className="col-span-2 hidden md:block">
                  <div className="flex items-center gap-2">
                    <div className={`w-2 h-2 rounded-full ${getStockStatus(product.stock).dot}`} />
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStockStatus(product.stock).color}`}>
                      {product.stock} {getStockStatus(product.stock).label}
                    </span>
                  </div>
                </div>
                <div className="col-span-2 hidden md:block text-sm text-gray-500">
                  {product.category}
                </div>

                {/* Mobile: Footer with Price & Actions */}
                <div className="col-span-1 flex items-center justify-between md:justify-end w-full gap-2">
                  <span className="md:hidden font-medium text-gray-900">{formatFcfa(product.price)}</span>
                  {!isArchivedView && (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleEdit(product)}
                        className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                      >
                        <Edit2 size={16} />
                      </button>
                      <button
                        onClick={() => handleDelete(product.id)}
                        className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
          
          {loading ? (
            <div className="p-12 text-center text-gray-500">
              <Package size={48} className="mx-auto mb-4 text-gray-300" />
              <p>Chargement...</p>
            </div>
          ) : filteredProducts.length === 0 && (
            <div className="p-12 text-center text-gray-500">
              <Package size={48} className="mx-auto mb-4 text-gray-300" />
              <p>{isArchivedView && products.length === 0 ? "Aucun produit archivé" : "Aucun produit trouvé"}</p>
            </div>
          )}
        </div>
      </div>

      {/* Confirmation de l'archivage en lot */}
      {isBulkConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div role="alertdialog" aria-modal="true" aria-labelledby="bulk-archive-title" aria-describedby="bulk-archive-desc" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 id="bulk-archive-title" className="text-lg font-semibold text-gray-900">
              Archiver {selectedCount} produit{selectedCount > 1 ? "s" : ""} ?
            </h2>
            <p id="bulk-archive-desc" className="mt-2 text-sm text-gray-600">
              Ils ne seront plus visibles en boutique ; les commandes existantes sont conservées. Vous les retrouverez dans l'onglet « Archivés ».
            </p>
            {bulkError && (
              <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{bulkError}</p>
            )}
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsBulkConfirmOpen(false)}
                disabled={bulkArchiving}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={runBulkArchive}
                disabled={bulkArchiving}
                aria-busy={bulkArchiving}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {bulkArchiving ? "Archivage..." : `Archiver (${selectedCount})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Modal */}
      <AnimatePresence>
        {isImportGuideOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl shadow-xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50">
                <div>
                  <h2 className="text-lg font-bold text-gray-900">Exemple pour import en masse</h2>
                  <p className="text-sm text-gray-500">Remplissez votre CSV avec ces colonnes obligatoires.</p>
                </div>
                <button onClick={() => setIsImportGuideOpen(false)} className="text-gray-400 hover:text-gray-600 transition-colors">&times;</button>
              </div>
              <div className="p-6 overflow-auto">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
                  <div className="bg-gray-50 rounded-xl p-4 border border-gray-100">
                    <h3 className="font-bold text-gray-900 mb-2">Colonnes attendues</h3>
                    <ul className="text-sm text-gray-600 space-y-1">
                      <li><span className="font-medium">name</span> : nom du produit</li>
                      <li><span className="font-medium">price</span> : prix en FCFA entier</li>
                      <li><span className="font-medium">stock</span> : quantité en stock</li>
                      <li><span className="font-medium">categorySlug</span> : slug unique de la catégorie</li>
                      <li><span className="font-medium">image</span> : URL image (optionnel)</li>
                    </ul>
                  </div>
                  <div className="bg-gray-50 rounded-xl p-4 border border-gray-100">
                    <h3 className="font-bold text-gray-900 mb-2">Référence catégories</h3>
                    <ul className="text-sm text-gray-600 space-y-1">
                      {selectableCategoryOptions.map((c) => (
                        <li key={c.id}>
                          <span className="font-medium">{c.slug || "Slug non exposé"}</span> : {c.label}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <table className="w-full text-left text-sm border border-gray-200 rounded-xl overflow-hidden">
                  <thead className="bg-gray-50 text-gray-500">
                    <tr>
                      <th className="px-3 py-2">name</th>
                      <th className="px-3 py-2">price</th>
                      <th className="px-3 py-2">stock</th>
                      <th className="px-3 py-2">categorySlug</th>
                      <th className="px-3 py-2">image</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    <tr>
                      <td className="px-3 py-2">Casque Bluetooth</td>
                      <td className="px-3 py-2">25000</td>
                      <td className="px-3 py-2">15</td>
                      <td className="px-3 py-2">{defaultCategorySlug}</td>
                      <td className="px-3 py-2 text-xs text-gray-500 truncate">https://images.unsplash.com/...</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2">Chaussures Running</td>
                      <td className="px-3 py-2">32000</td>
                      <td className="px-3 py-2">8</td>
                      <td className="px-3 py-2">{defaultCategorySlug}</td>
                      <td className="px-3 py-2 text-xs text-gray-500 truncate">https://images.unsplash.com/...</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="p-6 border-t border-gray-100 flex justify-end gap-3 bg-gray-50">
                <button onClick={() => setIsImportGuideOpen(false)} className="px-5 py-2 border border-gray-200 text-gray-700 rounded-lg hover:bg-white transition-colors font-medium">Fermer</button>
                <button onClick={downloadImportTemplate} className="px-5 py-2 bg-black text-white rounded-lg hover:bg-gray-800 transition-colors font-medium">Télécharger le modèle CSV</button>
                <button
                  onClick={() => {
                    setIsImportGuideOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="px-5 py-2 bg-[#6aa200] text-white rounded-lg hover:bg-[#5a8b00] transition-colors font-medium"
                >
                  Importer maintenant
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div className="p-6 border-b border-gray-100 flex justify-between items-center shrink-0">
                <h2 className="text-lg font-bold text-gray-900">
                  {currentProduct ? 'Modifier le produit' : 'Nouveau produit'}
                </h2>
                <button 
                  onClick={() => setIsModalOpen(false)}
                  className="text-gray-400 hover:text-gray-600 transition-colors"
                >
                  &times;
                </button>
              </div>
              
              <form onSubmit={handleSave} className="p-6 space-y-4 flex-1 min-h-0 overflow-y-auto">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">SKU</label>
                  <div className="relative">
                    <Tag className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                    <input 
                      value={currentProduct?.id ? `${currentProduct?.sku || ""}` : autoSku}
                      readOnly
                      className="w-full pl-10 pr-4 py-2 border border-gray-200 bg-gray-50 rounded-lg focus:outline-none focus:ring-2 focus:ring-black/5"
                      placeholder="SKU automatique"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Nom du produit</label>
                  <div className="relative">
                    <Tag className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                    <input 
                      name="name" 
                      defaultValue={currentProduct?.name} 
                      required 
                      className="w-full pl-10 pr-4 py-2 border border-gray-200 bg-gray-50 rounded-lg focus:outline-none focus:ring-2 focus:ring-black/5"
                      placeholder="Ex: Nike Air Max"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Prix HT (FCFA)</label>
                    <div className="relative">
                      <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                      <input 
                        name="price" 
                        type="number" 
                        step="1" 
                        min="0"
                        defaultValue={currentProduct?.price} 
                        required 
                        className="w-full bg-gray-50 pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-black/5"
                        placeholder="0.00"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Stock</label>
                    <div className="relative">
                      <Archive className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                      <input 
                        name="stock" 
                        type="number" 
                        defaultValue={currentProduct?.stock} 
                        required 
                        className="bg-gray-50 w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-black/5"
                        placeholder="0"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Catégorie</label>
                  <select 
                    name="categoryId" 
                    defaultValue={currentProduct?.categoryId || defaultCategoryId} 
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-black/5 bg-white"
                  >
                    {selectableCategoryOptions.map((c) => (
                      <option key={c.id} value={c.id}>{c.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Image</label>
                  <button
                    type="button"
                    onClick={() => productImageInputRef.current?.click()}
                    disabled={uploadingProductImage}
                    className="w-full border-2 border-dashed border-gray-200 rounded-lg p-6 text-center hover:bg-gray-50 transition-colors disabled:opacity-60"
                  >
                    {productImageUrl ? (
                      <img src={productImageUrl} alt="" className="mx-auto h-32 w-full max-w-xs rounded-lg object-contain bg-white" />
                    ) : (
                      <>
                        <ImageIcon className="mx-auto text-gray-400 mb-2" size={24} />
                        <p className="text-xs text-gray-500">
                          {uploadingProductImage ? "Upload..." : "Cliquez pour uploader une image"}
                        </p>
                        <p className="mt-1 text-[11px] text-gray-400">Sans image, le catalogue affichera l'image par défaut.</p>
                      </>
                    )}
                  </button>
                  <input
                    ref={productImageInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      handleProductImageUpload(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                  {productImageUrl ? (
                    <div className="mt-2 flex items-center gap-2">
                      <input
                        value={productImageUrl}
                        onChange={(e) => setProductImageUrl(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-200 rounded-lg text-xs"
                      />
                      <button type="button" onClick={() => setProductImageUrl("")} className="px-3 py-2 text-xs border border-gray-200 rounded-lg">
                        Retirer
                      </button>
                    </div>
                  ) : null}
                </div>

                {/* Regle R4 : mode de livraison et frais annonces avant la mise en vente (accuse non bloquant) */}
                <div>
                  <label htmlFor="partner-product-weight" className="block text-sm font-medium text-gray-700 mb-1">Poids du colis</label>
                  <div className="flex gap-2">
                    <input
                      id="partner-product-weight"
                      name="weight"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={weightInput}
                      onChange={(e) => setWeightInput(e.target.value)}
                      aria-invalid={weightError ? "true" : "false"}
                      aria-describedby="partner-product-weight-help"
                      className={`w-full bg-gray-50 px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-black/5 ${weightError ? "border-red-400" : "border-gray-200"}`}
                      placeholder={weightUnit === "G" ? "Ex : 250" : "Ex : 1,5"}
                    />
                    <select
                      id="partner-product-weight-unit"
                      aria-label="Unité du poids"
                      value={weightUnit}
                      onChange={(e) => setWeightUnit(e.target.value)}
                      className="bg-gray-50 px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-black/5"
                    >
                      <option value="KG">kg</option>
                      <option value="G">g</option>
                    </select>
                  </div>
                  <div id="partner-product-weight-help">
                    {weightError ? (
                      <p className="mt-1 text-xs text-red-600" role="alert">{weightError}</p>
                    ) : weightEquivalent(weightInput, weightUnit) ? (
                      <p className="mt-1 text-xs text-gray-600">{weightEquivalent(weightInput, weightUnit)}</p>
                    ) : null}
                    {isQuoteOnRequestWeight(weightInput, weightUnit) ? (
                      <p className="mt-1 text-xs text-amber-700">Au-delà de {WEIGHT_QUOTE_THRESHOLD_KG} kg, la livraison est sur devis.</p>
                    ) : null}
                    <p className="mt-1 text-xs text-gray-500">
                      Emballage compris, en kg ou en g (virgule acceptée, jusqu'à {WEIGHT_MAX_KG} kg). Sert au tarif de livraison par tranche de poids et aux frais de ramassage estimés ci-dessous.
                    </p>
                  </div>
                </div>

                <PartnerLogisticsNotice articleId={currentProduct?.id} weightGrams={weightGrams ?? currentProduct?.weightGrams} />

                <div className="pt-4 flex gap-3">
                  <button 
                    type="button" 
                    onClick={() => setIsModalOpen(false)}
                    className="flex-1 px-4 py-2 border border-gray-200 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors font-medium"
                  >
                    Annuler
                  </button>
                  <button 
                    type="submit" 
                    className="flex-1 px-4 py-2 bg-black text-white rounded-lg hover:bg-gray-800 transition-colors font-medium shadow-lg shadow-black/20"
                  >
                    Enregistrer
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* Import Preview Modal */}
      <AnimatePresence>
        {isImportModalOpen && importPreview && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl shadow-xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50">
                <div>
                  <h2 className="text-lg font-bold text-gray-900">
                    Confirmer l'importation
                  </h2>
                  <p className="text-sm text-gray-500">
                    Veuillez vérifier les {importPreview.length} produits avant de confirmer.
                  </p>
                </div>
                <button 
                  onClick={() => { setIsImportModalOpen(false); setImportPreview(null); }}
                  className="text-gray-400 hover:text-gray-600 transition-colors"
                >
                  &times;
                </button>
              </div>
              
              <div className="flex-1 overflow-auto p-6">
                <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50 text-gray-500 font-medium sticky top-0 z-10">
                    <tr>
                      <th className="px-4 py-3 rounded-tl-lg">Produit</th>
                      <th className="px-4 py-3">Prix</th>
                      <th className="px-4 py-3">Stock</th>
                      <th className="px-4 py-3 rounded-tr-lg">Catégorie</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {importPreview.map((product, index) => (
                      <tr key={index} className="hover:bg-gray-50/50 transition-colors">
                        <td className="px-4 py-3 font-medium text-gray-900">{product.name}</td>
                        <td className="px-4 py-3 text-gray-600">{formatFcfa(product.price)}</td>
                        <td className="px-4 py-3">
                           <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${getStockStatus(product.stock).color}`}>
                             {product.stock}
                           </span>
                        </td>
                        <td className="px-4 py-3 text-gray-500">{product.category}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="p-6 border-t border-gray-100 flex justify-end gap-3 bg-gray-50">
                <button 
                  onClick={() => { setIsImportModalOpen(false); setImportPreview(null); }}
                  className="px-6 py-2 border border-gray-200 text-gray-700 rounded-lg hover:bg-white transition-colors font-medium"
                >
                  Annuler
                </button>
                <button 
                  onClick={confirmImport}
                  className="px-6 py-2 bg-black text-white rounded-lg hover:bg-gray-800 transition-colors font-medium shadow-lg shadow-black/20"
                >
                  Confirmer l'import
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
