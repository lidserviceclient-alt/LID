import { formatMoney } from "../partnersUtils.js";

const CARDS = [
  { key: "totalDueAmount", label: "Total à verser", hint: "Versé + en attente + en échec", countKey: "transactionCount", countLabel: "ligne(s)" },
  { key: "paidAmount", label: "Déjà versé", hint: "Montants réellement virés", countKey: "paidCount", countLabel: "versement(s)", tone: "text-emerald-700" },
  { key: "pendingAmount", label: "En attente", hint: "Fenêtre de retour ou paiement programmé", countKey: "pendingCount", countLabel: "ligne(s)", tone: "text-amber-700" },
  { key: "failedAmount", label: "En échec", hint: "Versements à relancer", countKey: "failedCount", countLabel: "ligne(s)", tone: "text-destructive" }
];

/** Indicateurs agrégés sur TOUTES les lignes correspondant aux filtres (pas seulement la page affichée). */
export default function PartnerPaymentsSummary({ summary, loading }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy={loading} data-testid="payments-summary">
      {CARDS.map((card) => (
        <div key={card.key} className="min-w-0 rounded-xl border border-border bg-muted/20 p-3" title={card.hint}>
          <div className="text-xs text-muted-foreground">{card.label}</div>
          <div className={`mt-1 truncate text-lg font-bold ${card.tone || "text-foreground"}`}>
            {summary ? formatMoney(summary[card.key]) : "-"}
          </div>
          <div className="text-xs text-muted-foreground">
            {summary ? `${summary[card.countKey] ?? 0} ${card.countLabel}` : loading ? "Chargement…" : " "}
          </div>
        </div>
      ))}
    </div>
  );
}
