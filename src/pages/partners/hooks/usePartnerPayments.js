import { useCallback, useEffect, useRef, useState } from "react";
import { backofficeApi } from "../../../services/api.js";

/**
 * Charge la page globale des reversements pour des filtres donnés. Chaque changement de filtre annule la requête
 * en cours et ignore sa réponse (AbortController + numéro de séquence). `reload()` relance sans changer les filtres.
 */
export default function usePartnerPayments(filters) {
  const { partnerId, fromDate, toDate, status, page, size } = filters;
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const seqRef = useRef(0);
  const abortRef = useRef(null);

  useEffect(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;
    setLoading(true);
    setError("");
    backofficeApi
      .partnerPayments({ partnerId, fromDate, toDate, status, page, size }, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted || seq !== seqRef.current) return;
        setData(res);
      })
      .catch((err) => {
        if (controller.signal.aborted || seq !== seqRef.current) return;
        setData(null);
        setError(err?.message || "Impossible de charger les paiements partenaires.");
      })
      .finally(() => {
        if (!controller.signal.aborted && seq === seqRef.current) setLoading(false);
      });
    return () => controller.abort();
  }, [partnerId, fromDate, toDate, status, page, size, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { data, loading, error, reload };
}
