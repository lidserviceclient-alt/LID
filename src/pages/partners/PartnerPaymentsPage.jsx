import { useCallback, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, RefreshCw } from "lucide-react";
import Card from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Input from "../../components/ui/Input.jsx";
import Label from "../../components/ui/Label.jsx";
import Select from "../../components/ui/Select.jsx";
import SectionHeader from "../../components/ui/SectionHeader.jsx";
import { backofficeApi } from "../../services/api.js";
import PartnerPicker from "./components/PartnerPicker.jsx";
import PartnerPaymentsSummary from "./components/PartnerPaymentsSummary.jsx";
import PartnerPaymentsTable from "./components/PartnerPaymentsTable.jsx";
import PartnerPaymentModal from "./components/PartnerPaymentModal.jsx";
import PartnerPaymentSettingsPanel from "./components/PartnerPaymentSettingsPanel.jsx";
import usePartnerPayments from "./hooks/usePartnerPayments.js";
import { partnerDisplayName } from "./partnersUtils.js";

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const STATUS_FILTERS = [
  { value: "ALL", label: "Tous les statuts" },
  { value: "PENDING", label: "En attente (fenêtre / programmé)" },
  { value: "FAILED", label: "En échec" },
  { value: "PAID", label: "Versés" },
  { value: "CANCELLED", label: "Annulés" },
  { value: "AWAITING_DELIVERY", label: "En attente de livraison" },
  { value: "RETURN_ADJUSTED", label: "Bloqués (retour)" }
];

const download = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

/**
 * /partners/payments : reversements de TOUS les partenaires (tableau paginé côté serveur, indicateurs agrégés,
 * export CSV). Filtres portés par l'URL (?partnerId=&fromDate=&toDate=&status=&page=&size=) donc partageables ; filtrer
 * sur un partenaire affiche en plus sa fiche (identité + paramètres de reversement). Les actions de paiement (manuel,
 * direct, programmé, annulation) s'ouvrent depuis chaque ligne.
 */
