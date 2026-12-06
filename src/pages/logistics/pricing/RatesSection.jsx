import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import Badge from "../../../components/ui/Badge.jsx";
import Button from "../../../components/ui/Button.jsx";
import Input from "../../../components/ui/Input.jsx";
import Select from "../../../components/ui/Select.jsx";
import useDebouncedValue from "../../../hooks/useDebouncedValue.js";
import SettingsCard from "../../settings/components/SettingsCard.jsx";
import SettingsField, { SettingsTextarea } from "../../settings/components/SettingsField.jsx";
import { backofficeApi } from "../../../services/api.js";
import { PricingSection } from "./PricingContext.jsx";
import { fmt, num, activeTiers, tierRange } from "./pricingUtils.js";

/** Grille par zone : 5 zones × tranches (la tranche « sur devis » n’a pas de prix), suppléments de poids. */
export function ZoneGridCard({ data, reload, onError, onSuccess }) {
  const zones = data.tariffZones || [];
  const tiers = activeTiers(data);
  const base = tiers[0];
  const [draft, setDraft] = useState({});
  const [saving, setSaving] = useState(false);
  const cellKey = (z, t) => `${z}|${t}`;
  const amountOf = (z, t) => z.amounts?.find((a) => a.tierCode === t.code);
  const dirty = Object.keys(draft);

  async function saveRates() {
    try {
      setSaving(true);
      const payload = dirty.map((k) => {
        const [zoneCode, tierCode] = k.split("|");
        return { zoneCode, tierCode, mode: "STANDARD", amount: num(draft[k]) };
      });
      if (payload.some((r) => base && r.tierCode === base.code && r.amount == null)) {
        onError("Le tarif de base d’une zone (première tranche) est obligatoire : sans lui, la zone serait traitée « hors zones ».");
        return;
      }
      const r = await backofficeApi.shippingPricingSaveRates(payload);
      setDraft({});
      onSuccess(`${r.imported} tarif(s) enregistré(s), ${r.deleted} remis par défaut${r.errors?.length ? ` · ${r.errors.length} erreur(s)` : ""}.`);
      await reload();
    } catch (err) {
      onError(err?.message || "Enregistrement impossible.");
    } finally {
      setSaving(false);
    }
  }
  async function saveSurcharge(t, v) {
    try {
      await backofficeApi.shippingPricingSaveTier(t.code, { ...t, surchargeAmount: num(v) ?? 0 });
      onSuccess(`Supplément « ${t.label} » enregistré.`);
      await reload();
    } catch (err) {
      onError(err?.message || "Enregistrement impossible.");
    }
  }
  return (
    <SettingsCard
      title="Tarifs de livraison par zone"
      description="Le client paie le tarif de SA zone pour chaque colis (un colis par vendeur), plus le supplément de poids du colis. Le rattachement des communes se règle dans « Zones & communes »."
    >
      {data.settings.activeStrategy !== "ZONE_WEIGHT" && data.settings.activeStrategy !== "ZONE_VOLUMETRIC" ? (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          La stratégie active est « {data.settings.activeStrategy} » : cette grille n’est pas utilisée pour la livraison client
          (elle reste utilisée pour les frais de collecte de l’option B). Activez « Zone et poids » dans la section « Stratégie ».
        </p>
      ) : null}
      {zones.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucune zone tarifaire (niveau TARIFF_ZONE) : créez-les via un import de grille (section « Import / Export »).</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1 pr-3">Zone</th>
                {tiers.map((t) => (
                  <th key={t.code} className="pr-2">{t.label}<div className="font-normal">{tierRange(t)}</div></th>
                ))}
                <th className="pr-2">Statut</th>
              </tr>
            </thead>
            <tbody>
              {zones.map((z) => {
                const baseAmount = amountOf(z, base || {});
                return (
                  <tr key={z.code} className="border-t border-border align-top">
                    <td className="py-2 pr-3">
                      <div className="font-medium whitespace-nowrap">{z.name}</div>
                      <div className="text-xs text-muted-foreground">{(z.communes || []).map((c) => c.name).join(", ") || "Aucune commune"}</div>
                    </td>
                    {tiers.map((t, i) => {
                      const a = amountOf(z, t);
                      const k = cellKey(z.code, t.code);
                      if (t.quoteOnRequest) {
                        return (
                          <td key={t.code} className="py-2 pr-2">
                            <Badge label="Sur devis" variant="outline" />
                          </td>
                        );
                      }
                      return (
                        <td key={t.code} className="py-2 pr-2">
                          <Input
                            aria-label={`${z.name} ${t.label}`}
                            className="h-8 w-24"
                            inputMode="decimal"
                            placeholder={a?.amount != null ? `${fmt(a.amount)}` : "—"}
                            value={draft[k] ?? (a?.explicit ? a.amount : "")}
                            onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))}
                          />
                          {i > 0 && !a?.explicit ? (
                            <div className="mt-0.5 text-[11px] text-muted-foreground">base + {fmt(t.surchargeAmount)}</div>
                          ) : null}
                        </td>
                      );
                    })}
                    <td className="py-2 pr-2">
                      {baseAmount?.statusNote ? (
                        <Badge label={baseAmount.statusNote} variant={baseAmount.statusNote.startsWith("Validé") ? "success" : "outline"} />
                      ) : baseAmount?.explicit ? (
                        <Badge label="Saisi dans le back-office" variant="outline" />
                      ) : null}
                    </td>
                  </tr>
                );
              })}
              <tr className="border-t border-border">
                <td className="py-2 pr-3 text-xs text-muted-foreground">Supplément de poids par colis (indicatif)</td>
                {tiers.map((t, i) => (
                  <td key={t.code} className="py-2 pr-2">
                    {t.quoteOnRequest ? <span className="text-xs text-muted-foreground">Sur devis</span> : (
                    <Input
                      aria-label={`Supplément ${t.label}`}
                      className="h-8 w-24"
                      inputMode="decimal"
                      defaultValue={t.surchargeAmount ?? 0}
                      disabled={i === 0}
                      title={i === 0 ? "Première tranche : tarif de base de la zone" : undefined}
                      onBlur={(e) => i > 0 && `${e.target.value}` !== `${t.surchargeAmount ?? 0}` && saveSurcharge(t, e.target.value)}
                    />
                    )}
                  </td>
                ))}
                <td />
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          Case vide = tarif de base de la zone + supplément de la tranche. Vider une case saisie la remet par défaut. {dirty.length} modification(s) non enregistrée(s).
        </span>
        <Button size="sm" onClick={saveRates} disabled={dirty.length === 0 || saving}>{saving ? "Enregistrement…" : "Enregistrer les tarifs"}</Button>
      </div>
    </SettingsCard>
  );
}

