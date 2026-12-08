import { useCallback, useEffect, useRef, useState } from "react";
import { Pin, PinOff, RefreshCw } from "lucide-react";
import Card from "../../components/ui/Card.jsx";
import Badge from "../../components/ui/Badge.jsx";
import Button from "../../components/ui/Button.jsx";
import Input from "../../components/ui/Input.jsx";
import Label from "../../components/ui/Label.jsx";
import Select from "../../components/ui/Select.jsx";
import SectionHeader from "../../components/ui/SectionHeader.jsx";
import { Table, THead, TRow, TCell } from "../../components/ui/Table.jsx";
import { backofficeApi } from "../../services/api.js";
import PartnerPinPositionModal from "./components/PartnerPinPositionModal.jsx";
import { Link } from "react-router-dom";
import { displayOrderErrorMessage, partnerProfilePath } from "./partnersUtils.js";

const PAGE_SIZE_OPTIONS = [20, 50, 100];

const rowName = (row) => row.shopName || row.partnerName || row.email || row.partnerId;

/**
 * /partners/display-order : ordre dans lequel les boutiques apparaissent sur le site (page Boutiques). Par défaut, les
 * partenaires ayant le plus de commandes payées passent en premier ; l'équipe peut fixer (épingler) la position de
 * certains partenaires, les autres comblent les places libres. Le tableau reflète exactement l'ordre du site.
 */
