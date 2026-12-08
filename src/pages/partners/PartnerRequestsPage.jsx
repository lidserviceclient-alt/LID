import { RefreshCw } from "lucide-react";
import Card from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Input from "../../components/ui/Input.jsx";
import { cn } from "../../utils/cn.js";
import usePartnersList from "./hooks/usePartnersList.js";
import usePartnerListParams from "./hooks/usePartnerListParams.js";
import PartnersTable, { PaginationBar } from "./components/PartnersTable.jsx";

/**
 * /partners/requests : file des dossiers soumis à vérifier (statut « En revue »), le plus ancien d'abord.
 * « Examiner » ouvre la fiche sur l'onglet Vérification (pièces, contrat, valider / refuser).
 */
export default function PartnerRequestsPage() {
  const { q, page, size, searchInput, setSearchInput, patchParams } = usePartnerListParams();
  const { data, loading, error, reload } = usePartnersList({ page, size, q, state: "UNDER_REVIEW", sort: "submitted" });
  const rows = Array.isArray(data?.content) ? data.content : [];
  const totalPages = Number.isFinite(Number(data?.totalPages)) ? Number(data.totalPages) : 0;

  return (
    <div className="space-y-4">
      <Card className="p-4 text-sm text-muted-foreground">
        Dossiers complets envoyés par les partenaires, du plus ancien au plus récent. Vérifiez les pièces (identité, RCCM,
        DFE) et le contrat, puis validez ou refusez depuis la fiche. Tant qu'un dossier n'est pas validé, la boutique et ses
        produits restent invisibles sur le site.
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <div className="w-full sm:w-80">
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Rechercher un dossier (nom, email, boutique)…"
            aria-label="Rechercher un dossier"
          />
        </div>
        <Button variant="outline" onClick={reload} disabled={loading}>
          <RefreshCw className={cn("mr-2 h-4 w-4", loading && "animate-spin")} />
          Actualiser
        </Button>
      </div>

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
          variant="requests"
          emptyMessage={q ? `Aucun dossier pour « ${q} ».` : "Aucun dossier en attente : tout est à jour."}
        />
        <PaginationBar page={page} totalPages={totalPages} totalElements={data?.totalElements} loading={loading} onPage={(p) => patchParams({ page: Math.max(0, p) })} />
      </Card>
    </div>
  );
}
