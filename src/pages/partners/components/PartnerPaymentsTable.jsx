import { Wallet } from "lucide-react";
import Badge from "../../../components/ui/Badge.jsx";
import Button from "../../../components/ui/Button.jsx";
import { Table, THead, TRow, TCell } from "../../../components/ui/Table.jsx";
import {
  collectionFee,
  commissionTtc,
  computePartnerPayoutAmount,
  formatDate,
  formatMoney,
  orderLabel,
  payoutUi,
  vatPercentLabel
} from "../partnersUtils.js";

/**
 * Lignes de reversement (même colonnes que l'ancien tableau d'un partenaire) + colonne Partenaire.
 * `showPartner` masque la colonne quand la liste est déjà filtrée sur un partenaire.
 */
export default function PartnerPaymentsTable({ rows, loading, showPartner, onManage, onOpenPartner }) {
  const columns = (showPartner ? 1 : 0) + 14;
  return (
    <Table>
      <THead>
        <TRow>
          {showPartner ? <TCell>Partenaire</TCell> : null}
          <TCell>Commande</TCell>
          <TCell>Date commande</TCell>
          <TCell>Paiement prévu</TCell>
          <TCell>Montant commande</TCell>
          <TCell>Montant article</TCell>
          <TCell title="Frais de ramassage partenaire → entrepôt (option B), déduits du reversement. La livraison payée par le client n'est jamais déduite.">Ramassage (opt. B)</TCell>
          <TCell>Retour</TCell>
          <TCell>Commission LID HT</TCell>
          <TCell>TVA sur commission ({vatPercentLabel(rows[0])})</TCell>
          <TCell>Commission TTC</TCell>
          <TCell>Frais paiement (partenaire / LID)</TCell>
          <TCell>À verser</TCell>
          <TCell>Statut</TCell>
          <TCell className="text-right">Action</TCell>
        </TRow>
      </THead>
      <tbody>
        {rows.length === 0 ? (
          <TRow>
            <TCell colSpan={columns} className="text-center text-sm text-muted-foreground">
              {loading ? "Chargement..." : "Aucune transaction ne correspond à ces filtres."}
            </TCell>
          </TRow>
        ) : (
          rows.map((row) => {
            const payout = payoutUi(row.payoutStatus);
            return (
              <TRow key={`ledger-${row.id}`}>
                {showPartner ? (
                  <TCell>
                    <button
                      type="button"
                      className="max-w-[12rem] truncate text-left font-semibold text-primary underline-offset-2 hover:underline"
                      title={`Ouvrir le ledger de ${row.partnerName || row.partnerId}`}
                      onClick={() => onOpenPartner(row)}
                    >
                      {row.partnerName || row.partnerId || "-"}
                    </button>
                  </TCell>
                ) : null}
                <TCell>{orderLabel(row)}</TCell>
                <TCell>{formatDate(row.orderCreatedAt)}</TCell>
                <TCell>{formatDate(row.scheduledAt || row.eligibleAt)}</TCell>
                <TCell>{formatMoney(row.orderAmount)}</TCell>
                <TCell>{formatMoney(row.grossAmount)}</TCell>
                <TCell>{formatMoney(collectionFee(row))}</TCell>
                <TCell>{formatMoney(row.returnCostAllocation)}</TCell>
                <TCell>{formatMoney(row.marginAmount)}</TCell>
                <TCell>{formatMoney(row.commissionVatAmount)}</TCell>
                <TCell>{formatMoney(commissionTtc(row))}</TCell>
                <TCell>
                  {formatMoney(row.paymentFeeAmount)} / {formatMoney(row.paymentFeeBorneByPlatformAmount)}
                </TCell>
                <TCell className="font-semibold text-foreground">{formatMoney(computePartnerPayoutAmount(row))}</TCell>
                <TCell>
                  <Badge label={payout.label} variant={payout.variant} />
                  {row.payoutError && `${row.payoutStatus || ""}`.toUpperCase().includes("FAILED") ? (
                    <button
                      type="button"
                      className="mt-1 block text-left text-xs text-destructive underline-offset-2 hover:underline"
                      title={row.payoutError}
                      onClick={() => onManage(row)}
                    >
                      Voir le motif et corriger
                    </button>
                  ) : null}
                </TCell>
                <TCell className="text-right">
                  <Button variant="outline" size="sm" onClick={() => onManage(row)}>
                    <Wallet className="mr-2 h-4 w-4" />
                    Gérer
                  </Button>
                </TCell>
              </TRow>
            );
          })
        )}
      </tbody>
    </Table>
  );
}
