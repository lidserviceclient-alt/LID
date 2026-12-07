import { useState, useMemo, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Search, Filter, Edit2, Trash2, AlertCircle, Upload, Star, TrendingUp } from "lucide-react";
import Card from "../components/ui/Card.jsx";
import SectionHeader from "../components/ui/SectionHeader.jsx";
import Badge from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import Input from "../components/ui/Input.jsx";
import Select from "../components/ui/Select.jsx";
import Modal from "../components/ui/Modal.jsx";
import Label from "../components/ui/Label.jsx";
import Toggle from "../components/ui/Toggle.jsx";
import { Table, THead, TRow, TCell } from "../components/ui/Table.jsx";
import BulkProductImportModal from "../components/products/BulkProductImportModal.jsx";
import { backofficeApi } from "../services/api.js";
import { LogisticsModeBadge, ProductLogisticsModeSection } from "../components/logistics/LogisticsMode.jsx";
import useDebouncedValue from "../hooks/useDebouncedValue.js";
import { isDuplicateUploadItem, emptyUploadMessage, skippedUploadNotice } from "../utils/uploadResult.js";
import ProductWeightField from "../components/products/ProductWeightField.jsx";
import { weightFieldFromGrams, weightInputError, weightPayload } from "../utils/productWeight.js";

const formatCurrency = (value) => {
  if (value === null || value === undefined) return "-";
  const num = Number(value);
  if (Number.isNaN(num)) return `${value}`;
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(Math.round(num))} FCFA`;
};

const mapStatus = (status) => {
  if (!status) return "Actif";
  switch (status) {
    case "ACTIF":
      return "Actif";
    case "ARCHIVE":
      return "Archivé";
    case "BROUILLON":
      return "Brouillon";
    default:
      return status;
  }
};

const DEFAULT_ADVANCED_FILTERS = {
  priceMin: "",
  priceMax: "",
  stockMin: "",
  stockMax: "",
  featured: "ALL", // ALL | YES | NO
  bestSeller: "ALL", // ALL | YES | NO
  stockState: "ALL", // ALL | IN | OUT | LOW
  lowStockThreshold: "10",
  sort: "DEFAULT" // DEFAULT | NAME_ASC | NAME_DESC | PRICE_ASC | PRICE_DESC | STOCK_ASC | STOCK_DESC
};

const parseSecondaryImageUrls = (raw) =>
  `${raw ?? ""}`
    .split(/[|,;]/)
    .map((value) => value.trim())
    .filter((value) => value.length > 0);

const BULK_ARCHIVE_MAX = 200;

/** Case « tout sélectionner » : état intermédiaire (indeterminate / aria-checked="mixed") si la page est partiellement cochée. */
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
    />
  );
}

/** « N archivés, M ignorés » + raisons, à partir de la réponse de bulk-archive. */
const describeBulkArchiveResult = (result) => {
  const archived = Array.isArray(result?.archived) ? result.archived.length : 0;
  const skipped = Array.isArray(result?.skipped) ? result.skipped : [];
  return {
    summary: `${archived} archivé${archived > 1 ? "s" : ""}, ${skipped.length} ignoré${skipped.length > 1 ? "s" : ""}`,
    skipped: skipped.map((s) => `#${s.id} : ${s.message || (s.reason === "NOT_FOUND" ? "produit introuvable" : s.reason)}`)
  };
};