const LEVEL_LABEL = { COUNTRY: "Pays", REGION: "Ville", TARIFF_ZONE: "Zone tarifaire", COMMUNE: "Commune" };
const MAX_DEPTH = 6;
const kgText = (n) => Number(n).toLocaleString("fr-FR");
const fcfa = (n) => `${Number(n).toLocaleString("fr-FR")} F CFA`;
const normalizeText = (s) => `${s ?? ""}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** En-tête de tranche : « G1 · jusqu’à 1 kg », « G2 · 1 à 3 kg », « G5 · Plus de 10 kg · sur devis ». */
function tierHeading(t) {
  const min = Number(t.minKg ?? 0);
  if (t.quoteOnRequest) return `${t.code} · Plus de ${kgText(min)} kg · sur devis`;
  if (t.maxKg == null) return `${t.code} · plus de ${kgText(min)} kg`;
  if (min <= 0) return `${t.code} · jusqu’à ${kgText(t.maxKg)} kg`;
  return `${t.code} · ${kgText(min)} à ${kgText(t.maxKg)} kg`;
}

/** Arbre des zones d’après parentCode (pays > ville > zone tarifaire > commune), frères triés par ordre d’affichage. */
function buildZoneTree(zones) {
  const byCode = new Map(zones.map((z) => [z.code, z]));
  const kids = new Map();
  const roots = [];
  const bySort = (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || `${a.name}`.localeCompare(`${b.name}`, "fr");
  for (const z of zones) {
    if (z.parentCode && z.parentCode !== z.code && byCode.has(z.parentCode)) {
      kids.set(z.parentCode, [...(kids.get(z.parentCode) || []), z]);
    } else {
      roots.push(z);
    }
  }
  kids.forEach((list) => list.sort(bySort));
  roots.sort(bySort);
  return { byCode, kids, roots };
}

/**
 * Tarif effectif d’une zone pour une tranche, selon la même règle que le serveur (ShippingGridService) : tarif propre,
 * sinon base de la zone + supplément de la tranche, en remontant vers la zone parente.
 */
function effectiveRate(tree, rateMap, base, tier, zoneCode) {
  if (!base || !tier || tier.quoteOnRequest) return null;
  let current = tree.byCode.get(zoneCode);
  if (!current || current.active === false) return null;
  const seen = new Set();
  for (let depth = 0; current && depth < MAX_DEPTH && !seen.has(current.code); depth += 1) {
    seen.add(current.code);
    const own = rateMap.get(`${current.code}|${tier.code}`);
    if (own) return { amount: Number(own.amount), source: current, derived: false, indicative: !!own.indicative };
    const baseRate = base.code !== tier.code ? rateMap.get(`${current.code}|${base.code}`) : undefined;
    if (baseRate) {
      return { amount: Number(baseRate.amount) + Number(tier.surchargeAmount ?? 0), source: current, derived: true, indicative: !!baseRate.indicative };
    }
    current = current.parentCode ? tree.byCode.get(current.parentCode) : null;
  }
  return null;
}

/** Une case de la grille : valeur propre, valeur héritée (grisée) ou modification non enregistrée. */
function GridCell({ tier, draft, saved, effective, changed, invalid, onChange, onReset }) {
  const isOwn = !!saved;
  const shown = draft !== undefined ? draft : isOwn ? String(Number(saved.amount)) : "";
  const tone = changed ? "bg-amber-50 ring-1 ring-amber-300" : isOwn ? "bg-sky-50" : "";
  let caption;
  if (changed) {
    caption = <span className="text-amber-800">Modifié, non enregistré</span>;
  } else if (isOwn) {
    caption = <span className="text-sky-800">Propre à cette zone</span>;
  } else if (effective) {
    caption = (
      <span className="text-muted-foreground">
        hérité de {effective.source.name}{effective.derived ? " (base + supplément)" : ""}
      </span>
    );
  } else {
    caption = <span className="text-muted-foreground">Aucun tarif (hors zones)</span>;
  }
  const indicative = (isOwn ? saved.indicative : effective?.indicative) && !changed;
  return (
    <div className={`rounded-md p-1.5 ${tone}`} title={saved?.statusNote || undefined}>
      <div className="relative">
        <Input
          aria-label={`${tier.label} — montant`}
          aria-invalid={invalid || undefined}
          className={`h-8 w-32 pr-14 ${invalid ? "border-rose-400" : ""}`}
          inputMode="decimal"
          placeholder={effective ? kgText(effective.amount) : "—"}
          value={shown}
          onChange={(e) => onChange(e.target.value)}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">F CFA</span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] leading-4">
        {caption}
        {indicative ? <span className="rounded bg-slate-500/15 px-1 text-slate-700">indicatif</span> : null}
        {isOwn || changed ? (
          <button type="button" onClick={onReset} className="underline underline-offset-2 text-muted-foreground hover:text-foreground">
            Rétablir l’héritage
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** Grille complète : toutes les zones (pays, villes, communes, zones tarifaires) × tranches actives, tarifs STANDARD. */
export function FullGridCard({ data, reload, onError, onSuccess }) {
  const tiers = activeTiers(data);
  const base = tiers[0];
  const quoteTier = tiers.find((t) => t.quoteOnRequest);
  const [cell, setCell] = useState({});
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query.trim(), 300);
  const [onlyOwn, setOnlyOwn] = useState(false);
  const [toggled, setToggled] = useState({});

  const tree = useMemo(() => buildZoneTree(data.zones || []), [data.zones]);
  const rateMap = useMemo(() => {
    const m = new Map();
    for (const r of data.rates || []) if (r.mode === "STANDARD") m.set(`${r.zoneCode}|${r.tierCode}`, r);
    return m;
  }, [data.rates]);

  // Brouillon : chaque modification est comparée à la valeur enregistrée ; une case vidée = tarif à supprimer.
  const entries = Object.entries(cell).map(([k, raw]) => {
    const own = rateMap.get(k);
    return { k, raw, next: num(raw), prev: own ? Number(own.amount) : null };
  });
  const invalid = entries.filter((e) => Number.isNaN(e.next) || (e.next !== null && e.next < 0));
  const changes = entries.filter((e) => !Number.isNaN(e.next) && e.next !== e.prev);
  const changedKeys = new Set(changes.map((e) => e.k));
  const invalidKeys = new Set(invalid.map((e) => e.k));

  // Vue « après enregistrement » : sert à afficher la valeur réellement héritée, brouillon compris.
  const liveMap = new Map(rateMap);
  for (const e of entries) {
    if (Number.isNaN(e.next)) continue;
    if (e.next === null) liveMap.delete(e.k);
    else liveMap.set(e.k, { ...(rateMap.get(e.k) || {}), amount: e.next });
  }

  const orderedNodes = useMemo(() => {
    const out = [];
    const visit = (node, depth) => {
      out.push({ node, depth });
      for (const c of tree.kids.get(node.code) || []) visit(c, depth + 1);
    };
    tree.roots.forEach((r) => visit(r, 0));
    return out;
  }, [tree]);

  const filtering = debouncedQuery !== "" || onlyOwn;
  const keep = useMemo(() => {
    if (!filtering) return null;
    const q = normalizeText(debouncedQuery);
    const set = new Set();
    for (const z of data.zones || []) {
      const textOk = !q || normalizeText(z.name).includes(q);
      const ownOk = !onlyOwn || tiers.some((t) => rateMap.has(`${z.code}|${t.code}`));
      if (!textOk || !ownOk) continue;
      // Une zone retenue entraîne ses parents, pour garder la hiérarchie visible.
      let cur = z;
      for (let guard = 0; cur && guard < MAX_DEPTH && !set.has(cur.code); guard += 1) {
        set.add(cur.code);
        cur = cur.parentCode ? tree.byCode.get(cur.parentCode) : null;
      }
    }
    return set;
  }, [filtering, debouncedQuery, onlyOwn, data.zones, tiers, rateMap, tree]);

  const defaultOpen = (node) => node.level === "COUNTRY" || node.level === "REGION";
  const isOpen = (node) => (node.code in toggled ? toggled[node.code] : defaultOpen(node));
  const rows = [];
  const visit = (node, depth) => {
    if (keep && !keep.has(node.code)) return;
    const children = tree.kids.get(node.code) || [];
    const open = keep ? true : isOpen(node);
    rows.push({ node, depth, children, open });
    if (open) children.forEach((c) => visit(c, depth + 1));
  };
  tree.roots.forEach((r) => visit(r, 0));

  // Exemple tiré des données : une zone qui hérite du tarif de sa zone parente pour la première tranche.
  let example = null;
  if (base) {
    for (const { node } of orderedNodes) {
      if (!node.parentCode || rateMap.has(`${node.code}|${base.code}`)) continue;
      const eff = effectiveRate(tree, liveMap, base, base, node.code);
      if (eff && eff.source.code !== node.code) {
        example = `« ${node.name} » n’a pas de case remplie pour ${base.code} : elle affiche le tarif de sa zone parente « ${eff.source.name} », soit ${fcfa(eff.amount)}.`;
        break;
      }
    }
  }

  async function saveCells() {
    if (invalid.length) {
      onError(`Montant invalide : ${invalid.map((e) => `« ${e.raw} »`).join(", ")}. Saisir un nombre de F CFA, ou vider la case pour hériter.`);
      return;
    }
    if (changes.length === 0) return;
    try {
      setSaving(true);
      const payload = changes.map(({ k, next }) => {
        const [zoneCode, tierCode] = k.split("|");
        return { zoneCode, tierCode, mode: "STANDARD", amount: next };
      });
      const r = await backofficeApi.shippingPricingSaveRates(payload);
      setCell({});
      const summary = `${r.imported} tarif(s) enregistré(s), ${r.deleted} remis par héritage.`;
      if (r.errors?.length) {
        onError(`${summary} ${r.errors.length} erreur(s) : ${r.errors.join(" ; ")}`);
      } else {
        onSuccess(`Grille enregistrée : ${summary}`);
      }
      await reload();
    } catch (err) {
      onError(err?.message || "Enregistrement impossible : la grille n’a pas été modifiée.");
    } finally {
      setSaving(false);
    }
  }

  const setDraft = (k, v) => setCell((c) => ({ ...c, [k]: v }));
  const resetCell = (k) =>
    setCell((c) => {
      const next = { ...c };
      if (rateMap.has(k)) next[k] = ""; // tarif enregistré : la case vide le supprime à l’enregistrement
      else delete next[k];
      return next;
    });

  return (
    <SettingsCard
      title="Tarifs détaillés par zone et par poids"
      description="Le prix de livraison standard de chaque zone, pour chaque tranche de poids du colis."
    >
      <details className="rounded-md border border-border bg-muted/30 p-3 text-sm">
        <summary className="cursor-pointer font-medium text-foreground">Comment lire cette grille ?</summary>
        <div className="mt-2 space-y-2 text-muted-foreground">
          <p>
            Chaque ligne est une zone de livraison, chaque colonne une tranche de poids du colis. Le montant est le prix de livraison standard.
          </p>
          <p>Si une case n’est pas remplie, la zone utilise le prix de sa zone parente. Pour l’express, un supplément fixe s’ajoute.</p>
          <p>
            Hors des zones d’Abidjan, les montants sont indicatifs.
            {quoteTier ? ` Au-delà de ${kgText(quoteTier.minKg)} kg : sur devis, pas de tarif.` : ""}
          </p>
          {example ? <p><span className="font-medium text-foreground">Exemple :</span> {example}</p> : null}
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <span className="rounded-md bg-sky-50 px-2 py-1 text-sky-800">Propre à cette zone (enregistré)</span>
          <span className="rounded-md border border-border px-2 py-1 text-muted-foreground">Grisé : hérité de la zone parente</span>
          <span className="rounded-md bg-amber-50 px-2 py-1 text-amber-800 ring-1 ring-amber-300">Modifié, non enregistré</span>
          <span className="rounded-md bg-slate-500/15 px-2 py-1 text-slate-700">Indicatif (hors zones d’Abidjan)</span>
        </div>
      </details>

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-xs text-muted-foreground">
          Rechercher une zone
          <Input
            type="search"
            className="h-9"
            value={query}
            placeholder="Ex. Cocody, Zone 1, Mali"
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input type="checkbox" checked={onlyOwn} onChange={(e) => setOnlyOwn(e.target.checked)} />
          Afficher uniquement les zones avec un tarif propre
        </label>
      </div>

      <div className="max-h-[70vh] overflow-auto rounded-md border border-border">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="sticky left-0 top-0 z-20 bg-card py-2 pl-3 pr-3 font-medium">Zone</th>
              {tiers.map((t) => (
                <th key={t.code} className="sticky top-0 z-10 bg-card py-2 pr-2 font-medium" title={t.label}>
                  {tierHeading(t)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={tiers.length + 1} className="py-4 text-center text-sm text-muted-foreground">
                  Aucune zone ne correspond à la recherche.
                </td>
              </tr>
            ) : null}
            {rows.map(({ node, depth, children, open }) => (
              <tr key={node.code} className={`border-t border-border align-top ${node.active === false ? "opacity-60" : ""}`}>
                <td className="sticky left-0 z-[1] bg-card py-2 pr-3" style={{ paddingLeft: `${depth * 20 + 12}px` }}>
                  <div className="flex items-start gap-1">
                    {children.length > 0 ? (
                      <button
                        type="button"
                        aria-expanded={open}
                        aria-label={`${open ? "Replier" : "Déplier"} ${node.name}`}
                        onClick={() => setToggled((s) => ({ ...s, [node.code]: !open }))}
                        className="mt-0.5 rounded p-0.5 text-muted-foreground hover:bg-accent"
                      >
                        <ChevronDown className={`h-4 w-4 transition-transform ${open ? "" : "-rotate-90"}`} />
                      </button>
                    ) : (
                      <span className="inline-block w-5" />
                    )}
                    <div className="min-w-0">
                      <div className="font-medium whitespace-nowrap">
                        {node.name}
                        {node.active === false ? <span className="ml-1 text-xs font-normal text-muted-foreground">(inactive)</span> : null}
                      </div>
                      <div className="text-xs text-muted-foreground whitespace-nowrap">
                        {LEVEL_LABEL[node.level] || node.level}
                        {children.length > 0 && !open ? ` · ${children.length} sous-zone(s) masquée(s)` : ""}
                      </div>
                    </div>
                  </div>
                </td>
                {tiers.map((t) => {
                  if (t.quoteOnRequest) {
                    return <td key={t.code} className="py-2 pr-2 text-xs text-muted-foreground">Sur devis · aucun tarif</td>;
                  }
                  const k = `${node.code}|${t.code}`;
                  return (
                    <td key={t.code} className="p-1 pr-2">
                      <GridCell
                        tier={t}
                        draft={cell[k]}
                        saved={rateMap.get(k)}
                        effective={effectiveRate(tree, liveMap, base, t, node.code)}
                        changed={changedKeys.has(k)}
                        invalid={invalidKeys.has(k)}
                        onChange={(v) => setDraft(k, v)}
                        onReset={() => resetCell(k)}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span role="status" className="text-xs text-muted-foreground">
          {changes.length} modification(s) non enregistrée(s).
          {invalid.length ? <span className="ml-2 text-rose-700">Montant invalide dans {invalid.length} case(s).</span> : null}
        </span>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setCell({})} disabled={changes.length === 0 || saving}>
            Annuler les modifications
          </Button>
          <Button size="sm" onClick={saveCells} disabled={changes.length === 0 || invalid.length > 0 || saving}>
            {saving ? "Enregistrement…" : "Enregistrer la grille"}
          </Button>
        </div>
      </div>
    </SettingsCard>
  );
}

export default function RatesSection() {
  return (
    <PricingSection>
      {({ data, reload, notify, onError }) => (
        <>
          <ZoneGridCard data={data} reload={reload} onError={onError} onSuccess={notify} />
          <FullGridCard data={data} reload={reload} onError={onError} onSuccess={notify} />
        </>
      )}
    </PricingSection>
  );
}
