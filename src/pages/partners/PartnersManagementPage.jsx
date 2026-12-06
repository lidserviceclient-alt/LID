import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Eye } from "lucide-react";
import Card from "../../components/ui/Card.jsx";
import Badge from "../../components/ui/Badge.jsx";
import Button from "../../components/ui/Button.jsx";
import Input from "../../components/ui/Input.jsx";
import Select from "../../components/ui/Select.jsx";
import { Table, THead, TRow, TCell } from "../../components/ui/Table.jsx";
import { backofficeApi } from "../../services/api.js";
import useDebouncedValue from "../../hooks/useDebouncedValue.js";
import { LogisticsModeBadge } from "../../components/logistics/LogisticsMode.jsx";
import PartnerDetailModal from "./components/PartnerDetailModal.jsx";
import { PARTNER_PAYMENTS_PATH } from "./sections.js";
import { STATUS_OPTIONS, formatDate, statusUi } from "./partnersUtils.js";

// Cellule de liste : valeur tronquée (une ligne) avec le texte complet en infobulle. La fiche détaillée affiche tout.
function TruncatedCell({ value, className = "", maxWidth = "max-w-[14rem]" }) {
  const text = value || "-";
  return (
    <div className={`${maxWidth} min-w-0 truncate ${className}`} title={text}>
      {text}
    </div>
  );
}

const PAGE_SIZE_OPTIONS = [10, 20, 50];

/**
 * /partners : gestion des partenaires (liste, statut d'inscription, fiche de vérification).
 * Recherche, statut et page sont portés par l'URL (?q=&status=&page=&size=) : la vue est partageable.
 * La recherche s'applique seule après 300 ms de pause ; une réponse obsolète est annulée.
 */