export default function PartnerDisplayOrderPage() {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(50);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pinRow, setPinRow] = useState(null);
  const [busyId, setBusyId] = useState("");
  const [tick, setTick] = useState(0);
  const seqRef = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(q.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const controller = new AbortController();
    const seq = ++seqRef.current;
    setLoading(true);
    setError("");
    backofficeApi
      .partnerDisplayOrder({ page, size, q: query }, { signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted && seq === seqRef.current) setData(res);
      })
      .catch((err) => {
        if (controller.signal.aborted || seq !== seqRef.current) return;
        setData(null);
        setError(err?.message || "Impossible de charger l'ordre des partenaires.");
      })
      .finally(() => {
        if (!controller.signal.aborted && seq === seqRef.current) setLoading(false);
      });
    return () => controller.abort();
  }, [page, size, query, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);

  const savePin = async (row, position) => {
    await backofficeApi.pinPartnerDisplayPosition(row.partnerId, position);
    setPinRow(null);
    setNotice(`${rowName(row)} est désormais fixé en position ${position}.`);
    reload();
  };

  const unpin = async (row) => {
    setBusyId(row.partnerId);
    setError("");
    setNotice("");
    try {
      await backofficeApi.unpinPartnerDisplayPosition(row.partnerId);
      setNotice(`${rowName(row)} reprend sa place selon son nombre de commandes.`);
      reload();
    } catch (err) {
      setError(displayOrderErrorMessage(err));
    } finally {
      setBusyId("");
    }
  };

  const rows = Array.isArray(data?.content) ? data.content : [];
  const hiddenPinned = Array.isArray(data?.hiddenPinned) ? data.hiddenPinned : [];
  const totalPages = Number(data?.totalPages) || 0;
  const totalElements = Number(data?.totalElements) || 0;
  const visibleCount = Number(data?.visibleCount) || 0;
  const maxPosition = Number(data?.maxPosition) || 999;

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Ordre d'affichage"
        titleClassName="text-xl"
        subtitle="Ordre des boutiques sur le site. Par défaut : les partenaires avec le plus de commandes payées en premier. Fixez une position pour mettre un partenaire en avant."
        rightSlot={
          <Button variant="outline" size="sm" onClick={reload} disabled={loading}>
            <RefreshCw className="mr-2 h-4 w-4" />
            {loading ? "Chargement..." : "Actualiser"}
          </Button>
        }
      />

      <Card className="space-y-2 p-4 text-sm text-muted-foreground">
        <p>
          <span className="font-semibold text-foreground">Comment l'ordre est calculé : </span>
          un partenaire à position fixée occupe toujours cette place ; les autres remplissent les places libres, du plus grand
          nombre de commandes payées au plus petit (à égalité, le plus ancien partenaire d'abord).
        </p>
        <p>
          Seuls les partenaires validés et non bloqués apparaissent sur le site. Une position supérieure au nombre de boutiques
          visibles place le partenaire en fin de liste.
        </p>
      </Card>

      {notice ? (
        <div role="status" className="rounded-lg border border-border bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700">{notice}</div>
      ) : null}
      {error ? <div role="alert" className="rounded-lg border border-border bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</div> : null}

      {hiddenPinned.length > 0 ? (
        <Card className="space-y-3 p-4">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Positions réservées par des partenaires masqués</h3>
            <p className="text-xs text-muted-foreground">
              Ces partenaires ont une position fixée mais n'apparaissent pas sur le site (non validés ou bloqués). Leur position
              reste réservée : retirez-la pour la libérer.
            </p>
          </div>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {hiddenPinned.map((row) => (
              <li key={`hidden-${row.partnerId}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0">
                  <Link to={partnerProfilePath(row.partnerId, "status")} className="block truncate font-semibold text-foreground hover:text-primary hover:underline">
                    {rowName(row)}
                  </Link>
                  <div className="text-xs text-muted-foreground">
                    Position {row.pinnedPosition} · {row.blocked ? "bloqué" : "non validé"}
                  </div>
                </div>
                <Button variant="outline" size="sm" disabled={busyId === row.partnerId} onClick={() => unpin(row)}>
                  <PinOff className="mr-2 h-4 w-4" />
                  Retirer la position
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card className="space-y-3 p-4">
        <div className="grid gap-3 sm:grid-cols-12">
          <div className="space-y-1 sm:col-span-6">
            <Label htmlFor="display-order-search">Rechercher un partenaire</Label>
            <Input
              id="display-order-search"
              placeholder="Boutique, nom ou e-mail"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <div className="flex items-end text-xs text-muted-foreground sm:col-span-6">
            {visibleCount} boutique(s) visible(s) sur le site{query ? " · la recherche filtre la liste sans changer les rangs" : ""}.
          </div>
        </div>

        <Table>
          <THead>
            <TRow>
              <TCell className="w-20">Rang</TCell>
              <TCell>Partenaire</TCell>
              <TCell className="text-right">Commandes payées</TCell>
              <TCell>Position</TCell>
              <TCell className="text-right">Action</TCell>
            </TRow>
          </THead>
          <tbody>
            {rows.length === 0 ? (
              <TRow>
                <TCell colSpan={5} className="text-center text-sm text-muted-foreground">
                  {loading ? "Chargement..." : query ? "Aucun partenaire visible ne correspond à cette recherche." : "Aucun partenaire visible sur le site."}
                </TCell>
              </TRow>
            ) : (
              rows.map((row) => {
                const overflow = row.pinned && row.pinnedPosition !== row.position;
                return (
                  <TRow key={row.partnerId}>
                    <TCell className="font-semibold text-foreground">{row.position}</TCell>
                    <TCell>
                      <div className="max-w-[22rem] truncate font-semibold text-foreground">{rowName(row)}</div>
                      <div className="max-w-[22rem] truncate text-xs text-muted-foreground">
                        {[row.shopName ? row.partnerName : null, row.email, row.city].filter(Boolean).join(" · ") || "-"}
                      </div>
                    </TCell>
                    <TCell className="text-right tabular-nums">{row.orderCount}</TCell>
                    <TCell>
                      {row.pinned ? (
                        <div className="space-y-1">
                          <Badge variant="warning" label={`Fixé · n° ${row.pinnedPosition}`} />
                          {overflow ? (
                            <div className="text-xs text-muted-foreground">Placé en fin de liste (pas assez de boutiques).</div>
                          ) : null}
                        </div>
                      ) : (
                        <Badge variant="neutral" label="Automatique" />
                      )}
                    </TCell>
                    <TCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button variant="outline" size="sm" onClick={() => { setNotice(""); setPinRow(row); }}>
                          <Pin className="mr-2 h-4 w-4" />
                          {row.pinned ? "Modifier" : "Fixer"}
                        </Button>
                        {row.pinned ? (
                          <Button variant="outline" size="sm" disabled={busyId === row.partnerId} onClick={() => unpin(row)}>
                            <PinOff className="mr-2 h-4 w-4" />
                            Désépingler
                          </Button>
                        ) : null}
                      </div>
                    </TCell>
                  </TRow>
                );
              })
            )}
          </tbody>
        </Table>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            Page {page + 1} / {Math.max(totalPages, 1)} · {totalElements} partenaire(s)
          </span>
          <div className="flex items-center gap-2">
            <div className="w-28">
              <Select
                value={`${size}`}
                onChange={(e) => {
                  setSize(Number(e.target.value));
                  setPage(0);
                }}
                options={PAGE_SIZE_OPTIONS.map((n) => ({ value: `${n}`, label: `${n} / page` }))}
                aria-label="Taille de page"
              />
            </div>
            <Button variant="outline" size="sm" disabled={page <= 0 || loading} onClick={() => setPage((p) => p - 1)}>
              Précédent
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={loading || totalPages === 0 || page >= totalPages - 1}
              onClick={() => setPage((p) => p + 1)}
            >
              Suivant
            </Button>
          </div>
        </div>
      </Card>

      <PartnerPinPositionModal
        row={pinRow}
        maxPosition={maxPosition}
        visibleCount={visibleCount}
        onClose={() => setPinRow(null)}
        onSave={savePin}
      />
    </div>
  );
}
