import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import useDebouncedValue from "../../../hooks/useDebouncedValue.js";

export const PAGE_SIZE_OPTIONS = [10, 20, 50];

/**
 * Filtres d'une liste de partenaires portés par l'URL (?q=&page=&size= + `extraKeys`) : la vue est partageable et le
 * retour arrière la restaure. La saisie de recherche est appliquée après 300 ms de pause et ramène en page 1.
 */
export default function usePartnerListParams({ defaultSize = 20 } = {}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const qParam = searchParams.get("q") || "";
  const page = Math.max(0, Number.parseInt(searchParams.get("page") || "0", 10) || 0);
  const sizeParam = Number.parseInt(searchParams.get("size") || `${defaultSize}`, 10);
  const size = PAGE_SIZE_OPTIONS.includes(sizeParam) ? sizeParam : defaultSize;

  const [searchInput, setSearchInput] = useState(qParam);
  const debouncedSearch = useDebouncedValue(searchInput.trim(), 300);

  const patchParams = useCallback((patch) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      Object.entries(patch).forEach(([key, value]) => {
        const isDefault = value === "" || value === null || value === undefined
          || (key === "page" && Number(value) === 0)
          || (key === "size" && Number(value) === defaultSize);
        if (isDefault) next.delete(key);
        else next.set(key, `${value}`);
      });
      return next;
    }, { replace: true });
  }, [setSearchParams, defaultSize]);

  useEffect(() => {
    if (debouncedSearch !== qParam) patchParams({ q: debouncedSearch, page: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  // Navigation (retour arrière, lien partagé) : la saisie suit l'URL.
  useEffect(() => {
    setSearchInput((current) => (current.trim() === qParam ? current : qParam));
  }, [qParam]);

  return { searchParams, q: qParam, page, size, searchInput, setSearchInput, patchParams };
}
