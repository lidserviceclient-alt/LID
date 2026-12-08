import { Link, useNavigate } from "react-router-dom";
import { Ban, ChevronRight } from "lucide-react";
import Badge from "../../../components/ui/Badge.jsx";
import Button from "../../../components/ui/Button.jsx";
import { Table, THead, TRow, TCell } from "../../../components/ui/Table.jsx";
import { LogisticsModeBadge } from "../../../components/logistics/LogisticsMode.jsx";
import {
  daysAgoLabel,
  formatDate,
  formatShortDate,
  partnerDisplayName,
  partnerProfilePath,
  registrationStepLabel,
  stateUi
} from "../partnersUtils.js";

// Valeur tronquée (une ligne) avec le texte complet en infobulle. La fiche affiche tout.
function Truncated({ value, className = "", maxWidth = "max-w-[14rem]" }) {
  const text = value || "-";
  return (
    <div className={`${maxWidth} min-w-0 truncate ${className}`} title={text}>
      {text}
    </div>
  );
}

function StateCell({ row }) {
  const ui = stateUi(row?.state);
  const step = registrationStepLabel(row?.registrationStatus);
  return (
    <div className="flex max-w-[16rem] flex-wrap items-center gap-1">
      <span title={row?.blocked && row?.blockedReason ? `Motif : ${row.blockedReason}` : undefined}>
        <Badge label={ui.label} variant={ui.variant} />
      </span>
      {step ? <span className="text-xs text-muted-foreground">{step}</span> : null}
      {row?.verifiedWithOverride ? (
        <span title="Validé avec dérogation (dossier incomplet) : ouvrez la fiche pour le motif, l'auteur et la date" data-testid="override-badge-row">
          <Badge label="Validé avec dérogation" variant="warning" />
        </span>
      ) : null}
      <LogisticsModeBadge mode={row?.logisticsMode} />
    </div>
  );
}

/**
 * Tableau de partenaires (liste et file des demandes). `variant="requests"` : colonne « Soumis le » et dossier.
 * Une ligne mène à la fiche /partners/:id.
 */
export default function PartnersTable({ rows, loading, emptyMessage, variant = "list", onOpenPayments }) {
  const navigate = useNavigate();
  const isRequests = variant === "requests";
  const colSpan = isRequests ? 5 : 7;
  return (
    <Table>
      <THead>
        <TRow>
          <TCell>Boutique</TCell>
          <TCell>Contact</TCell>
          <TCell>{isRequests ? "Dossier" : "Statut"}</TCell>
          {isRequests ? <TCell>Soumis le</TCell> : (
            <>
              <TCell className="text-right">Produits en ligne</TCell>
              <TCell className="text-right">Commandes payées</TCell>
              <TCell>Inscrit le</TCell>
            </>
          )}
          <TCell className="text-right">Actions</TCell>
        </TRow>
      </THead>
      <tbody>
        {rows.length === 0 ? (
          <TRow>
            <TCell colSpan={colSpan} className="py-8 text-center text-sm text-muted-foreground">
              {loading ? "Chargement…" : emptyMessage}
            </TCell>
          </TRow>
        ) : null}
        {rows.map((row) => {
          const fullName = `${row?.firstName || ""} ${row?.lastName || ""}`.trim();
          return (
            <TRow key={row.partnerId} className={row?.blocked ? "bg-destructive/5" : undefined}>
              <TCell>
                <Link to={partnerProfilePath(row.partnerId, isRequests ? "verification" : undefined)} className="group block max-w-[16rem] space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    {row?.blocked ? <Ban className="h-3.5 w-3.5 shrink-0 text-destructive" aria-label="Bloqué" /> : null}
                    <Truncated value={row?.shopName || partnerDisplayName(row)} className="font-semibold text-foreground group-hover:text-primary group-hover:underline" />
                  </div>
                  <Truncated value={fullName || "-"} className="text-xs text-muted-foreground" />
                  {row?.mainCategoryName ? <Truncated value={row.mainCategoryName} className="text-xs text-muted-foreground" /> : null}
                </Link>
              </TCell>
              <TCell>
                <div className="max-w-[14rem] space-y-0.5">
                  <Truncated value={row?.email} className="text-sm text-foreground" />
                  <Truncated value={row?.phoneNumber} className="text-xs text-muted-foreground" />
                </div>
              </TCell>
              <TCell>
                {isRequests ? (
                  <div className="flex max-w-[16rem] flex-wrap gap-1">
                    {row?.dfeMissing ? <Badge label="DFE manquante" variant="warning" /> : <Badge label="DFE fournie" variant="success" />}
                    {row?.contractUpToDate ? <Badge label="Contrat accepté" variant="success" /> : <Badge label="Contrat à accepter" variant="warning" />}
                  </div>
                ) : (
                  <StateCell row={row} />
                )}
              </TCell>
              {isRequests ? (
                <TCell className="text-sm">
                  <div>{formatShortDate(row?.registrationSubmittedAt || row?.updatedAt)}</div>
                  <div className="text-xs text-muted-foreground">{daysAgoLabel(row?.registrationSubmittedAt || row?.updatedAt)}</div>
                </TCell>
              ) : (
                <>
                  <TCell className="text-right tabular-nums">{row?.activeProductCount ?? 0}</TCell>
                  <TCell className="text-right tabular-nums">{row?.paidOrderCount ?? 0}</TCell>
                  <TCell className="text-xs text-muted-foreground" title={formatDate(row?.createdAt)}>{formatShortDate(row?.createdAt)}</TCell>
                </>
              )}
              <TCell className="text-right">
                <div className="flex justify-end gap-2">
                  {!isRequests && onOpenPayments ? (
                    <Button variant="outline" size="sm" onClick={() => onOpenPayments(row)}>
                      Paiements
                    </Button>
                  ) : null}
                  <Button
                    variant={isRequests ? "primary" : "outline"}
                    size="sm"
                    onClick={() => navigate(partnerProfilePath(row.partnerId, isRequests ? "verification" : undefined))}
                  >
                    {isRequests ? "Examiner" : "Fiche"}
                    <ChevronRight className="ml-1 h-4 w-4" />
                  </Button>
                </div>
              </TCell>
            </TRow>
          );
        })}
      </tbody>
    </Table>
  );
}

export function PaginationBar({ page, totalPages, totalElements, loading, onPage }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3">
      <div className="text-xs text-muted-foreground">
        {Number.isFinite(Number(totalElements)) ? `${totalElements} partenaire(s) · ` : ""}Page {page + 1} / {Math.max(totalPages, 1)}
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={page <= 0 || loading} onClick={() => onPage(page - 1)}>
          Précédent
        </Button>
        <Button variant="outline" size="sm" disabled={loading || totalPages === 0 || page >= totalPages - 1} onClick={() => onPage(page + 1)}>
          Suivant
        </Button>
      </div>
    </div>
  );
}
