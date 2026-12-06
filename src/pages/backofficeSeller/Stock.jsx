import PageSEO from "@/components/PageSEO";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { AlertTriangle, History, Loader2, Package, PackageX, Search, SlidersHorizontal, X } from "lucide-react";
import { toast } from "sonner";
import {
  adjustMyStock,
  listMyStock,
  listMyStockMovements,
  stockErrorMessage,
} from "@/services/partnerBackofficeStockService";

const PAGE_SIZE = 20;
const HISTORY_PAGE_SIZE = 8;
const SEARCH_DEBOUNCE_MS = 300;
const MAX_QUANTITY = 1_000_000;
const MAX_COMMENT = 500;

const FILTERS = [
  { id: "ALL", label: "Tous" },
  { id: "LOW", label: "Stock bas" },
  { id: "OUT", label: "En rupture" },
];

const MOVEMENT_TYPES = [
  { id: "ENTREE", label: "Entrée", hint: "Ajouter du stock" },
  { id: "SORTIE", label: "Sortie", hint: "Retirer du stock" },
  { id: "AJUSTEMENT", label: "Correction", hint: "Fixer le stock" },
];

const REASONS = {
  RECEPTION_MARCHANDISE: { label: "Réception de marchandise", types: ["ENTREE"] },
  RETOUR_CLIENT: { label: "Retour client", types: ["ENTREE"] },
  CASSE: { label: "Casse", types: ["SORTIE"] },
  PERTE_VOL: { label: "Perte ou vol", types: ["SORTIE"] },
  PEREMPTION: { label: "Péremption", types: ["SORTIE"] },
  VENTE_HORS_LIGNE: { label: "Vente hors ligne", types: ["SORTIE"] },
  INVENTAIRE: { label: "Inventaire", types: ["AJUSTEMENT"] },
  ERREUR_SAISIE: { label: "Erreur de saisie", types: ["AJUSTEMENT"] },
  AUTRE: { label: "Autre (commentaire requis)", types: ["ENTREE", "SORTIE", "AJUSTEMENT"] },
};

const LEVEL_BADGE = {
  OK: { label: "En stock", className: "bg-green-100 text-green-700" },
  LOW: { label: "Stock bas", className: "bg-amber-100 text-amber-700" },
  OUT: { label: "Rupture", className: "bg-red-100 text-red-700" },
};

const formatNumber = (n) => Number(n || 0).toLocaleString("fr-FR");

const formatDateTime = (value) => {
  if (!value) return "-";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? `${value}`
    : new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);
};

const authorLabel = (author) => (author === "PARTNER" ? "Vous" : author === "LID" ? "Équipe LID" : "-");

/** Rend un modal accessible : fermeture par Échap, focus initial dans la boîte, focus rendu à l'ouverture suivante. */
function useDialogBehavior(onClose) {
  const ref = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    const node = ref.current;
    const focusable = node?.querySelector("input:not([disabled]), select, textarea, button");
    (focusable || node)?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (previous && typeof previous.focus === "function") previous.focus();
    };
  }, [onClose]);
  return ref;
}

function Modal({ title, subtitle, onClose, children, maxWidth = "max-w-lg" }) {
  const titleId = useId();
  const ref = useDialogBehavior(onClose);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`bg-white rounded-2xl shadow-xl w-full ${maxWidth} flex flex-col max-h-[90vh] overflow-hidden focus:outline-none`}
      >
        <div className="p-5 border-b border-gray-100 flex justify-between items-start gap-4 bg-gray-50">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-bold text-gray-900">{title}</h2>
            {subtitle ? <p className="text-sm text-gray-500 truncate">{subtitle}</p> : null}
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="text-gray-400 hover:text-gray-700 shrink-0">
            <X size={20} />
          </button>
        </div>
        <div className="overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