export default function PartnerPaymentsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const partnerId = searchParams.get("partnerId") || "";
  const fromDate = DATE_RE.test(searchParams.get("fromDate") || "") ? searchParams.get("fromDate") : "";
  const toDate = DATE_RE.test(searchParams.get("toDate") || "") ? searchParams.get("toDate") : "";
  const status = STATUS_FILTERS.some((o) => o.value === searchParams.get("status")) ? searchParams.get("status") : "ALL";
  const page = Math.max(0, Number.parseInt(searchParams.get("page") || "0", 10) || 0);
  const sizeParam = Number.parseInt(searchParams.get("size") || "20", 10);
  const size = PAGE_SIZE_OPTIONS.includes(sizeParam) ? sizeParam : 20;

  const { data, loading, error, reload } = usePartnerPayments({ partnerId, fromDate, toDate, status, page, size });
  const [modalTransaction, setModalTransaction] = useState(null);
  const [partnerInfo, setPartnerInfo] = useState(null);
  const [pickedLabel, setPickedLabel] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  const patchParams = useCallback((patch) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      Object.entries(patch).forEach(([key, value]) => {
        if (value === "" || value === null || value === undefined || value === "ALL" || (key === "page" && Number(value) === 0)) next.delete(key);
        else next.set(key, `${value}`);
      });
      return next;
    });
  }, [setSearchParams]);

  const setFilter = (patch) => patchParams({ ...patch, page: 0 });
  const selectPartner = (id, partner) => {
    setPickedLabel(partner ? partnerDisplayName(partner) : "");
    setPartnerInfo(null);
    setFilter({ partnerId: id });
  };

  const rows = Array.isArray(data?.content) ? data.content : [];
  const totalPages = Number.isFinite(Number(data?.totalPages)) ? Number(data.totalPages) : 0;
  const totalElements = Number.isFinite(Number(data?.totalElements)) ? Number(data.totalElements) : 0;
  const partnerLabel = partnerInfo ? partnerDisplayName(partnerInfo) : pickedLabel || rows[0]?.partnerName || "";
  const invalidPeriod = Boolean(fromDate && toDate && fromDate > toDate);
  const hasFilters = Boolean(partnerId || fromDate || toDate || status !== "ALL");

  const exportCsv = async () => {
    setExporting(true);
    setExportError("");
    try {
      const blob = await backofficeApi.partnerPaymentsExportCsv({ partnerId, fromDate, toDate, status });
      download(blob, `paiements-partenaires-${new Date().toISOString().slice(0, 10)}.csv`);
    } catch (err) {
      setExportError(err?.message || "Impossible d'exporter les paiements.");
    } finally {
      setExporting(false);
    }
  };

  const afterAction = async () => {
    setModalTransaction(null);
    reload();
  };

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Paiements partenaires"
        titleClassName="text-xl"
        subtitle={
          partnerId
            ? `Ledger et transactions de ${partnerLabel || "ce partenaire"}.`
            : "Reversements de tous les partenaires. Filtrez sur un partenaire pour ouvrir son ledger et ses paramètres de paiement."
        }
        rightSlot={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={reload} disabled={loading}>
              <RefreshCw className="mr-2 h-4 w-4" />
              {loading ? "Chargement..." : "Actualiser"}
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={exporting || loading || totalElements === 0 || invalidPeriod}>
              <Download className="mr-2 h-4 w-4" />
              {exporting ? "Export..." : "Export CSV"}
            </Button>
          </div>
        }
      />

      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="space-y-1 lg:col-span-4">
            <Label>Partenaire</Label>
            <PartnerPicker value={partnerId} selectedLabel={partnerLabel} onChange={selectPartner} />
          </div>
          <div className="space-y-1 lg:col-span-2">
            <Label htmlFor="payments-from">Commande du</Label>
            <Input id="payments-from" type="date" value={fromDate} max={toDate || undefined} onChange={(e) => setFilter({ fromDate: e.target.value })} />
          </div>
          <div className="space-y-1 lg:col-span-2">
            <Label htmlFor="payments-to">au</Label>
            <Input id="payments-to" type="date" value={toDate} min={fromDate || undefined} onChange={(e) => setFilter({ toDate: e.target.value })} />
          </div>
          <div className="space-y-1 lg:col-span-3">
            <Label htmlFor="payments-status">Statut</Label>
            <Select id="payments-status" value={status} onChange={(e) => setFilter({ status: e.target.value })} options={STATUS_FILTERS} />
          </div>
          <div className="flex items-end lg:col-span-1">
            <Button
              variant="outline"
              className="w-full"
              disabled={!hasFilters}
              onClick={() => {
                setPickedLabel("");
                setPartnerInfo(null);
                setSearchParams(new URLSearchParams());
              }}
            >
              Réinitialiser
            </Button>
          </div>
        </div>
        {invalidPeriod ? (
          <div role="alert" className="mt-3 text-sm text-destructive">La date de début doit précéder la date de fin.</div>
        ) : null}
      </Card>

      <PartnerPaymentsSummary summary={data?.summary} loading={loading} />

      {partnerId ? (
        <Card className="p-4">
          <PartnerPaymentSettingsPanel partnerId={partnerId} onSaved={reload} onPartnerLoaded={setPartnerInfo} />
        </Card>
      ) : null}

      {error ? <div role="alert" className="rounded-lg border border-border bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</div> : null}
      {exportError ? <div role="alert" className="rounded-lg border border-border bg-destructive/10 px-4 py-3 text-sm text-destructive">{exportError}</div> : null}

      <Card className="space-y-3 p-4">
        <PartnerPaymentsTable
          rows={rows}
          loading={loading}
          showPartner={!partnerId}
          onManage={setModalTransaction}
          onOpenPartner={(row) => {
            setPickedLabel(row.partnerName || "");
            setPartnerInfo(null);
            setFilter({ partnerId: row.partnerId });
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            Page {page + 1} / {Math.max(totalPages, 1)} · {totalElements} ligne(s)
          </span>
          <div className="flex items-center gap-2">
            <div className="w-28">
              <Select
                value={`${size}`}
                onChange={(e) => setFilter({ size: e.target.value === "20" ? "" : e.target.value })}
                options={PAGE_SIZE_OPTIONS.map((n) => ({ value: `${n}`, label: `${n} / page` }))}
                aria-label="Taille de page"
              />
            </div>
            <Button variant="outline" size="sm" disabled={page <= 0 || loading} onClick={() => patchParams({ page: page - 1 })}>
              Précédent
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={loading || totalPages === 0 || page >= totalPages - 1}
              onClick={() => patchParams({ page: page + 1 })}
            >
              Suivant
            </Button>
          </div>
        </div>
      </Card>

      <PartnerPaymentModal transaction={modalTransaction} onClose={() => setModalTransaction(null)} onDone={afterAction} />
    </div>
  );
}
