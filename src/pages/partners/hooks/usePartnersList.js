import { useCallback, useEffect, useRef, useState } from "react";
import { backofficeApi } from "../../../services/api.js";

/** Évènement émis après une décision (validation, refus, blocage…) : listes, compteurs et badges se rechargent. */
export const PARTNERS_CHANGED_EVENT = "lid:partners-changed";

export const notifyPartnersChanged = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(PARTNERS_CHANGED_EVENT));
};

/**
 * Page de partenaires (pagination et filtres côté serveur) + compteurs par état pour la même recherche.
 * Chaque changement de filtre annule la requête en cours et ignore sa réponse (AbortController + numéro de séquence).
 * `withCounts` : charge aussi GET /status-counts (onglets). `reload()` relance sans changer les filtres.
 */
export default function usePartnersList({ page, size, q, state, sort, withCounts = false }) {
  const [data, setData] = useState(null);
  const [counts, setCounts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const seqRef = useRef(0);
  const abortRef = useRef(null);

  useEffect(() => {
    const onChanged = () => setTick((n) => n + 1);
    window.addEventListener(PARTNERS_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(PARTNERS_CHANGED_EVENT, onChanged);
  }, []);

  useEffect(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;
    const isCurrent = () => !controller.signal.aborted && seq === seqRef.current;
    setLoading(true);
    setError("");
    const listPromise = backofficeApi.partnersList({ page, size, q, state, sort }, { signal: controller.signal });
    const countsPromise = withCounts
      ? backofficeApi.partnerStatusCounts(q, { signal: controller.signal }).catch(() => null)
      : Promise.resolve(null);
    Promise.all([listPromise, countsPromise])
      .then(([list, nextCounts]) => {
        if (!isCurrent()) return;
        setData(list);
        if (withCounts) setCounts(nextCounts);
      })
      .catch((err) => {
        if (!isCurrent()) return;
        setData(null);
        setError(err?.message && !/^Request failed/.test(err.message) ? err.message : "Impossible de charger les partenaires. Réessayez dans un instant.");
      })
      .finally(() => {
        if (isCurrent()) setLoading(false);
      });
    return () => controller.abort();
  }, [page, size, q, state, sort, withCounts, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { data, counts, loading, error, reload };
}
