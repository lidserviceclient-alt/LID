import { useCallback, useEffect, useMemo, useState } from "react";
import Button from "../../../components/ui/Button.jsx";
import Input from "../../../components/ui/Input.jsx";
import Select from "../../../components/ui/Select.jsx";
import SettingsCard from "../../settings/components/SettingsCard.jsx";
import { backofficeApi } from "../../../services/api.js";

/** Libellés des statuts de vérification du quartier (commande, simulateur). */
export const ZONE_CHECK_LABELS = {
  VERIFIED: { label: "Vérifié", cls: "bg-emerald-500/15 text-emerald-700" },
  SAME_ZONE: { label: "Quartier voisin (même zone)", cls: "bg-sky-500/15 text-sky-700" },
  MISMATCH: { label: "Incohérent", cls: "bg-amber-500/20 text-amber-800" },
  UNVERIFIED: { label: "Non vérifié", cls: "bg-slate-500/15 text-slate-700" },
  NOT_CHECKED: { label: "Non contrôlé", cls: "bg-slate-500/10 text-slate-600" }
};

export const ZONE_SOURCE_LABELS = {
  GEOCODE: "géocodage Google",
  DEVICE: "position GPS du client",
  TEXT: "nom du quartier dans l'adresse",
  NONE: "aucune information"
};