function AdjustModal({ product, onClose, onDone }) {
  const [type, setType] = useState("ENTREE");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState("");
  const [touched, setTouched] = useState(false);

  const available = product.quantityAvailable;
  const parsed = amount === "" ? null : Number(amount);
  const isInteger = parsed !== null && Number.isInteger(parsed);
  const reasons = useMemo(() => Object.entries(REASONS).filter(([, r]) => r.types.includes(type)), [type]);

  const errors = {};
  if (!isInteger) errors.amount = "Saisissez un nombre entier.";
  else if (type === "AJUSTEMENT") {
    if (parsed < 0) errors.amount = "Le stock ne peut pas être négatif.";
    else if (parsed > MAX_QUANTITY) errors.amount = `Maximum ${formatNumber(MAX_QUANTITY)}.`;
    else if (parsed === available) errors.amount = "Identique au stock actuel.";
  } else if (parsed <= 0) errors.amount = "La quantité doit être supérieure à 0.";
  else if (parsed > MAX_QUANTITY) errors.amount = `Maximum ${formatNumber(MAX_QUANTITY)}.`;
  else if (type === "SORTIE" && parsed > available) errors.amount = `Vous ne pouvez retirer que ${formatNumber(available)} unité(s) disponible(s).`;
  else if (type === "ENTREE" && available + parsed > MAX_QUANTITY) errors.amount = `Le stock ne peut pas dépasser ${formatNumber(MAX_QUANTITY)}.`;
  if (!reason) errors.reason = "Choisissez un motif.";
  if (reason === "AUTRE" && !comment.trim()) errors.comment = "Un commentaire est requis pour le motif « Autre ».";
  if (comment.length > MAX_COMMENT) errors.comment = `Maximum ${MAX_COMMENT} caractères.`;
  const valid = Object.keys(errors).length === 0;

  const after = !errors.amount && isInteger ? (type === "AJUSTEMENT" ? parsed : type === "ENTREE" ? available + parsed : available - parsed) : null;

  const changeType = (next) => {
    setType(next);
    setServerError("");
    if (reason && !REASONS[reason].types.includes(next)) setReason("");
  };

  const submit = async (e) => {
    e.preventDefault();
    setTouched(true);
    if (!valid || submitting) return;
    setSubmitting(true);
    setServerError("");
    try {
      await adjustMyStock(product.productId, {
        type,
        quantity: type === "AJUSTEMENT" ? undefined : parsed,
        newStock: type === "AJUSTEMENT" ? parsed : undefined,
        reason,
        comment,
      });
      toast.success("Stock mis à jour.");
      onDone();
    } catch (err) {
      setServerError(stockErrorMessage(err, "Impossible de mettre à jour le stock. Réessayez."));
      setSubmitting(false);
    }
  };

  const fieldClass = (bad) => `w-full px-3 py-2.5 bg-white border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-black/10 ${bad ? "border-red-300" : "border-gray-200"}`;
  const showErr = (key) => (touched || (key === "amount" && amount !== "")) && errors[key];

  return (
    <Modal title="Ajuster le stock" subtitle={`${product.name} • ${product.sku}`} onClose={onClose}>
      <form onSubmit={submit} className="p-5 space-y-4" noValidate>
        <div className="rounded-xl bg-gray-50 border border-gray-100 p-3 text-sm text-gray-700 flex flex-wrap gap-x-6 gap-y-1">
          <span>Disponible : <strong>{formatNumber(available)}</strong></span>
          <span>Réservé (commandes en cours) : <strong>{formatNumber(product.quantityReserved)}</strong></span>
        </div>

        <fieldset>
          <legend className="text-sm font-medium text-gray-700 mb-2">Type de mouvement</legend>
          <div className="grid grid-cols-3 gap-2">
            {MOVEMENT_TYPES.map((t) => (
              <label
                key={t.id}
                className={`cursor-pointer rounded-xl border px-3 py-2 text-center text-sm transition-colors focus-within:ring-2 focus-within:ring-black/20 ${type === t.id ? "border-black bg-black text-white" : "border-gray-200 hover:bg-gray-50"}`}
              >
                <input type="radio" name="movement-type" value={t.id} checked={type === t.id} onChange={() => changeType(t.id)} className="sr-only" />
                <span className="block font-medium">{t.label}</span>
                <span className={`block text-xs ${type === t.id ? "text-white/70" : "text-gray-500"}`}>{t.hint}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor="stock-amount" className="block text-sm font-medium text-gray-700 mb-1">
            {type === "AJUSTEMENT" ? "Nouveau stock disponible" : "Quantité"}
          </label>
          <input
            id="stock-amount"
            type="number"
            inputMode="numeric"
            min={type === "AJUSTEMENT" ? 0 : 1}
            max={MAX_QUANTITY}
            step={1}
            value={amount}
            onChange={(e) => { setAmount(e.target.value); setServerError(""); }}
            aria-invalid={Boolean(showErr("amount"))}
            aria-describedby="stock-amount-help"
            className={fieldClass(showErr("amount"))}
          />
          <p id="stock-amount-help" className={`mt-1 text-xs ${showErr("amount") ? "text-red-600" : "text-gray-500"}`}>
            {showErr("amount") || (after !== null ? `Stock disponible après : ${formatNumber(after)}` : type === "AJUSTEMENT" ? "Stock disponible à la vente, hors quantités réservées." : "Nombre d'unités.")}
          </p>
        </div>

        <div>
          <label htmlFor="stock-reason" className="block text-sm font-medium text-gray-700 mb-1">Motif</label>
          <select
            id="stock-reason"
            value={reason}
            onChange={(e) => { setReason(e.target.value); setServerError(""); }}
            aria-invalid={Boolean(showErr("reason"))}
            className={fieldClass(showErr("reason"))}
          >
            <option value="">Choisir un motif…</option>
            {reasons.map(([id, r]) => <option key={id} value={id}>{r.label}</option>)}
          </select>
          {showErr("reason") ? <p className="mt-1 text-xs text-red-600">{errors.reason}</p> : null}
        </div>

        <div>
          <label htmlFor="stock-comment" className="block text-sm font-medium text-gray-700 mb-1">
            Commentaire {reason === "AUTRE" ? "" : <span className="font-normal text-gray-400">(facultatif)</span>}
          </label>
          <textarea
            id="stock-comment"
            rows={3}
            maxLength={MAX_COMMENT}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            aria-invalid={Boolean(showErr("comment"))}
            className={fieldClass(showErr("comment"))}
          />
          <div className="mt-1 flex justify-between text-xs">
            <span className="text-red-600">{showErr("comment") || ""}</span>
            <span className="text-gray-400">{comment.length}/{MAX_COMMENT}</span>
          </div>
        </div>

        {serverError ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{serverError}</div> : null}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-medium hover:bg-gray-50">Annuler</button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-black px-4 py-2.5 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
          >
            {submitting ? <Loader2 size={16} className="animate-spin" /> : null}
            Enregistrer
          </button>
        </div>
      </form>
    </Modal>
  );
}

function HistoryModal({ product, onClose }) {
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setLoading(true);
    setError("");
    listMyStockMovements(product.productId, { page, size: HISTORY_PAGE_SIZE }, { signal: controller.signal })
      .then((res) => { if (!cancelled) setData(res); })
      .catch((err) => { if (!cancelled && err?.code !== "ERR_CANCELED") setError(stockErrorMessage(err, "Impossible de charger l'historique.")); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; controller.abort(); };
  }, [product.productId, page, retry]);

  const rows = Array.isArray(data?.content) ? data.content : [];
  const totalPages = Number(data?.totalPages) || 0;
  const typeLabel = (t) => MOVEMENT_TYPES.find((m) => m.id === t)?.label || t;

  return (
    <Modal title="Historique des mouvements" subtitle={`${product.name} • ${product.sku}`} onClose={onClose} maxWidth="max-w-2xl">
      <div className="p-5 space-y-3">
        {error ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 flex items-center justify-between gap-3">
            <span>{error}</span>
            <button type="button" onClick={() => setRetry((n) => n + 1)} className="underline shrink-0">Réessayer</button>
          </div>
        ) : null}
        {loading ? (
          <div className="py-8 text-center text-gray-500"><Loader2 className="inline animate-spin" size={16} /> Chargement…</div>
        ) : !error && rows.length === 0 ? (
          <div className="py-8 text-center text-gray-500">
            <History size={36} className="mx-auto mb-2 text-gray-300" />
            Aucun mouvement enregistré pour ce produit.
          </div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {rows.map((m) => {
              const sign = m.type === "ENTREE" ? "+" : m.type === "SORTIE" ? "-" : m.stockAfter >= m.stockBefore ? "+" : "-";
              return (
                <li key={m.id} className="py-3 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1 sm:gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-900">
                      {typeLabel(m.type)}
                      <span className={`ml-2 font-mono ${sign === "+" ? "text-green-700" : "text-red-700"}`}>{sign}{formatNumber(m.quantity)}</span>
                      <span className="ml-2 text-xs font-normal text-gray-500">{formatNumber(m.stockBefore)} → {formatNumber(m.stockAfter)}</span>
                    </p>
                    <p className="text-xs text-gray-500">{m.reason ? REASONS[m.reason]?.label || m.reason : "Motif non renseigné"}</p>
                    {m.comment ? <p className="mt-1 text-sm text-gray-600 break-words">{m.comment}</p> : null}
                  </div>
                  <div className="text-xs text-gray-500 sm:text-right shrink-0">
                    <p>{formatDateTime(m.createdAt)}</p>
                    <p>{authorLabel(m.author)}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {totalPages > 1 ? (
          <div className="flex items-center justify-end gap-3 text-sm text-gray-500">
            <button type="button" className="rounded-lg border border-gray-200 px-3 py-1.5 disabled:opacity-40" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page <= 0 || loading}>Précédent</button>
            <span>Page {page + 1} / {totalPages}</span>
            <button type="button" className="rounded-lg border border-gray-200 px-3 py-1.5 disabled:opacity-40" onClick={() => setPage((p) => p + 1)} disabled={loading || page + 1 >= totalPages}>Suivant</button>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

export default function Stock() {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState("ALL");
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [adjusting, setAdjusting] = useState(null);
  const [history, setHistory] = useState(null);
  const appliedQuery = useRef("");

  // Recherche : 300 ms après la dernière frappe, retour à la page 1.
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = input.trim();
      if (next === appliedQuery.current) return;
      appliedQuery.current = next;
      setQuery(next);
      setPage(0);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [input]);

  // Chargement : une réponse obsolète (autre recherche / page / filtre) est annulée et ignorée.
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setLoading(true);
    setError("");
    listMyStock({ page, size: PAGE_SIZE, q: query, level }, { signal: controller.signal })
      .then((res) => { if (!cancelled) setData(res); })
      .catch((err) => {
        if (!cancelled && err?.code !== "ERR_CANCELED") setError(stockErrorMessage(err, "Impossible de charger votre stock."));
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; controller.abort(); };
  }, [page, query, level, reloadKey]);

  const changeLevel = (next) => {
    setLevel(next);
    setPage(0);
  };

  const closeAdjust = useCallback(() => setAdjusting(null), []);
  const closeHistory = useCallback(() => setHistory(null), []);

  const rows = Array.isArray(data?.products?.content) ? data.products.content : [];
  const totalPages = Number(data?.products?.totalPages) || 0;
  const totalElements = Number(data?.products?.totalElements) || 0;
  const counts = data?.counts || { all: 0, low: 0, out: 0 };
  const threshold = data?.lowStockThreshold;
  const hasFilter = Boolean(query) || level !== "ALL";

  const kpis = [
    { id: "ALL", label: "Produits suivis", value: counts.all, icon: Package, tone: "text-gray-900", bg: "bg-gray-100" },
    { id: "LOW", label: "Stock bas", value: counts.low, icon: AlertTriangle, tone: "text-amber-700", bg: "bg-amber-100", hint: threshold ? `${threshold} unité(s) ou moins` : "" },
    { id: "OUT", label: "Ruptures", value: counts.out, icon: PackageX, tone: "text-red-700", bg: "bg-red-100" },
  ];

  return (
    <div className="space-y-6">
      <PageSEO title="Stock" noindex />
      <p className="text-sm text-gray-500">
        Suivez vos quantités, enregistrez vos entrées, sorties et corrections d'inventaire. Les quantités réservées par des commandes en cours ne sont pas disponibles à la vente.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {kpis.map(({ id, label, value, icon: Icon, tone, bg, hint }) => (
          <button
            key={id}
            type="button"
            onClick={() => changeLevel(id)}
            aria-pressed={level === id}
            className={`text-left rounded-2xl border bg-white p-4 flex items-center gap-4 transition-shadow hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-black/30 ${level === id ? "border-black" : "border-gray-200"}`}
          >
            <span className={`h-11 w-11 rounded-xl flex items-center justify-center ${bg} ${tone}`}><Icon size={20} /></span>
            <span>
              <span className="block text-2xl font-bold text-gray-900">{formatNumber(value)}</span>
              <span className="block text-sm text-gray-500">{label}</span>
              {hint ? <span className="block text-xs text-gray-400">{hint}</span> : null}
            </span>
          </button>
        ))}
      </div>

      <div className="flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
        <div className="relative w-full md:max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} aria-hidden="true" />
          <label htmlFor="stock-search" className="sr-only">Rechercher un produit par nom ou SKU</label>
          <input
            id="stock-search"
            type="search"
            placeholder="Rechercher par nom ou SKU…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            className="w-full pl-10 pr-4 py-3 bg-white border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-black/5"
          />
        </div>
        <div role="group" aria-label="Filtrer par niveau de stock" className="flex gap-2 overflow-x-auto">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => changeLevel(f.id)}
              aria-pressed={level === f.id}
              className={`whitespace-nowrap rounded-xl border px-4 py-2 text-sm font-medium transition-colors ${level === f.id ? "border-black bg-black text-white" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={() => setReloadKey((n) => n + 1)} className="underline shrink-0">Réessayer</button>
        </div>
      ) : null}

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden" aria-busy={loading}>
        <div className="hidden md:grid grid-cols-12 gap-4 p-4 border-b border-gray-100 bg-gray-50 text-xs font-semibold text-gray-500 uppercase tracking-wider">
          <div className="col-span-5">Produit</div>
          <div className="col-span-1 text-right">Disponible</div>
          <div className="col-span-1 text-right">Réservé</div>
          <div className="col-span-2">Niveau</div>
          <div className="col-span-3 text-right">Actions</div>
        </div>

        {loading && rows.length === 0 ? (
          <div className="p-12 text-center text-gray-500"><Loader2 className="inline animate-spin" size={18} /> Chargement…</div>
        ) : !loading && !error && rows.length === 0 ? (
          <div className="p-12 text-center text-gray-500">
            <Package size={48} className="mx-auto mb-4 text-gray-300" />
            <p>{hasFilter ? "Aucun produit ne correspond à votre recherche." : "Vous n'avez pas encore de produit. Ajoutez-en depuis la page Produits."}</p>
          </div>
        ) : (
          <ul className={`divide-y divide-gray-100 transition-opacity ${loading ? "opacity-60" : ""}`}>
            {rows.map((p) => {
              const badge = LEVEL_BADGE[p.level] || LEVEL_BADGE.OK;
              return (
                <li key={p.productId} className="flex flex-col md:grid md:grid-cols-12 gap-3 md:gap-4 p-4 md:items-center hover:bg-gray-50 transition-colors">
                  <div className="md:col-span-5 flex items-center gap-4 min-w-0">
                    <div className="h-12 w-12 rounded-lg bg-gray-100 overflow-hidden shrink-0 border border-gray-200 flex items-center justify-center">
                      {p.mainImageUrl ? <img src={p.mainImageUrl} alt="" className="h-full w-full object-cover" loading="lazy" /> : <Package size={20} className="text-gray-300" />}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-medium text-gray-900 truncate">{p.name}</h3>
                      <p className="text-xs text-gray-500 font-mono truncate">{p.sku}{p.status && p.status !== "ACTIVE" ? ` • ${p.status === "DRAFT" ? "Brouillon" : p.status}` : ""}</p>
                    </div>
                  </div>
                  <div className="md:col-span-1 flex md:block justify-between md:text-right text-sm">
                    <span className="md:hidden text-gray-500">Disponible</span>
                    <span className="font-semibold text-gray-900">{formatNumber(p.quantityAvailable)}</span>
                  </div>
                  <div className="md:col-span-1 flex md:block justify-between md:text-right text-sm">
                    <span className="md:hidden text-gray-500">Réservé</span>
                    <span className="text-gray-600">{formatNumber(p.quantityReserved)}</span>
                  </div>
                  <div className="md:col-span-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}>{badge.label}</span>
                  </div>
                  <div className="md:col-span-3 flex gap-2 md:justify-end">
                    <button
                      type="button"
                      onClick={() => setAdjusting(p)}
                      className="flex-1 md:flex-none inline-flex items-center justify-center gap-2 rounded-lg bg-black px-3 py-2 text-xs font-medium text-white hover:bg-gray-800"
                    >
                      <SlidersHorizontal size={14} /> Ajuster
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistory(p)}
                      className="flex-1 md:flex-none inline-flex items-center justify-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium hover:bg-gray-50"
                    >
                      <History size={14} /> Historique
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="flex flex-col sm:flex-row items-center sm:justify-between gap-3 text-sm text-gray-500">
        <span>{formatNumber(totalElements)} produit{totalElements > 1 ? "s" : ""}</span>
        <div className="flex items-center gap-3">
          <button type="button" className="rounded-lg border border-gray-200 px-3 py-1.5 disabled:opacity-40" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page <= 0 || loading}>Précédent</button>
          <span>Page {page + 1} / {Math.max(totalPages, 1)}</span>
          <button type="button" className="rounded-lg border border-gray-200 px-3 py-1.5 disabled:opacity-40" onClick={() => setPage((p) => p + 1)} disabled={loading || page + 1 >= totalPages}>Suivant</button>
        </div>
      </div>

      {adjusting ? (
        <AdjustModal
          product={adjusting}
          onClose={closeAdjust}
          onDone={() => { setAdjusting(null); setReloadKey((n) => n + 1); }}
        />
      ) : null}
      {history ? <HistoryModal product={history} onClose={closeHistory} /> : null}
    </div>
  );
}
