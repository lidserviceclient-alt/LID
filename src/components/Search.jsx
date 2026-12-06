import { Search, Tag, X } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { resolveBackendAssetUrl } from '@/services/categoryService';
import { getCatalogProductsPage } from '@/services/productService';
import { categoryHref, formatProductCount, useNavCategories } from '@/features/catalog/navCategories';

const DEBOUNCE_MS = 300;
const MIN_QUERY_LENGTH = 2;

const isAbortError = (error) =>
  error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError' || error?.name === 'AbortError';

/**
 * Barre de recherche. Le filtre de catégorie n'est plus un second menu : la
 * navigation par catégorie vit dans « Nos Catégories ». Sur /shop?category=…,
 * la catégorie active s'affiche en puce retirable et est conservée à la recherche
 * (même URL que le catalogue).
 */
export default function SearchBar({ autoFocus, onSearch, onFocusSearch, suspended = false, variant = 'desktop' }) {
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [suggestError, setSuggestError] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [dismissedScope, setDismissedScope] = useState('');
  const inputRef = useRef(null);
  const listId = useId();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { roots, flat } = useNavCategories();

  const onShop = location.pathname === '/shop';
  const urlQuery = onShop ? `${searchParams.get('q') || ''}` : '';
  const urlCategory = onShop ? `${searchParams.get('category') || ''}`.trim() : '';

  // Le champ reflète la recherche de l'URL du catalogue (retour arrière, lien partagé).
  useEffect(() => {
    if (onShop) setSearchValue(urlQuery);
  }, [onShop, urlQuery]);

  // Catégorie active = celle de l'URL, sauf si l'utilisateur a retiré la puce.
  const scopeSlug = urlCategory && dismissedScope !== urlCategory ? urlCategory : '';
  const scopeLabel = useMemo(() => {
    if (!scopeSlug) return '';
    const tokens = scopeSlug.split(',').map((t) => t.trim()).filter(Boolean);
    if (tokens.length > 1) return `${tokens.length} catégories`;
    const match = flat.find((c) => c.slug.toLowerCase() === scopeSlug.toLowerCase() || `${c.id}` === scopeSlug);
    return match?.label || scopeSlug;
  }, [flat, scopeSlug]);

  const trimmedQuery = `${searchValue || ''}`.trim();
  const canSuggest = trimmedQuery.length >= MIN_QUERY_LENGTH;
  const open = searchFocused && !suspended;

  const closePanel = useCallback(() => {
    setSearchFocused(false);
    setActiveIndex(-1);
  }, []);

  // Fermeture au changement de route et quand le menu catégories s'ouvre.
  useEffect(() => {
    closePanel();
  }, [location.pathname, location.search, closePanel]);
  useEffect(() => {
    if (suspended) {
      closePanel();
      inputRef.current?.blur();
    }
  }, [suspended, closePanel]);

  const categoryMatches = useMemo(() => {
    if (!canSuggest) return [];
    const q = trimmedQuery.toLowerCase();
    return flat.filter((c) => c.label.toLowerCase().includes(q)).slice(0, 5);
  }, [canSuggest, flat, trimmedQuery]);

  const quickCategories = useMemo(() => roots.slice(0, 6), [roots]);

  const flatActions = useMemo(() => {
    const actions = [];
    for (const c of categoryMatches) actions.push({ type: 'category', key: `cat-${c.id}`, category: c });
    for (const p of suggestions) actions.push({ type: 'product', key: `prod-${p.id}`, product: p });
    if (canSuggest) actions.push({ type: 'all', key: 'all' });
    if (!canSuggest) {
      for (const c of quickCategories) actions.push({ type: 'category', key: `quick-${c.id}`, category: c });
    }
    return actions;
  }, [categoryMatches, suggestions, canSuggest, quickCategories]);

  // Suggestions : debounce 300 ms, une requête annulée dès que la saisie change.
  useEffect(() => {
    if (!searchFocused || !canSuggest) {
      setSuggestions([]);
      setSuggestLoading(false);
      setSuggestError(false);
      setActiveIndex(-1);
      return undefined;
    }

    setSuggestLoading(true);
    setSuggestError(false);
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      try {
        const data = await getCatalogProductsPage(0, 6, {
          q: trimmedQuery,
          category: scopeSlug,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        const content = Array.isArray(data?.content) ? data.content : [];
        setSuggestions(content.filter((p) => p && p.id && p.name).slice(0, 6));
        setActiveIndex(-1);
        setSuggestLoading(false);
      } catch (error) {
        if (controller.signal.aborted || isAbortError(error)) return;
        setSuggestions([]);
        setSuggestError(true);
        setSuggestLoading(false);
      }
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchFocused, canSuggest, trimmedQuery, scopeSlug]);

  const formatMoney = (value) => {
    const num = Number(value);
    if (!Number.isFinite(num)) return '';
    return `${num.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} FCFA`;
  };

  const highlight = (text, q) => {
    const raw = `${text || ''}`;
    const query = `${q || ''}`.trim();
    if (!raw || query.length < 2) return raw;
    const lower = raw.toLowerCase();
    const idx = lower.indexOf(query.toLowerCase());
    if (idx < 0) return raw;
    const before = raw.slice(0, idx);
    const match = raw.slice(idx, idx + query.length);
    const after = raw.slice(idx + query.length);
    return (
      <>
        {before}
        <span className="text-[#6aa200] font-semibold">{match}</span>
        {after}
      </>
    );
  };

  const finish = () => {
    closePanel();
    inputRef.current?.blur();
    if (onSearch) onSearch();
  };

  const goToResults = (query) => {
    const q = `${query || ''}`.trim();
    if (!q) return;
    const params = new URLSearchParams();
    params.set('q', q);
    if (scopeSlug) params.set('category', scopeSlug);
    navigate(`/shop?${params.toString()}`);
    finish();
  };

  const handleSearch = (e) => {
    e.preventDefault();
    // Une suggestion surlignée au clavier est validée par onKeyDown (Entrée).
    goToResults(searchValue);
  };

  const goToProduct = (product) => {
    if (!product?.id) return;
    navigate(`/product/${encodeURIComponent(product.id)}`);
    finish();
  };

  const goToCategory = (category) => {
    if (!category?.slug) return;
    navigate(categoryHref(category.slug));
    finish();
  };

  const runAction = (action) => {
    if (!action) return;
    if (action.type === 'product') goToProduct(action.product);
    else if (action.type === 'category') goToCategory(action.category);
    else if (action.type === 'all') goToResults(trimmedQuery);
  };

  const clearScope = () => {
    setDismissedScope(urlCategory);
    inputRef.current?.focus();
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        closePanel();
      }
      return;
    }
    if (!open) {
      if (e.key === 'ArrowDown') setSearchFocused(true);
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!flatActions.length) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((idx) => (idx === -1 && step === -1 ? flatActions.length - 1 : (idx + step + flatActions.length) % flatActions.length));
      return;
    }
    if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault();
      runAction(flatActions[activeIndex]);
    }
  };

  const indexOfAction = (key) => flatActions.findIndex((a) => a.key === key);
  const optionClass = (index) =>
    `w-full text-left rounded-lg transition-colors flex items-center gap-3 ${
      activeIndex === index
        ? 'bg-[#6aa200]/10 dark:bg-neutral-800'
        : 'hover:bg-[#6aa200]/10 dark:hover:bg-neutral-800'
    }`;
  const optionId = (key) => `${listId}-${key}`;
  const activeKey = activeIndex >= 0 ? flatActions[activeIndex]?.key : undefined;

  const sectionTitle = (label, extra = null) => (
    <div className="flex items-center justify-between gap-2 mb-2">
      <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">{label}</span>
      {extra}
    </div>
  );

  const renderCategoryOption = (c, key) => {
    const index = indexOfAction(key);
    const count = formatProductCount(c.totalCount);
    return (
      <button
        key={key}
        id={optionId(key)}
        type="button"
        role="option"
        aria-selected={activeIndex === index}
        tabIndex={-1}
        onMouseDown={(e) => {
          e.preventDefault();
          goToCategory(c);
        }}
        onMouseEnter={() => setActiveIndex(index)}
        className={`${optionClass(index)} px-4 py-2.5 text-sm text-neutral-700 dark:text-neutral-300`}
      >
        <Tag size={14} className="text-neutral-400 shrink-0" aria-hidden="true" />
        <span className="flex-1 truncate">{highlight(c.label, trimmedQuery)}</span>
        {count ? <span className="text-xs text-neutral-400 shrink-0">{count}</span> : null}
      </button>
    );
  };

  const allIndex = indexOfAction('all');

  return (
    <div className="flex-1 w-full max-w-3xl">
      <div className="relative">
        <form
          onSubmit={handleSearch}
          role="search"
          className={`flex border border-neutral-200 dark:border-neutral-700 items-center h-12 bg-white dark:bg-neutral-900 rounded-full shadow-lg transition-all duration-300 ${
            open ? 'ring-2 ring-[#6aa200] shadow-xl' : 'shadow-md'
          }`}
        >
          {scopeSlug ? (
            <span className="ml-3 flex items-center gap-1 max-w-[40%] shrink-0 rounded-full bg-[#6aa200]/10 pl-3 pr-1 py-1 text-xs font-semibold text-[#4d7a00] dark:text-[#8bc34a]">
              <span className="truncate">{scopeLabel}</span>
              <button
                type="button"
                onClick={clearScope}
                aria-label={`Retirer le filtre catégorie ${scopeLabel}`}
                className="rounded-full p-1 hover:bg-[#6aa200]/20 outline-none focus-visible:ring-2 focus-visible:ring-[#6aa200]"
              >
                <X size={12} aria-hidden="true" />
              </button>
            </span>
          ) : null}

          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && activeKey ? optionId(activeKey) : undefined}
            aria-label="Rechercher des produits"
            autoComplete="off"
            placeholder="Rechercher des produits, marques..."
            value={searchValue}
            onChange={(e) => setSearchValue(e.target.value)}
            onFocus={() => {
              setSearchFocused(true);
              if (onFocusSearch) onFocusSearch();
            }}
            onBlur={() => setTimeout(() => setSearchFocused(false), 150)}
            onKeyDown={onKeyDown}
            autoFocus={autoFocus}
            className="flex-1 min-w-0 px-5 py-3 text-sm bg-transparent text-neutral-900 dark:text-white outline-none placeholder:text-neutral-400"
          />

          <button
            type="submit"
            aria-label="Lancer la recherche"
            className="flex items-center justify-center w-12 h-12 bg-[#6aa200] rounded-full text-white transition-all hover:scale-105 outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#6aa200]"
          >
            <Search size={20} strokeWidth={2.5} />
          </button>
        </form>

        {open ? (
          <div
            className={variant === 'mobile'
              ? 'mt-2 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-100 dark:border-neutral-800 overflow-hidden'
              : 'absolute top-full left-0 right-0 mt-2 bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl border border-neutral-100 dark:border-neutral-800 overflow-hidden z-50'}
          >
            <div id={listId} role="listbox" aria-label="Suggestions de recherche" className="p-4 max-h-[70vh] overflow-y-auto">
              {canSuggest ? (
                <div className="space-y-4">
                  {categoryMatches.length > 0 ? (
                    <div>
                      {sectionTitle('Catégories')}
                      <div className="space-y-1">
                        {categoryMatches.map((c) => renderCategoryOption(c, `cat-${c.id}`))}
                      </div>
                    </div>
                  ) : null}

                  <div>
                    {sectionTitle(
                      scopeLabel ? `Produits · ${scopeLabel}` : 'Produits',
                      suggestLoading ? (
                        <div className="h-4 w-4 rounded-full border-2 border-neutral-300 border-t-[#6aa200] animate-spin" role="status" aria-label="Recherche en cours" />
                      ) : null
                    )}

                    {suggestions.length > 0 ? (
                      <div className={`space-y-1 transition-opacity ${suggestLoading ? 'opacity-60' : ''}`}>
                        {suggestions.map((p) => {
                          const key = `prod-${p.id}`;
                          const index = indexOfAction(key);
                          const img = resolveBackendAssetUrl(p?.mainImageUrl) || '/imgs/logo.png';
                          const price = formatMoney(p?.price);
                          return (
                            <button
                              key={key}
                              id={optionId(key)}
                              type="button"
                              role="option"
                              aria-selected={activeIndex === index}
                              tabIndex={-1}
                              onMouseDown={(e) => {
                                e.preventDefault();
                                goToProduct(p);
                              }}
                              onMouseEnter={() => setActiveIndex(index)}
                              className={`${optionClass(index)} px-3 py-2.5 rounded-xl`}
                            >
                              <div className="h-10 w-10 rounded-lg bg-neutral-100 dark:bg-neutral-800 overflow-hidden border border-neutral-200 dark:border-neutral-700 shrink-0">
                                <img
                                  src={img}
                                  alt=""
                                  className="h-full w-full object-cover"
                                  loading="lazy"
                                  onError={(e) => {
                                    e.currentTarget.onerror = null;
                                    e.currentTarget.src = '/imgs/logo.png';
                                  }}
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-semibold text-neutral-900 dark:text-white truncate">
                                  {highlight(p?.name, trimmedQuery)}
                                </div>
                                <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                                  {p?.brand ? <span className="truncate">{p.brand}</span> : null}
                                  {price ? <span className="text-[#4d7a00] dark:text-[#8bc34a] font-semibold">{price}</span> : null}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    ) : suggestError ? (
                      <div className="text-sm text-red-600 px-3 py-2" role="alert">
                        Recherche momentanément indisponible. Appuyez sur Entrée pour voir les résultats.
                      </div>
                    ) : !suggestLoading ? (
                      <div className="text-sm text-neutral-500 dark:text-neutral-400 px-3 py-2">
                        Aucun produit trouvé{scopeLabel ? ` dans ${scopeLabel}` : ''}.
                      </div>
                    ) : (
                      <div className="text-sm text-neutral-400 px-3 py-2">Recherche…</div>
                    )}

                    <button
                      id={optionId('all')}
                      type="button"
                      role="option"
                      aria-selected={activeIndex === allIndex}
                      tabIndex={-1}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        goToResults(trimmedQuery);
                      }}
                      onMouseEnter={() => setActiveIndex(allIndex)}
                      className={`${optionClass(allIndex)} mt-2 px-4 py-2.5 text-sm text-neutral-700 dark:text-neutral-300`}
                    >
                      <Search size={14} className="text-neutral-400 shrink-0" aria-hidden="true" />
                      <span>Voir tous les résultats pour “{trimmedQuery}”</span>
                    </button>
                  </div>
                </div>
              ) : quickCategories.length > 0 ? (
                <div>
                  {sectionTitle('Parcourir par catégorie')}
                  <div className="space-y-1">
                    {quickCategories.map((c) => renderCategoryOption(c, `quick-${c.id}`))}
                  </div>
                </div>
              ) : (
                <div className="text-sm text-neutral-500 dark:text-neutral-400 px-1 py-1">
                  Saisissez au moins {MIN_QUERY_LENGTH} caractères pour lancer la recherche.
                </div>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
