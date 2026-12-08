import { useEffect, useRef, useState } from "react";
import Badge from "../../../components/ui/Badge.jsx";
import Button from "../../../components/ui/Button.jsx";
import Card from "../../../components/ui/Card.jsx";
import Select from "../../../components/ui/Select.jsx";
import { Table, THead, TRow, TCell } from "../../../components/ui/Table.jsx";
import { backofficeApi } from "../../../services/api.js";
import { ARTICLE_STATUS_UI, formatMoney, formatShortDate } from "../partnersUtils.js";

const STATUS_FILTERS = [
  { value: "", label: "Hors archives" },
  { value: "ACTIVE", label: "En ligne" },
  { value: "DRAFT", label: "Brouillons / désactivés" },
  { value: "ARCHIVED", label: "Archivés" }
];

/**
 * Onglet « Produits » de la fiche : produits du partenaire (lecture seule, paginés côté serveur). Un partenaire bloqué
 * garde ses produits tels quels ; ils sont seulement masqués du site.
 */
export default function PartnerProductsPanel({ partnerId, blocked, visibleInShop }) {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const abortRef = useRef(null);

  useEffect(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError("");
    backofficeApi
      .partnerProducts(partnerId, { status, page, size: 10 }, { signal: controller.signal })
      .then((res) => !controller.signal.aborted && setData(res))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setData(null);
        setError(err?.message && !/^Request failed/.test(err.message) ? err.message : "Impossible de charger les produits.");
      })
      .finally(() => !controller.signal.aborted && setLoading(false));
    return () => controller.abort();
  }, [partnerId, status, page, tick]);

  const rows = Array.isArray(data?.content) ? data.content : [];
  const totalPages = Number(data?.totalPages) || 0;

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Produits du partenaire</h3>
          {!visibleInShop ? (
            <p className="text-xs text-muted-foreground">
              {blocked ? "Partenaire bloqué : ces produits sont masqués du site mais conservés à l'identique." : "Partenaire non validé : ces produits ne sont pas visibles sur le site."}
            </p>
          ) : null}
        </div>
        <div className="w-56">
          <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} options={STATUS_FILTERS} aria-label="Filtrer les produits" />
        </div>
      </div>
      {error ? (
        <div role="alert" className="flex items-center justify-between gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={() => setTick((n) => n + 1)}>Réessayer</Button>
        </div>
      ) : null}
      <Table>
        <THead>
          <TRow>
            <TCell>Produit</TCell>
            <TCell>Statut</TCell>
            <TCell className="text-right">Prix HT</TCell>
            <TCell>Modifié le</TCell>
          </TRow>
        </THead>
        <tbody>
          {rows.length === 0 ? (
            <TRow>
              <TCell colSpan={4} className="py-6 text-center text-sm text-muted-foreground">{loading ? "Chargement…" : "Aucun produit."}</TCell>
            </TRow>
          ) : null}
          {rows.map((p) => {
            const ui = ARTICLE_STATUS_UI[p.status] || { label: p.status, variant: "outline" };
            return (
              <TRow key={p.id}>
                <TCell>
                  <div className="flex items-center gap-3">
                    {p.mainImageUrl ? <img src={p.mainImageUrl} alt="" className="h-10 w-10 shrink-0 rounded object-cover" loading="lazy" /> : <div className="h-10 w-10 shrink-0 rounded bg-muted" />}
                    <div className="min-w-0">
                      <div className="max-w-[18rem] truncate font-medium text-foreground" title={p.name}>{p.name || "-"}</div>
                      <div className="text-xs text-muted-foreground">{p.sku || "-"}</div>
                    </div>
                  </div>
                </TCell>
                <TCell><Badge label={ui.label} variant={ui.variant} /></TCell>
                <TCell className="text-right tabular-nums">{formatMoney(p.price)}</TCell>
                <TCell className="text-xs text-muted-foreground">{formatShortDate(p.updatedAt)}</TCell>
              </TRow>
            );
          })}
        </tbody>
      </Table>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{Number.isFinite(Number(data?.totalElements)) ? `${data.totalElements} produit(s)` : ""}</span>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={page <= 0 || loading} onClick={() => setPage((p) => p - 1)}>Précédent</Button>
          <Button variant="outline" size="sm" disabled={loading || page >= totalPages - 1} onClick={() => setPage((p) => p + 1)}>Suivant</Button>
        </div>
      </div>
    </Card>
  );
}