export default function PartnersManagementPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const qParam = searchParams.get("q") || "";
  const status = STATUS_OPTIONS.some((o) => o.value === searchParams.get("status")) ? searchParams.get("status") : "ALL";
  const page = Math.max(0, Number.parseInt(searchParams.get("page") || "0", 10) || 0);
  const sizeParam = Number.parseInt(searchParams.get("size") || "20", 10);
  const size = PAGE_SIZE_OPTIONS.includes(sizeParam) ? sizeParam : 20;

  const [searchInput, setSearchInput] = useState(qParam);
  const debouncedSearch = useDebouncedValue(searchInput.trim(), 300);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState(null);
  const [detailPartnerId, setDetailPartnerId] = useState("");
  const [reloadTick, setReloadTick] = useState(0);
  const seqRef = useRef(0);
  const abortRef = useRef(null);
  const statusOptions = useMemo(() => STATUS_OPTIONS, []);

  const patchParams = useCallback((patch) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      Object.entries(patch).forEach(([key, value]) => {
        if (value === "" || value === null || value === undefined || value === "ALL" || (key === "page" && Number(value) === 0)) next.delete(key);
        else next.set(key, `${value}`);
      });
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  // La saisie (débouncée) met l'URL à jour et ramène en page 1.
  useEffect(() => {
    if (debouncedSearch !== qParam) patchParams({ q: debouncedSearch, page: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  // Navigation (retour arrière, lien partagé) : la saisie suit l'URL.
  useEffect(() => {
    setSearchInput((current) => (current.trim() === qParam ? current : qParam));
  }, [qParam]);

  useEffect(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;
    setLoading(true);
    setError("");
    backofficeApi
      .partners(page, size, status, qParam, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted || seq !== seqRef.current) return;
        setData(res);
      })
      .catch((err) => {
        if (controller.signal.aborted || seq !== seqRef.current) return;
        setError(err?.message || "Impossible de charger les partenaires.");
        setData(null);
      })
      .finally(() => {
        if (!controller.signal.aborted && seq === seqRef.current) setLoading(false);
      });
    return () => controller.abort();
  }, [page, size, status, qParam, reloadTick]);

  const reload = () => setReloadTick((n) => n + 1);
  const goToPage = (next) => patchParams({ page: Math.max(0, next) });

  const rows = Array.isArray(data?.content) ? data.content : [];
  const totalPages = Number.isFinite(Number(data?.totalPages)) ? Number(data.totalPages) : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-full sm:w-72">
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Rechercher (nom, email, boutique)…"
            aria-label="Rechercher un partenaire"
          />
        </div>
        <div className="w-full sm:w-44">
          <Select value={status} onChange={(e) => patchParams({ status: e.target.value, page: 0 })} options={statusOptions} aria-label="Filtrer par statut" />
        </div>
        <div className="w-24">
          <Select
            value={`${size}`}
            onChange={(e) => patchParams({ size: e.target.value === "20" ? "" : e.target.value, page: 0 })}
            options={PAGE_SIZE_OPTIONS.map((n) => ({ value: `${n}`, label: `${n} / page` }))}
            aria-label="Taille de page"
          />
        </div>
        <Button variant="outline" onClick={reload} disabled={loading}>
          {loading ? "Chargement..." : "Actualiser"}
        </Button>
      </div>

      {error ? (
        <div className="rounded-lg border border-border bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <Card>
        <Table>
          <THead>
            <TRow>
              <TCell>Partenaire</TCell>
              <TCell>Boutique</TCell>
              <TCell>Catégorie</TCell>
              <TCell>Statut</TCell>
              <TCell>Créé</TCell>
              <TCell className="text-right">Actions</TCell>
            </TRow>
          </THead>
          <tbody>
            {rows.length === 0 ? (
              <TRow>
                <TCell colSpan={6} className="text-center text-sm text-muted-foreground">
                  {loading ? "Chargement..." : "Aucun partenaire ne correspond à ces critères."}
                </TCell>
              </TRow>
            ) : null}
            {rows.map((row) => {
              const ui = statusUi(row?.registrationStatus);
              const fullName = `${row?.firstName || ""} ${row?.lastName || ""}`.trim() || "-";
              return (
                <TRow key={row.partnerId}>
                  <TCell>
                    <div className="max-w-[14rem] space-y-1">
                      <TruncatedCell value={fullName} className="font-semibold text-foreground" />
                      <TruncatedCell value={row?.email} className="text-xs text-muted-foreground" />
                    </div>
                  </TCell>
                  <TCell>
                    <div className="max-w-[14rem] space-y-1">
                      <TruncatedCell value={row?.shopName} className="font-semibold text-foreground" />
                      <TruncatedCell value={row?.phoneNumber} className="text-xs text-muted-foreground" />
                    </div>
                  </TCell>
                  <TCell>
                    <TruncatedCell value={row?.mainCategoryName} maxWidth="max-w-[10rem]" />
                  </TCell>
                  <TCell>
                    <div className="flex flex-wrap gap-1">
                      <Badge label={ui.label} variant={ui.variant} />
                      {row?.verifiedWithOverride ? (
                        <span title="Validé avec dérogation (dossier incomplet) : ouvrez la fiche pour le motif, l'auteur et la date" data-testid="override-badge-row">
                          <Badge label="Validé avec dérogation" variant="warning" />
                        </span>
                      ) : null}
                      <LogisticsModeBadge mode={row?.logisticsMode} />
                    </div>
                  </TCell>
                  <TCell className="text-xs text-muted-foreground">{formatDate(row?.createdAt)}</TCell>
                  <TCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => navigate(`${PARTNER_PAYMENTS_PATH}?partnerId=${encodeURIComponent(row.partnerId)}`)}>
                        Paiements
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setDetailPartnerId(row.partnerId)}>
                        <Eye className="mr-2 h-4 w-4" />
                        Voir
                      </Button>
                    </div>
                  </TCell>
                </TRow>
              );
            })}
          </tbody>
        </Table>

        <div className="flex items-center justify-between border-t border-border px-4 py-3">
          <div className="text-xs text-muted-foreground">
            Page {page + 1} / {Math.max(totalPages, 1)}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 0 || loading} onClick={() => goToPage(page - 1)}>
              Précédent
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={loading || totalPages === 0 || page >= totalPages - 1}
              onClick={() => goToPage(page + 1)}
            >
              Suivant
            </Button>
          </div>
        </div>
      </Card>

      <PartnerDetailModal partnerId={detailPartnerId} onClose={() => setDetailPartnerId("")} onChanged={reload} />
    </div>
  );
}