export default function Products() {
  const navigate = useNavigate();
  // --- State Management ---
  const [products, setProducts] = useState([]);
  const [productsPage, setProductsPage] = useState(null);
  const [page, setPage] = useState(0);
  const pageSize = 20;
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [advancedFilters, setAdvancedFilters] = useState(DEFAULT_ADVANCED_FILTERS);
  
  // Modal States
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [currentProduct, setCurrentProduct] = useState(null); // null = create mode, object = edit mode
  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const [advancedDraft, setAdvancedDraft] = useState(DEFAULT_ADVANCED_FILTERS);
  
  // Form State
  const [formData, setFormData] = useState({
    id: "",
    sku: "",
    ean: "",
    name: "",
    categoryId: "",
    mainImageUrl: "",
    secondaryImageUrls: "",
    price: 0,
    stock: 0,
    weight: "",
    weightUnit: "KG",
    status: "ACTIF",
    isFeatured: false,
    isBestSeller: false
  });

  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkResult, setBulkResult] = useState(null);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkDeleteError, setBulkDeleteError] = useState("");
  const [bulkDeleteSaving, setBulkDeleteSaving] = useState(false);
  const [bulkArchiveResult, setBulkArchiveResult] = useState(null);
  const [flashProductId, setFlashProductId] = useState("");
  const [flashSavingId, setFlashSavingId] = useState("");
  const [flashError, setFlashError] = useState("");
  const mainImageInputRef = useRef(null);
  const secondaryImagesInputRef = useRef(null);
  const [imageUploading, setImageUploading] = useState(false);

  // Recherche nom/SKU côté serveur : debounce 300 ms, retour en page 1 quand elle change, réponses obsolètes ignorées.
  const debouncedSearch = useDebouncedValue(searchQuery.trim(), 300);
  const lastSearchRef = useRef(debouncedSearch);
  const requestSeqRef = useRef(0);
  const abortRef = useRef(null);

  const reload = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError("");
    try {
      const data = await backofficeApi.productCollection(page, pageSize, statusFilter, debouncedSearch, { signal: controller.signal });
      if (seq !== requestSeqRef.current) return;
      setCategories(Array.isArray(data?.categories) ? data.categories : []);
      setProductsPage(data?.productsPage || null);
      setProducts(Array.isArray(data?.productsPage?.content) ? data.productsPage.content : []);
    } catch (e) {
      if (controller.signal.aborted || seq !== requestSeqRef.current) return;
      setError(e?.message || "Impossible de charger les produits.");
    } finally {
      if (seq === requestSeqRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (lastSearchRef.current !== debouncedSearch) {
      lastSearchRef.current = debouncedSearch;
      setSelectedIds(new Set());
      if (page !== 0) {
        setPage(0); // le changement de page relance cet effet : un seul appel, sur la page 1
        return;
      }
    }
    reload();
    return () => abortRef.current?.abort();
  }, [page, statusFilter, debouncedSearch]);

  const hasActiveAdvancedFilters = useMemo(() => {
    const f = advancedFilters || DEFAULT_ADVANCED_FILTERS;
    return Boolean(
      `${f.priceMin || ""}`.trim() ||
      `${f.priceMax || ""}`.trim() ||
      `${f.stockMin || ""}`.trim() ||
      `${f.stockMax || ""}`.trim() ||
      (f.featured && f.featured !== "ALL") ||
      (f.bestSeller && f.bestSeller !== "ALL") ||
      (f.stockState && f.stockState !== "ALL") ||
      (f.sort && f.sort !== "DEFAULT")
    );
  }, [advancedFilters]);

  const openAdvancedFilters = () => {
    setAdvancedDraft(advancedFilters || DEFAULT_ADVANCED_FILTERS);
    setIsAdvancedOpen(true);
  };

  const resetAllFilters = () => {
    setSearchQuery("");
    setCategoryFilter("");
    setStatusFilter("");
    setPage(0);
    setAdvancedFilters(DEFAULT_ADVANCED_FILTERS);
    setSelectedIds(new Set());
  };

  // --- Derived State (Filtering) ---
  const filteredProducts = useMemo(() => {
    const f = advancedFilters || DEFAULT_ADVANCED_FILTERS;

    const parseMaybeNumber = (value) => {
      const raw = `${value ?? ""}`.trim();
      if (!raw) return null;
      const num = Number(raw);
      return Number.isFinite(num) ? num : null;
    };

    const minPrice = parseMaybeNumber(f.priceMin);
    const maxPrice = parseMaybeNumber(f.priceMax);
    const minStock = parseMaybeNumber(f.stockMin);
    const maxStock = parseMaybeNumber(f.stockMax);
    const threshold = parseMaybeNumber(f.lowStockThreshold) ?? 10;

    const result = products.filter((product) => {
      // La recherche nom/SKU est faite par le serveur (paramètre q) : la page reçue est déjà filtrée.
      const matchesCategory = !categoryFilter || product.categoryId === categoryFilter;
      const matchesStatus = !statusFilter || product.status === statusFilter;

      if (!(matchesCategory && matchesStatus)) return false;

      const priceRaw = Number(product?.price);
      const price = Number.isFinite(priceRaw) ? priceRaw : 0;
      const stockRaw = Number(product?.stock);
      const stock = Number.isFinite(stockRaw) ? stockRaw : 0;

      if (minPrice !== null && price < minPrice) return false;
      if (maxPrice !== null && price > maxPrice) return false;
      if (minStock !== null && stock < minStock) return false;
      if (maxStock !== null && stock > maxStock) return false;

      if (f.featured === "YES" && !Boolean(product?.isFeatured)) return false;
      if (f.featured === "NO" && Boolean(product?.isFeatured)) return false;
      if (f.bestSeller === "YES" && !Boolean(product?.isBestSeller)) return false;
      if (f.bestSeller === "NO" && Boolean(product?.isBestSeller)) return false;

      if (f.stockState === "IN" && stock <= 0) return false;
      if (f.stockState === "OUT" && stock > 0) return false;
      if (f.stockState === "LOW" && !(stock > 0 && stock < threshold)) return false;

      return true;
    });

    switch (f.sort) {
      case "NAME_ASC":
        return result.sort((a, b) => `${a?.name || ""}`.localeCompare(`${b?.name || ""}`, "fr"));
      case "NAME_DESC":
        return result.sort((a, b) => `${b?.name || ""}`.localeCompare(`${a?.name || ""}`, "fr"));
      case "PRICE_ASC":
        return result.sort((a, b) => Number(a?.price || 0) - Number(b?.price || 0));
      case "PRICE_DESC":
        return result.sort((a, b) => Number(b?.price || 0) - Number(a?.price || 0));
      case "STOCK_ASC":
        return result.sort((a, b) => Number(a?.stock || 0) - Number(b?.stock || 0));
      case "STOCK_DESC":
        return result.sort((a, b) => Number(b?.stock || 0) - Number(a?.stock || 0));
      default:
        return result;
    }
  }, [products, categoryFilter, statusFilter, advancedFilters]);

  const visibleIds = useMemo(() => filteredProducts.map((p) => p.id), [filteredProducts]);
  const allVisibleSelected = useMemo(() => {
    if (visibleIds.length === 0) return false;
    for (const id of visibleIds) {
      if (!selectedIds.has(id)) return false;
    }
    return true;
  }, [visibleIds, selectedIds]);
  const someVisibleSelected = useMemo(() => visibleIds.some((id) => selectedIds.has(id)), [visibleIds, selectedIds]);

  // La sélection ne vaut que pour la page et les filtres courants : elle est réinitialisée dès qu'ils changent.
  useEffect(() => {
    setSelectedIds(new Set());
  }, [page, statusFilter, categoryFilter, advancedFilters]);

  // --- Handlers ---

  const handleOpenCreate = () => {
    navigate("/products/create");
  };

  const openBulk = () => {
    setBulkResult(null);
    setIsBulkOpen(true);
  };

  const handleOpenEdit = (product) => {
    setCurrentProduct(product);
    setFormData({
      id: product.id,
      sku: product.sku || "",
      ean: product.ean || "",
      name: product.name || "",
      categoryId: product.categoryId || "",
      mainImageUrl: product.mainImageUrl || "",
      secondaryImageUrls: Array.isArray(product.secondaryImageUrls) ? product.secondaryImageUrls.join("|") : "",
      price: product.price ?? 0,
      stock: Number.isFinite(product.stock) ? product.stock : 0,
      // Poids rechargé dans une unité lisible : g sous 1 kg, sinon kg
      weight: weightFieldFromGrams(product.weightGrams).value,
      weightUnit: weightFieldFromGrams(product.weightGrams).unit,
      status: product.status || "ACTIF",
      isFeatured: Boolean(product?.isFeatured),
      isBestSeller: Boolean(product?.isBestSeller)
    });
    setIsFormOpen(true);
  };

  const handleOpenDelete = (product) => {
    setCurrentProduct(product);
    setIsDeleteOpen(true);
  };

  const handleToggleFeatured = async (product) => {
    if (!product?.id) return;
    const next = !Boolean(product?.isFeatured);
    try {
      await backofficeApi.updateProduct(product.id, { isFeatured: next });
      setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, isFeatured: next } : p)));
    } catch (e) {
      setError(e?.message || "Impossible de mettre à jour l’état en phare.");
    }
  };

  const handleToggleBestSeller = async (product) => {
    if (!product?.id) return;
    const next = !Boolean(product?.isBestSeller);
    try {
      await backofficeApi.updateProduct(product.id, { isBestSeller: next });
      setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, isBestSeller: next } : p)));
    } catch (e) {
      setError(e?.message || "Impossible de mettre à jour l’état best seller.");
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!currentProduct) return;

    const weightError = weightInputError(formData.weight, formData.weightUnit);
    if (weightError) {
      setError(`Poids : ${weightError}`);
      return;
    }

    try {
      const payload = {
        name: formData.name,
        status: formData.status,
        price: Number(formData.price),
        stock: Number(formData.stock),
        categoryId: formData.categoryId,
        ean: `${formData.ean || ""}`.trim(),
        mainImageUrl: `${formData.mainImageUrl ?? ""}`,
        secondaryImageUrls: parseSecondaryImageUrls(formData.secondaryImageUrls),
        isFeatured: Boolean(formData.isFeatured),
        isBestSeller: Boolean(formData.isBestSeller),
        // Vide = poids inchangé ; sinon converti en grammes par le serveur
        ...weightPayload(formData.weight, formData.weightUnit)
      };

      await backofficeApi.updateProduct(currentProduct.id, payload);
      await reload();
      setIsFormOpen(false);
    } catch (e2) {
      setError(e2?.message || "Impossible de mettre à jour le produit.");
    }
  };

  const uploadMainImage = async (file) => {
    if (!file || imageUploading) return;
    setImageUploading(true);
    setError("");
    try {
      let res;
      try {
        res = await backofficeApi.uploadMedia(file, "products");
      } catch (err) {
        const message = err?.message || "";
        if (!message.toLowerCase().includes("existe déjà") || !window.confirm(`${message}\n\nVoulez-vous écraser cette image ?`)) {
          throw err;
        }
        res = await backofficeApi.uploadMedia(file, "products", { overwrite: true });
      }
      const url = `${res?.url || ""}`.trim();
      if (!url) throw new Error("Upload terminé, mais URL manquante.");
      setFormData((prev) => ({ ...prev, mainImageUrl: url }));
    } catch (err) {
      setError(err?.message || "Upload de l'image impossible.");
    } finally {
      setImageUploading(false);
    }
  };

  const uploadSecondaryImages = async (files) => {
    const selected = Array.from(files || []).filter(Boolean);
    if (!selected.length || imageUploading) return;
    setImageUploading(true);
    setError("");
    try {
      let res = await backofficeApi.uploadMediaBulk(selected, "products");
      const duplicateCount = (Array.isArray(res?.files) ? res.files : [])
        .filter(isDuplicateUploadItem).length;
      if (duplicateCount > 0 && window.confirm(`${duplicateCount} image(s) portent déjà le même nom. Voulez-vous les écraser ?`)) {
        res = await backofficeApi.uploadMediaBulk(selected, "products", { overwrite: true });
      }
      const urls = (Array.isArray(res?.files) ? res.files : [])
        .filter((item) => item?.success && item?.file?.url)
        .map((item) => item.file.url);
      if (!urls.length) throw new Error(emptyUploadMessage(res));
      const skippedNotice = skippedUploadNotice(res);
      if (skippedNotice) setError(skippedNotice);
      setFormData((prev) => {
        const current = parseSecondaryImageUrls(prev.secondaryImageUrls);
        return { ...prev, secondaryImageUrls: [...current, ...urls].join("|") };
      });
    } catch (err) {
      setError(err?.message || "Upload des images impossible.");
    } finally {
      setImageUploading(false);
    }
  };

  const handleDelete = async () => {
    if (!currentProduct) return;
    try {
      await backofficeApi.deleteProduct(currentProduct.id);
      await reload();
      setIsDeleteOpen(false);
      setCurrentProduct(null);
    } catch (e) {
      setError(e?.message || "Impossible de supprimer le produit.");
    }
  };

  const submitBulk = async (toCreate) => {
    setBulkSaving(true);
    setBulkResult(null);
    try {
      const res = await backofficeApi.bulkCreateProducts(toCreate);
      setBulkResult(res || null);
      await reload();
    } catch (e) {
      setError(e?.message || "Impossible d'ajouter en masse.");
    } finally {
      setBulkSaving(false);
    }
  };

  const toggleSelectOne = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const id of visibleIds) next.delete(id);
      } else {
        for (const id of visibleIds) next.add(id);
      }
      return next;
    });
  };

  const confirmBulkDelete = () => {
    setBulkDeleteError("");
    setIsBulkDeleteOpen(true);
  };

  const clearSelection = () => setSelectedIds(new Set());

  const runBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (ids.length > BULK_ARCHIVE_MAX) {
      setBulkDeleteError(`Vous ne pouvez pas archiver plus de ${BULK_ARCHIVE_MAX} produits à la fois.`);
      return;
    }
    setBulkDeleteSaving(true);
    setBulkDeleteError("");
    try {
      const result = await backofficeApi.bulkArchiveProducts(ids);
      setBulkArchiveResult(describeBulkArchiveResult(result));
      setSelectedIds(new Set());
      setIsBulkDeleteOpen(false);
      await reload();
    } catch (e) {
      setBulkDeleteError(e?.message || "Archivage en lot impossible.");
    } finally {
      setBulkDeleteSaving(false);
    }
  };

  // --- Statistics ---
  const stats = useMemo(() => {
    const base = products;
    const totalSKU = base.length;
    const lowStock = base.filter(p => p?.status !== "ARCHIVE" && Number(p?.stock || 0) < 10).length;
    const activeProducts = base.filter(p => p?.status === "ACTIF").length;
    const stockValue = base.reduce((acc, p) => {
      const price = Number(p?.price || 0);
      const qty = Number(p?.stock || 0);
      if (!Number.isFinite(price) || !Number.isFinite(qty)) return acc;
      return acc + Math.round(price) * qty;
    }, 0);
    return { totalSKU, lowStock, activeProducts, stockValue };
  }, [products]);

  const flashProducts = useMemo(() => {
    return products.filter((p) => p?.status !== "ARCHIVE" && Boolean(p?.isFeatured));
  }, [products]);

  const availableFlashProducts = useMemo(() => {
    return products
      .filter((p) => p?.status !== "ARCHIVE" && !Boolean(p?.isFeatured))
      .map((p) => ({
        value: p.id,
        label: `${p?.name || "Produit"}${p?.sku ? ` · ${p.sku}` : ""}`
      }));
  }, [products]);

  const setFeatured = async (id, value) => {
    if (!id) return;
    if (flashSavingId) return;
    setFlashError("");
    setFlashSavingId(id);
    try {
      await backofficeApi.updateProduct(id, { isFeatured: value });
      await reload();
      setFlashProductId("");
    } catch (e) {
      setFlashError(e?.message || "Impossible de mettre à jour la vente flash.");
    } finally {
      setFlashSavingId("");
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {error && (
        <div className="rounded-lg bg-destructive/10 p-4 text-destructive border border-destructive/20">
          <p className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4" />
            {error}
          </p>
        </div>
      )}
      <SectionHeader
        title="Catalogue produits"
        subtitle="Gérez votre inventaire, vos prix et vos stocks en temps réel."
        rightSlot={
          <div className="flex gap-2">
            <Button variant="outline" onClick={reload} disabled={loading}>
              {loading ? "Chargement..." : "Rafraîchir"}
            </Button>
            <Button variant="outline" onClick={openAdvancedFilters} className="relative">
              <Filter className="mr-2 h-4 w-4" />
              Filtres avancés
              {hasActiveAdvancedFilters ? (
                <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-background" />
              ) : null}
            </Button>
            {(searchQuery || categoryFilter || statusFilter || hasActiveAdvancedFilters) ? (
              <Button variant="outline" onClick={resetAllFilters}>
                Réinitialiser
              </Button>
            ) : null}
            <Button variant="outline" onClick={openBulk} className="gap-2">
              <Upload className="h-4 w-4" />
              Ajout en masse
            </Button>
            <Button onClick={handleOpenCreate}>
              <Plus className="mr-2 h-4 w-4" />
              Ajouter un produit
            </Button>
          </div>
        }
      />

      {/* KPI Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="space-y-2 border-l-4 border-l-primary">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">SKU actifs</p>
          <div className="flex items-baseline gap-2">
            <p className="text-2xl font-bold text-foreground">{stats.activeProducts}</p>
            <span className="text-xs text-muted-foreground">/ {stats.totalSKU} total</span>
          </div>
        </Card>
        <Card className="space-y-2 border-l-4 border-l-amber-500">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">Stock Faible</p>
          <div className="flex items-baseline gap-2">
            <p className="text-2xl font-bold text-foreground">{stats.lowStock}</p>
            <span className="text-xs text-muted-foreground">produits à réapprovisionner</span>
          </div>
        </Card>
        <Card className="space-y-2 border-l-4 border-l-emerald-500">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">Valeur Stock</p>
          <p className="text-2xl font-bold text-foreground">{formatCurrency(stats.stockValue)}</p>
        </Card>
      </div>

      <Card className="space-y-4">
        <SectionHeader title="Ventes flash" subtitle="Produits mis en avant dans le frontend." />
        {flashError ? <div className="text-sm text-red-600">{flashError}</div> : null}

        <div className="grid gap-3 md:grid-cols-[1fr_auto] items-end">
          <Select
            value={flashProductId}
            onChange={(e) => setFlashProductId(e.target.value)}
            options={[
              { value: "", label: "Choisir un produit" },
              ...availableFlashProducts
            ]}
          />
          <Button
            type="button"
            onClick={() => setFeatured(flashProductId, true)}
            disabled={!flashProductId || Boolean(flashSavingId)}
            className="gap-2"
          >
            <Star className="h-4 w-4" />
            Ajouter
          </Button>
        </div>

        <div className="space-y-2 text-sm text-muted-foreground">
          <div className="font-semibold text-foreground">Produits en ventes flash</div>
          {flashProducts.length === 0 ? (
            <div>Aucun produit.</div>
          ) : (
            flashProducts.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-input bg-background/60 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-foreground truncate">{p?.name || "-"}</div>
                  <div className="text-xs text-muted-foreground truncate">{p?.sku || p?.id}</div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="hidden sm:block text-xs text-muted-foreground">{formatCurrency(p?.price)}</div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setFeatured(p.id, false)}
                    disabled={flashSavingId === p.id}
                  >
                    {flashSavingId === p.id ? "Retrait…" : "Retirer"}
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>

      <Card className="p-0 overflow-hidden">
        {/* Toolbar */}
        <div className="p-4 border-b bg-muted/30 flex flex-col md:flex-row gap-4 items-center justify-between">
          <div className="relative w-full md:w-72">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Rechercher par nom ou SKU..."
              className="pl-9 bg-background"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <div className="flex gap-2 w-full md:w-auto">
            <Select 
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="bg-background w-full md:w-40"
              options={[
                { value: "", label: "Toutes catégories" },
                ...categories.map((c) => ({
                  value: c.id,
                  label: c.slug ? `${c.nom} (${c.slug})` : c.nom
                }))
              ]}
            />
            <Select 
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(0); }}
              className="bg-background w-full md:w-40"
              options={[
                { value: "", label: "Tous statuts" },
                { value: "ACTIF", label: "Actif" },
                { value: "BROUILLON", label: "Brouillon" },
                { value: "ARCHIVE", label: "Archivé" }
              ]}
            />
          </div>
        </div>

        {bulkArchiveResult ? (
          <div role="status" className="px-4 py-3 border-b bg-emerald-50/60 text-sm text-emerald-900 flex items-start justify-between gap-4">
            <div>
              <p className="font-medium">{bulkArchiveResult.summary}</p>
              {bulkArchiveResult.skipped.length > 0 ? (
                <ul className="mt-1 list-disc pl-5 text-xs text-amber-800">
                  {bulkArchiveResult.skipped.map((line) => <li key={line}>{line}</li>)}
                </ul>
              ) : null}
            </div>
            <Button variant="ghost" size="sm" onClick={() => setBulkArchiveResult(null)} aria-label="Fermer le résultat de l'archivage">
              Fermer
            </Button>
          </div>
        ) : null}

        {selectedIds.size > 0 ? (
          <div role="region" aria-label="Actions sur la sélection" className="px-4 py-2 border-b bg-primary/5 flex flex-wrap items-center gap-3 text-sm">
            <span aria-live="polite" className="font-medium">
              {selectedIds.size} sélectionné{selectedIds.size > 1 ? "s" : ""}
            </span>
            <Button variant="destructive" size="sm" onClick={confirmBulkDelete} disabled={bulkDeleteSaving} className="gap-2">
              <Trash2 className="h-4 w-4" />
              Archiver
            </Button>
            <Button variant="outline" size="sm" onClick={clearSelection} disabled={bulkDeleteSaving}>
              Annuler la sélection
            </Button>
          </div>
        ) : null}

        {/* Table */}
        <Table>
          <THead>
            <TRow>
              <TCell>
                <SelectAllCheckbox
                  checked={allVisibleSelected}
                  indeterminate={someVisibleSelected}
                  onChange={toggleSelectAllVisible}
                  disabled={visibleIds.length === 0 || bulkDeleteSaving}
                  label="Sélectionner tous les produits de la page"
                />
              </TCell>
              <TCell>SKU</TCell>
              <TCell>EAN</TCell>
              <TCell>Nom</TCell>
              <TCell>Catégorie</TCell>
              <TCell>Prix</TCell>
              <TCell>Stock</TCell>
              <TCell>Phare</TCell>
              <TCell>Best seller</TCell>
              <TCell>Statut</TCell>
              <TCell className="text-right">Actions</TCell>
            </TRow>
          </THead>
          <tbody>
            {filteredProducts.length > 0 ? (
              filteredProducts.map((product) => (
                <TRow key={product.id} className="group hover:bg-muted/50 transition-colors">
                  <TCell>
                    <input
                      type="checkbox"
                      checked={selectedIds.has(product.id)}
                      onChange={() => toggleSelectOne(product.id)}
                      disabled={bulkDeleteSaving}
                      aria-label={`Sélectionner le produit ${product.name || product.sku || product.id}`}
                    />
                  </TCell>
                  <TCell className="font-mono text-xs font-medium text-muted-foreground">{product.sku || product.id}</TCell>
                  <TCell className="font-mono text-xs text-muted-foreground">{product.ean || "-"}</TCell>
                  <TCell className="font-medium text-foreground">{product.name}</TCell>
                  <TCell>{product.category || "-"}</TCell>
                  <TCell>{formatCurrency(product.price)}</TCell>
                  <TCell>
                    <span className={Number(product.stock) < 10 ? "text-red-600 font-bold" : ""}>
                      {Number.isFinite(product.stock) ? product.stock : 0}
                    </span>
                  </TCell>
                  <TCell>
                    <button
                      type="button"
                      onClick={() => handleToggleFeatured(product)}
                      className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors ${
                        product.isFeatured
                          ? "bg-yellow-50 border-yellow-200 text-yellow-600"
                          : "bg-white border-gray-200 text-gray-400 hover:text-gray-600"
                      }`}
                      title={product.isFeatured ? "Retirer des produits en phare" : "Mettre en produit en phare"}
                    >
                      <Star className={product.isFeatured ? "fill-current" : ""} size={16} />
                    </button>
                  </TCell>
                  <TCell>
                    <button
                      type="button"
                      onClick={() => handleToggleBestSeller(product)}
                      className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors ${
                        product.isBestSeller
                          ? "bg-blue-50 border-blue-200 text-blue-600"
                          : "bg-white border-gray-200 text-gray-400 hover:text-gray-600"
                      }`}
                      title={product.isBestSeller ? "Retirer des best sellers" : "Mettre en best seller"}
                    >
                      <TrendingUp className={product.isBestSeller ? "fill-current" : ""} size={16} />
                    </button>
                  </TCell>
                  <TCell>
                    <div className="flex flex-wrap gap-1">
                      <Badge label={mapStatus(product.status)} />
                      <LogisticsModeBadge mode={product.logisticsModeOverride} override />
                    </div>
                  </TCell>
                  <TCell className="text-right">
                    <div className="flex justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button variant="ghost" size="sm" onClick={() => handleOpenEdit(product)}>
                        <Edit2 className="h-4 w-4 text-slate-500 hover:text-primary" />
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => handleOpenDelete(product)}>
                        <Trash2 className="h-4 w-4 text-slate-500 hover:text-destructive" />
                      </Button>
                    </div>
                  </TCell>
                </TRow>
              ))
            ) : (
              <TRow>
                <TCell colSpan={11} className="h-64 text-center">
                  <div className="flex flex-col items-center justify-center text-muted-foreground">
                    <Search className="h-8 w-8 mb-2 opacity-20" />
                    <p>Aucun produit trouvé</p>
                    <Button variant="link" onClick={resetAllFilters}>
                      Réinitialiser les filtres
                    </Button>
                  </div>
                </TCell>
              </TRow>
            )}
          </tbody>
        </Table>
        
        <div className="p-4 border-t bg-muted/30 flex items-center justify-between text-xs text-muted-foreground">
          <p>Affichage de {filteredProducts.length} sur {productsPage?.totalElements ?? products.length} produits</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={loading || page <= 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
              Précédent
            </Button>
            <span className="inline-flex items-center px-2">
              Page {page + 1} / {Math.max(Number(productsPage?.totalPages) || 0, 1)}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={loading || page + 1 >= (Number(productsPage?.totalPages) || 0)}
              onClick={() => setPage((p) => p + 1)}
            >
              Suivant
            </Button>
          </div>
        </div>
      </Card>

      {/* --- Create / Edit Modal --- */}
      <Modal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={currentProduct ? "Modifier le produit" : "Ajouter un produit"}
        footer={
          <>
            <Button variant="outline" onClick={() => setIsFormOpen(false)}>Annuler</Button>
            <Button onClick={handleSubmit}>{currentProduct ? "Enregistrer" : "Créer"}</Button>
          </>
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="id">SKU (ID)</Label>
              <Input 
                id="id" 
                value={formData.sku || formData.id} 
                disabled
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ean">EAN</Label>
              <Input
                id="ean"
                value={formData.ean}
                onChange={(e) => setFormData({ ...formData, ean: e.target.value })}
                placeholder="Auto"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="category">Catégorie</Label>
              <Select 
                id="category"
                value={formData.categoryId}
                onChange={(e) => setFormData({...formData, categoryId: e.target.value})}
                options={categories.map((c) => ({
                  value: c.id,
                  label: c.slug ? `${c.nom} (${c.slug})` : c.nom
                }))}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="name">Nom du produit</Label>
            <Input 
              id="name" 
              value={formData.name} 
              onChange={(e) => setFormData({...formData, name: e.target.value})}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="mainImageUrl">Lien de l'image principale</Label>
            <div className="flex gap-2">
              <Input
                id="mainImageUrl"
                type="url"
                value={formData.mainImageUrl}
                onChange={(e) => setFormData({ ...formData, mainImageUrl: e.target.value })}
                placeholder="https://cdn.exemple.com/image.jpg"
              />
              <Button type="button" variant="outline" onClick={() => mainImageInputRef.current?.click()} disabled={imageUploading}>
                <Upload className="mr-2 h-4 w-4" />
                {imageUploading ? "Upload..." : "Uploader"}
              </Button>
              <input
                ref={mainImageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  uploadMainImage(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
            {formData.mainImageUrl ? (
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <img
                  src={formData.mainImageUrl}
                  alt=""
                  className="h-44 w-full rounded-lg object-contain bg-white"
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.style.display = "none";
                  }}
                />
              </div>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="secondaryImageUrls">Images secondaires</Label>
            <div className="flex gap-2">
              <Input
                id="secondaryImageUrls"
                type="text"
                value={formData.secondaryImageUrls}
                onChange={(e) => setFormData({ ...formData, secondaryImageUrls: e.target.value })}
                placeholder="https://cdn.exemple.com/a.jpg|https://cdn.exemple.com/b.jpg"
              />
              <Button type="button" variant="outline" onClick={() => secondaryImagesInputRef.current?.click()} disabled={imageUploading}>
                <Upload className="mr-2 h-4 w-4" />
                Ajouter
              </Button>
              <input
                ref={secondaryImagesInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  uploadSecondaryImages(e.target.files);
                  e.target.value = "";
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="price">Prix</Label>
              <Input 
                id="price" 
                type="number"
                value={formData.price}
                onChange={(e) => setFormData({...formData, price: e.target.value})}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="stock">Stock</Label>
              <Input 
                id="stock" 
                type="number"
                value={formData.stock} 
                onChange={(e) => setFormData({...formData, stock: parseInt(e.target.value) || 0})}
              />
            </div>
          </div>

          <ProductWeightField
            id="editProductWeight"
            value={formData.weight}
            unit={formData.weightUnit}
            onChange={({ value, unit }) => setFormData((prev) => ({ ...prev, weight: value, weightUnit: unit }))}
          />

          <div className="space-y-2">
            <Label htmlFor="status">Statut</Label>
            <Select 
              id="status"
              value={formData.status}
              onChange={(e) => setFormData({...formData, status: e.target.value})}
              options={[
                { value: "ACTIF", label: "Actif" },
                { value: "BROUILLON", label: "Brouillon" },
                { value: "ARCHIVE", label: "Archivé" }
              ]}
            />
          </div>
          <div className="space-y-4">
            <Toggle
              label="Produit en phare"
              checked={Boolean(formData.isFeatured)}
              onChange={(next) => setFormData((prev) => ({ ...prev, isFeatured: next }))}
            />
            <Toggle
              label="Best seller"
              checked={Boolean(formData.isBestSeller)}
              onChange={(next) => setFormData((prev) => ({ ...prev, isBestSeller: next }))}
            />
          </div>
        </form>
        {currentProduct?.id ? (
          <div className="mt-4">
            <ProductLogisticsModeSection articleId={currentProduct.id} />
          </div>
        ) : null}
      </Modal>

      {/* --- Delete Confirmation Modal --- */}
      <Modal
        isOpen={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        title="Archiver le produit"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setIsDeleteOpen(false)}>Annuler</Button>
            <Button variant="destructive" onClick={handleDelete}>Archiver</Button>
          </>
        }
      >
        <div className="flex flex-col items-center text-center space-y-4 py-4">
          <div className="p-3 rounded-full bg-red-100">
            <AlertCircle className="h-6 w-6 text-red-600" />
          </div>
          <div>
            <p className="font-medium text-foreground">Êtes-vous sûr de vouloir archiver ce produit ?</p>
            <p className="text-sm text-muted-foreground mt-2">
              Le produit <strong>{currentProduct?.name}</strong> sera retiré du catalogue et conservé dans l'historique.
            </p>
          </div>
        </div>
      </Modal>

      <BulkProductImportModal
        isOpen={isBulkOpen}
        onClose={() => setIsBulkOpen(false)}
        categories={categories}
        onSubmit={submitBulk}
        isSubmitting={bulkSaving}
        result={bulkResult}
      />

      <Modal
        isOpen={isBulkDeleteOpen}
        onClose={() => (bulkDeleteSaving ? null : setIsBulkDeleteOpen(false))}
        title={`Archiver ${selectedIds.size} produit${selectedIds.size > 1 ? "s" : ""} ?`}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setIsBulkDeleteOpen(false)} disabled={bulkDeleteSaving}>
              Annuler
            </Button>
            <Button variant="destructive" onClick={runBulkDelete} disabled={bulkDeleteSaving}>
              {bulkDeleteSaving ? "Archivage..." : `Archiver (${selectedIds.size})`}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Archiver {selectedIds.size} produit{selectedIds.size > 1 ? "s" : ""} ? Ils ne seront plus visibles en boutique ;
            les commandes existantes sont conservées.
          </p>
          {bulkDeleteError ? (
            <div className="rounded-lg border border-red-200 bg-red-50/50 px-3 py-2 text-sm text-red-700">
              {bulkDeleteError}
            </div>
          ) : null}
        </div>
      </Modal>

      <Modal
        isOpen={isAdvancedOpen}
        onClose={() => setIsAdvancedOpen(false)}
        title="Filtres avancés"
        size="lg"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setAdvancedDraft(DEFAULT_ADVANCED_FILTERS);
              }}
            >
              Réinitialiser
            </Button>
            <Button variant="outline" onClick={() => setIsAdvancedOpen(false)}>
              Annuler
            </Button>
            <Button
              onClick={() => {
                setAdvancedFilters(advancedDraft || DEFAULT_ADVANCED_FILTERS);
                setIsAdvancedOpen(false);
              }}
            >
              Appliquer
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-2">
            <Label htmlFor="adv_price_min">Prix min (FCFA)</Label>
            <Input
              id="adv_price_min"
              type="number"
              value={advancedDraft.priceMin}
              onChange={(e) => setAdvancedDraft((prev) => ({ ...prev, priceMin: e.target.value }))}
              placeholder="0"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="adv_price_max">Prix max (FCFA)</Label>
            <Input
              id="adv_price_max"
              type="number"
              value={advancedDraft.priceMax}
              onChange={(e) => setAdvancedDraft((prev) => ({ ...prev, priceMax: e.target.value }))}
              placeholder="999999"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="adv_stock_min">Stock min</Label>
            <Input
              id="adv_stock_min"
              type="number"
              value={advancedDraft.stockMin}
              onChange={(e) => setAdvancedDraft((prev) => ({ ...prev, stockMin: e.target.value }))}
              placeholder="0"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="adv_stock_max">Stock max</Label>
            <Input
              id="adv_stock_max"
              type="number"
              value={advancedDraft.stockMax}
              onChange={(e) => setAdvancedDraft((prev) => ({ ...prev, stockMax: e.target.value }))}
              placeholder="999999"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="adv_featured">Produit en phare</Label>
            <Select
              id="adv_featured"
              value={advancedDraft.featured}
              onChange={(e) => setAdvancedDraft((prev) => ({ ...prev, featured: e.target.value }))}
              options={[
                { value: "ALL", label: "Tous" },
                { value: "YES", label: "Oui" },
                { value: "NO", label: "Non" }
              ]}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="adv_bestseller">Best seller</Label>
            <Select
              id="adv_bestseller"
              value={advancedDraft.bestSeller}
              onChange={(e) => setAdvancedDraft((prev) => ({ ...prev, bestSeller: e.target.value }))}
              options={[
                { value: "ALL", label: "Tous" },
                { value: "YES", label: "Oui" },
                { value: "NO", label: "Non" }
              ]}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="adv_stock_state">Stock</Label>
            <Select
              id="adv_stock_state"
              value={advancedDraft.stockState}
              onChange={(e) => setAdvancedDraft((prev) => ({ ...prev, stockState: e.target.value }))}
              options={[
                { value: "ALL", label: "Tous" },
                { value: "IN", label: "En stock" },
                { value: "OUT", label: "Rupture" },
                { value: "LOW", label: "Stock faible" }
              ]}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="adv_low_stock">Seuil stock faible</Label>
            <Input
              id="adv_low_stock"
              type="number"
              value={advancedDraft.lowStockThreshold}
              onChange={(e) => setAdvancedDraft((prev) => ({ ...prev, lowStockThreshold: e.target.value }))}
              placeholder="10"
            />
          </div>

          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="adv_sort">Tri</Label>
            <Select
              id="adv_sort"
              value={advancedDraft.sort}
              onChange={(e) => setAdvancedDraft((prev) => ({ ...prev, sort: e.target.value }))}
              options={[
                { value: "DEFAULT", label: "Par défaut" },
                { value: "NAME_ASC", label: "Nom (A → Z)" },
                { value: "NAME_DESC", label: "Nom (Z → A)" },
                { value: "PRICE_ASC", label: "Prix (croissant)" },
                { value: "PRICE_DESC", label: "Prix (décroissant)" },
                { value: "STOCK_ASC", label: "Stock (croissant)" },
                { value: "STOCK_DESC", label: "Stock (décroissant)" }
              ]}
            />
          </div>
        </div>

        <div className="mt-6 rounded-lg border border-muted bg-muted/30 p-4 text-sm text-muted-foreground">
          Les filtres avancés s'appliquent à la liste chargée (ici: 200 produits). Pour des catalogues plus grands, on peut ajouter une pagination et/ou des filtres côté backend.
        </div>
      </Modal>
    </div>
  );
}