export function ZoneCheckBadge({ status }) {
  const s = ZONE_CHECK_LABELS[status];
  if (!s) return <span className="text-muted-foreground">—</span>;
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${s.cls}`}>{s.label}</span>;
}

const toNumber = (v) => {
  const t = `${v ?? ""}`.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

function LocationRow({ loc, onSaved, onError }) {
  const [form, setForm] = useState(() => ({
    latitude: loc.latitude ?? "",
    longitude: loc.longitude ?? "",
    radiusM: loc.radiusM ?? "",
    aliases: loc.aliases ?? "",
    genericArea: Boolean(loc.genericArea)
  }));
  const [saving, setSaving] = useState(false);
  const dirty = `${form.latitude}` !== `${loc.latitude ?? ""}` || `${form.longitude}` !== `${loc.longitude ?? ""}`
    || `${form.radiusM}` !== `${loc.radiusM ?? ""}` || `${form.aliases}` !== `${loc.aliases ?? ""}` || form.genericArea !== Boolean(loc.genericArea);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  async function save() {
    const latitude = toNumber(form.latitude);
    const longitude = toNumber(form.longitude);
    const radiusM = toNumber(form.radiusM);
    if ([latitude, longitude, radiusM].some((v) => Number.isNaN(v))) {
      onError(`${loc.name} : nombre invalide (utilisez le point ou la virgule décimale).`);
      return;
    }
    setSaving(true);
    try {
      const saved = await backofficeApi.shippingPricingSaveZoneLocation(loc.code, {
        latitude, longitude, radiusM: radiusM === null ? null : Math.round(radiusM), aliases: form.aliases, genericArea: form.genericArea
      });
      onSaved(saved, `${loc.name} : localisation enregistrée.`);
    } catch (err) {
      onError(err?.message || "Enregistrement impossible.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <tr className="border-t border-border align-top">
      <td className="py-2 pr-2">
        <div className="font-medium">{loc.name}</div>
        <div className="text-xs text-muted-foreground">{loc.tariffZoneName || "Hors zones"}</div>
        {loc.locationSource ? <div className="text-[11px] text-muted-foreground">{loc.locationSource}</div> : null}
      </td>
      <td className="py-2 pr-2"><Input aria-label={`Latitude de ${loc.name}`} className="h-9 w-24" inputMode="decimal" value={form.latitude} onChange={set("latitude")} /></td>
      <td className="py-2 pr-2"><Input aria-label={`Longitude de ${loc.name}`} className="h-9 w-24" inputMode="decimal" value={form.longitude} onChange={set("longitude")} /></td>
      <td className="py-2 pr-2"><Input aria-label={`Rayon de ${loc.name}`} className="h-9 w-20" inputMode="numeric" value={form.radiusM} onChange={set("radiusM")} /></td>
      <td className="py-2 pr-2"><Input aria-label={`Alias de ${loc.name}`} className="h-9 min-w-[14rem]" value={form.aliases} onChange={set("aliases")} placeholder="riviera iii, riv 3" /></td>
      <td className="py-2 pr-2 text-center"><input aria-label={`${loc.name} : commune englobante`} type="checkbox" checked={form.genericArea} onChange={set("genericArea")} /></td>
      <td className="py-2">
        <Button size="sm" variant={dirty ? "primary" : "outline"} disabled={!dirty || saving} onClick={save}>
          {saving ? "…" : "Enregistrer"}
        </Button>
      </td>
    </tr>
  );
}

/** Centres, rayons et alias des quartiers : servent à déterminer le quartier du client d'après son adresse. */
export function ZoneLocationsCard({ onError, onSuccess }) {
  const [locations, setLocations] = useState(null);
  const [filter, setFilter] = useState("");
  const load = useCallback(async () => {
    try {
      setLocations(await backofficeApi.shippingPricingZoneLocations());
    } catch (err) {
      onError(err?.message || "Impossible de charger la localisation des quartiers.");
    }
  }, [onError]);
  useEffect(() => {
    load();
  }, [load]);
  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return (locations || []).filter((l) => !f || `${l.name} ${l.aliases || ""} ${l.tariffZoneName || ""}`.toLowerCase().includes(f));
  }, [locations, filter]);
  const missing = (locations || []).filter((l) => l.tariffZoneName && (l.latitude == null || l.longitude == null)).length;

  return (
    <SettingsCard
      title="Localisation des quartiers"
      description="Centre approximatif (degrés décimaux), rayon en mètres et alias de saisie de chaque quartier. L’application s’en sert pour déterminer le quartier du client d’après son adresse et vérifier celui qu’il choisit. Les valeurs initiales sont des approximations (OpenStreetMap) à valider."
    >
      {missing > 0 ? (
        <p className="rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-800">
          {missing} quartier(s) tarifé(s) sans coordonnées : ils ne sont reconnus que par leur nom dans l’adresse.
        </p>
      ) : null}
      <Input aria-label="Filtrer les quartiers" placeholder="Filtrer (nom, alias, zone)…" value={filter} onChange={(e) => setFilter(e.target.value)} className="max-w-sm" />
      {locations === null ? (
        <p className="text-sm text-muted-foreground">Chargement…</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1 pr-2">Quartier</th>
                <th className="py-1 pr-2">Latitude</th>
                <th className="py-1 pr-2">Longitude</th>
                <th className="py-1 pr-2">Rayon (m)</th>
                <th className="py-1 pr-2">Alias (séparés par des virgules)</th>
                <th className="py-1 pr-2" title="Commune englobante : un quartier plus précis cité dans l’adresse l’emporte">Englobante</th>
                <th className="py-1" />
              </tr>
            </thead>
            <tbody>
              {shown.map((loc) => (
                <LocationRow key={`${loc.code}-${loc.latitude}-${loc.longitude}-${loc.radiusM}-${loc.aliases}-${loc.genericArea}`} loc={loc} onError={onError}
                  onSaved={(saved, msg) => {
                    setLocations((prev) => prev.map((l) => (l.code === saved.code ? saved : l)));
                    onSuccess(msg);
                  }} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SettingsCard>
  );
}

/** Simulateur « adresse -> quartier / zone » avec les scores des candidats. */
export function LocateSimulatorCard({ communes = [] }) {
  const [form, setForm] = useState({ address: "", latitude: "", longitude: "", zoneCode: "" });
  const [result, setResult] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function run(e) {
    e.preventDefault();
    const latitude = toNumber(form.latitude);
    const longitude = toNumber(form.longitude);
    if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
      setErr("Coordonnées invalides.");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      setResult(await backofficeApi.shippingPricingLocate({ address: form.address || null, latitude, longitude, zoneCode: form.zoneCode || null }));
    } catch (error) {
      setErr(error?.message || "Simulation impossible.");
    } finally {
      setBusy(false);
    }
  }

  const r = result?.result;
  return (
    <SettingsCard
      title="Simulateur : adresse → quartier"
      description="Saisissez une adresse (et/ou une position) comme le ferait un client : le résultat montre le quartier déterminé, la vérification du quartier choisi et le score de chaque candidat. Avec Google Maps actif, une adresse nouvelle coûte un géocodage (mis en cache 30 jours)."
    >
      <form onSubmit={run} className="grid gap-3 md:grid-cols-2">
        <label className="md:col-span-2 text-sm">
          Adresse
          <Input value={form.address} onChange={set("address")} placeholder="Villa 12, Cocody Riviera 3, Abidjan" />
        </label>
        <label className="text-sm">
          Latitude (facultatif)
          <Input inputMode="decimal" value={form.latitude} onChange={set("latitude")} placeholder="5.3600" />
        </label>
        <label className="text-sm">
          Longitude (facultatif)
          <Input inputMode="decimal" value={form.longitude} onChange={set("longitude")} placeholder="-3.9600" />
        </label>
        <label className="text-sm md:col-span-2">
          Quartier choisi par le client (facultatif)
          <Select value={form.zoneCode} onChange={set("zoneCode")}
            options={[{ value: "", label: "— aucun —" }, ...communes.map((c) => ({ value: c.code, label: c.name }))]} />
        </label>
        <div className="md:col-span-2">
          <Button type="submit" disabled={busy}>{busy ? "Analyse…" : "Déterminer le quartier"}</Button>
        </div>
      </form>
      {err ? <p className="text-sm text-destructive">{err}</p> : null}
      {r ? (
        <div className="space-y-3 text-sm" data-testid="locate-result">
          <div className="grid gap-1 sm:grid-cols-2">
            <div>Mode : <b>{r.mode}</b>{r.enabled ? "" : " (désactivé : le client choisit seul)"}</div>
            <div>Google Maps : <b>{r.mapsAvailable ? "actif" : "inactif (mode dégradé)"}</b></div>
            <div>Quartier déterminé : <b>{r.determined ? `${r.determined.name} (${r.determined.tariffZoneName || "hors zones"})` : "aucun"}</b></div>
            <div>Confiance : <b>{r.confidence}</b>{r.ambiguous ? " · ambigu" : ""}</div>
            <div>Source : <b>{ZONE_SOURCE_LABELS[r.source] || r.source}</b></div>
            <div>Vérification ({r.checkedZoneCode || "—"}) : <ZoneCheckBadge status={r.status} />{r.distanceMeters != null ? ` · ${r.distanceMeters} m du centre` : ""}</div>
            <div>Position utilisée : <b>{result.latitude != null ? `${result.latitude.toFixed(5)}, ${result.longitude.toFixed(5)} (${ZONE_SOURCE_LABELS[result.pointSource] || result.pointSource})` : "aucune"}</b></div>
            <div>Tolérance : <b>{result.toleranceMeters} m</b> · rayon par défaut {result.defaultRadiusMeters} m · incohérence : <b>{result.mismatchAction}</b></div>
          </div>
          <p className="rounded-md bg-muted px-3 py-2">Message client : « {r.message} »</p>
          {r.candidates?.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="py-1 pr-2">Candidat</th>
                    <th className="py-1 pr-2">Zone</th>
                    <th className="py-1 pr-2">Distance</th>
                    <th className="py-1 pr-2">Dans le rayon</th>
                    <th className="py-1 pr-2">Alias trouvé</th>
                    <th className="py-1">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {r.candidates.map((c) => (
                    <tr key={c.code} className="border-t border-border">
                      <td className="py-1 pr-2 font-medium">{c.name}</td>
                      <td className="py-1 pr-2">{c.tariffZoneName || "—"}</td>
                      <td className="py-1 pr-2">{c.distanceMeters != null ? `${c.distanceMeters} m` : "—"}</td>
                      <td className="py-1 pr-2">{c.withinRadius == null ? "—" : c.withinRadius ? "oui" : "non"}</td>
                      <td className="py-1 pr-2">{c.matchedAlias || "—"}</td>
                      <td className="py-1">{c.score.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      ) : null}
    </SettingsCard>
  );
}
