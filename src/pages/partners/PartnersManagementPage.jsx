import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import Card from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Input from "../../components/ui/Input.jsx";
import Select from "../../components/ui/Select.jsx";
import { cn } from "../../utils/cn.js";
import usePartnersList from "./hooks/usePartnersList.js";
import usePartnerListParams, { PAGE_SIZE_OPTIONS } from "./hooks/usePartnerListParams.js";
import PartnersTable, { PaginationBar } from "./components/PartnersTable.jsx";
import { PARTNER_PAYMENTS_PATH } from "./sections.js";
import { STATE_TABS, STATE_VALUES, legacyStatusToState } from "./partnersUtils.js";

const EMPTY_MESSAGES = {
  "": "Aucun partenaire ne correspond à cette recherche.",
  VERIFIED: "Aucun partenaire validé ne correspond à cette recherche.",
  UNDER_REVIEW: "Aucun dossier à vérifier.",
  IN_PROGRESS: "Aucune inscription en cours.",
  REJECTED: "Aucun partenaire refusé.",
  BLOCKED: "Aucun partenaire bloqué."
};

/**
 * /partners : annuaire des partenaires. Onglets par état (avec compteurs), recherche (nom, email, téléphone, boutique),
 * pagination côté serveur ; chaque ligne ouvre la fiche /partners/:id. Filtres portés par l'URL (?state=&q=&page=&size=).
 * Compatibilité : l'ancien ?status=<statut d'inscription> est converti en ?state=.
 */
export default function PartnersManagementPage() {
  const navigate = useNavigate();
  const { searchParams, q, page, size, searchInput, setSearchInput, patchParams } = usePartnerListParams();
  const stateParam = (searchParams.get("state") || "").toUpperCase();
  const state = STATE_VALUES.includes(stateParam) ? stateParam : "";
  const legacyStatus = searchParams.get("status");

  // Anciens liens /partners?status=UNDER_REVIEW… : converti une fois, sans entrée d'historique.
  useEffect(() => {
    if (legacyStatus === null) return;
    patchParams({ status: "", state: legacyStatusToState(legacyStatus), page: 0 });
  }, [legacyStatus, patchParams]);

  const { data, counts, loading, error, reload } = usePartnersList({ page, size, q, state, withCounts: true });
  const rows = Array.isArray(data?.content) ? data.content : [];
  const totalPages = Number.isFinite(Number(data?.totalPages)) ? Number(data.totalPages) : 0;

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Filtrer par état" className="flex flex-wrap gap-2">
        {STATE_TABS.map((tab) => {
          const active = tab.value === state;
          const count = counts?.[tab.countKey];
          return (
            <button
              key={tab.value || "all"}
              type="button"
              role="tab"
              aria-selected={active}
              title={tab.hint}
              onClick={() => patchParams({ state: tab.value, page: 0 })}
              className={cn(
                "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active ? "border-primary bg-primary/10 font-semibold text-primary" : "border-border bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                tab.value === "BLOCKED" && !active && count > 0 && "border-destructive/40 text-destructive"
              )}
            >
              {tab.label}
              <span className={cn("rounded-full px-2 py-0.5 text-[11px] tabular-nums", active ? "bg-primary/15" : "bg-muted")}>
                {Number.isFinite(Number(count)) ? count : "…"}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="w-full sm:w-80">
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Rechercher (nom, email, téléphone, boutique)…"
            aria-label="Rechercher un partenaire"
          />
        </div>
        <div className="w-28">
          <Select
            value={`${size}`}
            onChange={(e) => patchParams({ size: Number(e.target.value), page: 0 })}
            options={PAGE_SIZE_OPTIONS.map((n) => ({ value: `${n}`, label: `${n} / page` }))}
            aria-label="Taille de page"
          />
        </div>
        <Button variant="outline" onClick={reload} disabled={loading}>
          <RefreshCw className={cn("mr-2 h-4 w-4", loading && "animate-spin")} />
          Actualiser
        </Button>
      </div>

      {state === "BLOCKED" ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-foreground">
          Un partenaire bloqué n'apparaît plus sur le site (boutique, produits, recherche) et ne peut plus se connecter. Ses
          produits ne sont pas modifiés : le déblocage, depuis sa fiche, rétablit tout à l'identique.
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={reload}>Réessayer</Button>
        </div>
      ) : null}

      <Card>
        <PartnersTable
          rows={rows}
          loading={loading}
          emptyMessage={q ? `Aucun résultat pour « ${q} ».` : EMPTY_MESSAGES[state]}
          onOpenPayments={(row) => navigate(`${PARTNER_PAYMENTS_PATH}?partnerId=${encodeURIComponent(row.partnerId)}`)}
        />
        <PaginationBar page={page} totalPages={totalPages} totalElements={data?.totalElements} loading={loading} onPage={(p) => patchParams({ page: Math.max(0, p) })} />
      </Card>
    </div>
  );
}
