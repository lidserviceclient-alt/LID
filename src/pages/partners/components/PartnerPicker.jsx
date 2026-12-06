import { useEffect, useId, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import Input from "../../../components/ui/Input.jsx";
import { backofficeApi } from "../../../services/api.js";
import useDebouncedValue from "../../../hooks/useDebouncedValue.js";
import { partnerDisplayName } from "../partnersUtils.js";

const SEARCH_SIZE = 8;

const labelOf = (partner) => {
  const name = partnerDisplayName(partner);
  return partner?.shopName && name !== partner.shopName ? `${partner.shopName} · ${name}` : name;
};

/**
 * Sélecteur de partenaire à recherche serveur : saisie avec debounce 300 ms, les réponses obsolètes sont annulées
 * (AbortController) ; une liste courte de résultats (nom, boutique, e-mail) est proposée.
 * `value` = identifiant sélectionné (ou ""), `selectedLabel` = libellé à afficher tant que la liste n'est pas chargée.
 */
export default function PartnerPicker({ value, selectedLabel = "", onChange, disabled = false }) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [options, setOptions] = useState([]);
  const debounced = useDebouncedValue(query.trim(), 300);
  const boxRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    backofficeApi
      .partners(0, SEARCH_SIZE, "ALL", debounced, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        setOptions(Array.isArray(res?.content) ? res.content : []);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setOptions([]);
        setError(err?.message || "Recherche impossible.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [debounced, open]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => {
      if (boxRef.current && !boxRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const choose = (partner) => {
    onChange?.(partner?.partnerId || "", partner || null);
    setQuery("");
    setOpen(false);
  };

  return (
    <div className="relative" ref={boxRef}>
      {value ? (
        <div className="flex h-10 items-center justify-between gap-2 rounded-lg border border-input bg-background px-3 text-sm">
          <span className="min-w-0 truncate font-medium text-foreground" title={selectedLabel || value}>
            {selectedLabel || value}
          </span>
          <button
            type="button"
            className="shrink-0 text-muted-foreground hover:text-foreground disabled:opacity-50"
            aria-label="Retirer le filtre partenaire"
            onClick={() => choose(null)}
            disabled={disabled}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            placeholder="Tous les partenaires — rechercher…"
            className="pl-9"
            aria-label="Filtrer par partenaire"
            aria-controls={listId}
            aria-expanded={open}
            autoComplete="off"
            disabled={disabled}
          />
        </div>
      )}
      {open && !value ? (
        <div
          id={listId}
          role="listbox"
          className="absolute z-30 mt-1 max-h-72 w-full min-w-[16rem] overflow-y-auto rounded-lg border border-border bg-background p-1 shadow-lg"
        >
          {loading ? <div className="px-3 py-2 text-sm text-muted-foreground">Recherche…</div> : null}
          {error ? <div className="px-3 py-2 text-sm text-destructive">{error}</div> : null}
          {!loading && !error && options.length === 0 ? (
            <div className="px-3 py-2 text-sm text-muted-foreground">Aucun partenaire trouvé.</div>
          ) : null}
          {options.map((partner) => (
            <button
              key={partner.partnerId}
              type="button"
              role="option"
              aria-selected="false"
              className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-muted"
              onClick={() => choose(partner)}
            >
              <div className="truncate font-medium text-foreground">{labelOf(partner)}</div>
              <div className="truncate text-xs text-muted-foreground">{partner.email || partner.partnerId}</div>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
