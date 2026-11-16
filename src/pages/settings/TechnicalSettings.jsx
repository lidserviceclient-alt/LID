import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { backofficeApi } from "../../services/api.js";
import Badge from "../../components/ui/Badge.jsx";
import Button from "../../components/ui/Button.jsx";
import Input from "../../components/ui/Input.jsx";
import Toggle from "../../components/ui/Toggle.jsx";
import { cn } from "../../utils/cn.js";
import SettingsCard from "./components/SettingsCard.jsx";
import SettingsField from "./components/SettingsField.jsx";
import SettingsStatus from "./components/SettingsStatus.jsx";

const NUMBER_TYPES = ["INT", "LONG", "DECIMAL"];
const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;

/** Durée au format Spring (500ms, 30s, 5m, 6h, 2d ou millisecondes brutes) -> millisecondes, ou null. */
export const durationToMs = (raw) => {
  const m = `${raw ?? ""}`.trim().match(/^(\d+)(ms|s|m|h|d)?$/i);
  if (!m) return null;
  const unit = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 }[(m[2] || "ms").toLowerCase()];
  return Number(m[1]) * unit;
};

/** Validation côté client (miroir de la validation serveur, qui reste l'autorité). Renvoie un message ou "". */
export const validateSetting = (setting, raw) => {
  const value = `${raw ?? ""}`.trim();
  const { type, min, max } = setting;
  if (type === "BOOLEAN") return "";
  if (!value) return type === "STRING" || type === "EMAIL_LIST" ? (setting.defaultValue === "" ? "" : "Une valeur est requise.") : "Une valeur est requise.";
  if (NUMBER_TYPES.includes(type)) {
    const n = Number(value);
    if (!Number.isFinite(n)) return "Valeur numérique attendue.";
    if (type !== "DECIMAL" && !Number.isInteger(n)) return "Nombre entier attendu.";
    if (min !== null && min !== undefined && n < Number(min)) return `Minimum : ${min}.`;
    if (max !== null && max !== undefined && n > Number(max)) return `Maximum : ${max}.`;
  }
  if (type === "DURATION") {
    const ms = durationToMs(value);
    if (ms === null || ms <= 0) return "Durée invalide (exemples : 30s, 5m, 6h, 2d).";
    if (min && ms < durationToMs(min)) return `Minimum : ${min}.`;
    if (max && ms > durationToMs(max)) return `Maximum : ${max}.`;
  }
  if (type === "EMAIL_LIST") {
    const bad = value.split(/[,;\s]+/).filter(Boolean).find((a) => !EMAIL_RE.test(a));
    if (bad) return `Adresse invalide : ${bad}`;
  }
  if (type === "URL" && !/^https?:\/\/[^\s/]+/i.test(value)) return "URL absolue http(s) attendue.";
  return "";
};

const formatDate = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
};

const hintFor = (s) => {
  const parts = [];
  parts.push(`Valeur par défaut : ${s.defaultValue === "" ? "(vide)" : s.defaultValue}`);
  if (s.min || s.max) parts.push(`plage : ${s.min ?? "…"} à ${s.max ?? "…"}`);
  if (s.type === "DURATION") parts.push("format 30s, 5m, 6h, 2d");
  if (s.type === "EMAIL_LIST") parts.push("adresses séparées par des virgules");
  return parts.join(" · ");
};

function SettingRow({ setting, onSaved, onError }) {
  const [draft, setDraft] = useState(setting.value);
  const [busy, setBusy] = useState(false);
  useEffect(() => setDraft(setting.value), [setting.value]);

  const id = `app-setting-${setting.key}`;
  const overridden = setting.source === "BASE";
  const dirty = `${draft}`.trim() !== `${setting.value}`;
  const clientError = dirty ? validateSetting(setting, draft) : "";

  const run = async (action) => {
    setBusy(true);
    onError("");
    try {
      await action();
      await onSaved();
    } catch (err) {
      onError(err?.message || "Opération impossible.");
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    if (clientError) return;
    if (setting.critical) {
      // Paramètre critique (argent) : confirmation explicite par saisie, en plus de l'avertissement.
      const typed = window.prompt(
        `${setting.changeWarning || "Paramètre critique."}\n\nCe changement est audité. Tapez CONFIRMER pour modifier « ${setting.label} » (${setting.value} -> ${`${draft}`.trim()}).`
      );
      if (`${typed ?? ""}`.trim().toUpperCase() !== "CONFIRMER") return;
    } else if (setting.changeWarning && !window.confirm(`${setting.changeWarning}\n\nConfirmer le changement de « ${setting.label} » ?`)) return;
    run(() => backofficeApi.updateAppSetting(setting.key, `${draft}`.trim()));
  };

  const reset = () => {
    if (!window.confirm(`Rétablir « ${setting.label} » à sa valeur par défaut (${setting.defaultValue === "" ? "vide" : setting.defaultValue}) ?`)) return;
    if (setting.critical && `${window.prompt("Paramètre critique : tapez CONFIRMER pour rétablir la valeur par défaut.") ?? ""}`.trim().toUpperCase() !== "CONFIRMER") return;
    run(() => backofficeApi.resetAppSetting(setting.key));
  };

  const control =
    setting.type === "BOOLEAN" ? (
      <Toggle
        label={null}
        id={id}
        aria-label={setting.label}
        checked={`${draft}` === "true"}
        disabled={busy}
        onChange={(v) => setDraft(v ? "true" : "false")}
      />
    ) : (
      <Input
        id={id}
        type={NUMBER_TYPES.includes(setting.type) ? "number" : setting.type === "URL" ? "url" : "text"}
        step={setting.type === "DECIMAL" ? "any" : undefined}
        value={draft}
        disabled={busy}
        aria-invalid={clientError ? true : undefined}
        onChange={(e) => setDraft(e.target.value)}
      />
    );

  return (
    <div className="space-y-2 border-t border-border/60 pt-4 first:border-t-0 first:pt-0" data-setting-key={setting.key}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-foreground">{setting.label}</span>
        {setting.toFill ? (
          <Badge label="À renseigner" variant="warning" />
        ) : (
          <Badge label={overridden ? "Modifié" : "Par défaut"} variant={overridden ? "warning" : "neutral"} />
        )}
        {setting.critical ? <Badge label="Critique" variant="destructive" /> : null}
      </div>
      {setting.description ? <p className="text-xs text-muted-foreground">{setting.description}</p> : null}
      <div className="grid items-start gap-2 md:grid-cols-[minmax(0,1fr)_auto]">
        <SettingsField id={id} label="Valeur" hint={hintFor(setting)} error={clientError}>
          {control}
        </SettingsField>
        <div className="flex flex-wrap items-center gap-2 md:pt-5">
          <Button type="button" size="sm" onClick={save} disabled={!dirty || Boolean(clientError) || busy} isLoading={busy}>
            Enregistrer
          </Button>
          {overridden ? (
            <Button type="button" size="sm" variant="outline" onClick={reset} disabled={busy}>
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Rétablir la valeur par défaut
            </Button>
          ) : null}
        </div>
      </div>
      {overridden && setting.updatedAt ? (
        <p className="text-xs text-muted-foreground/80">
          Modifié le {formatDate(setting.updatedAt)}
          {setting.updatedBy ? ` par ${setting.updatedBy}` : ""}.
        </p>
      ) : null}
    </div>
  );
}

/**
 * Paramètres > Paramètres techniques : surcharges en base des réglages d'exploitation (jamais de secret).
 * Chaque paramètre est relu à chaud côté serveur (cache de 30 s) : aucun redémarrage n'est nécessaire.
 */
export default function TechnicalSettings() {
  const [data, setData] = useState({ groups: [], warnings: [] });
  const [history, setHistory] = useState([]);
  const [group, setGroup] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const load = useCallback(async () => {
    try {
      const [settings, hist] = await Promise.all([backofficeApi.appSettings(), backofficeApi.appSettingsHistory().catch(() => [])]);
      setData({ groups: settings?.groups || [], warnings: settings?.warnings || [] });
      setHistory(Array.isArray(hist) ? hist : []);
      setGroup((g) => g || settings?.groups?.[0]?.group || "");
    } catch (err) {
      setError(err?.message || "Impossible de charger les paramètres techniques.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const current = useMemo(() => data.groups.find((g) => g.group === group) || data.groups[0], [data.groups, group]);
  const modifiedCount = (g) => g.settings.filter((s) => s.source === "BASE").length;

  const onSaved = async () => {
    setSuccess("Paramètre enregistré : pris en compte immédiatement sur cette instance, sous 30 s sur les autres.");
    await load();
  };

  return (
    <div className="space-y-6">
      <SettingsStatus error={error} success={success} />

      {data.warnings.map((w) => (
        <div key={w} role="alert" className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{w}</span>
        </div>
      ))}

      <SettingsCard
        title="Paramètres techniques"
        description="Valeurs d'exploitation modifiables sans redéploiement. « Par défaut » : valeur d'origine ; « Modifié » : valeur différente enregistrée ici ; « À renseigner » : valeur propre à votre environnement, à saisir une première fois. Aucun secret n'est stocké ici."
      >
        {loading ? <p className="text-sm text-muted-foreground">Chargement…</p> : null}
        <div role="tablist" aria-label="Groupes de paramètres" className="flex flex-wrap gap-2">
          {data.groups.map((g) => (
            <button
              key={g.group}
              type="button"
              role="tab"
              aria-selected={current?.group === g.group}
              onClick={() => {
                setGroup(g.group);
                setSuccess("");
                setError("");
              }}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                current?.group === g.group ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted/50"
              )}
            >
              {g.label}
              {modifiedCount(g) ? <span className="ml-1.5 text-[11px]">({modifiedCount(g)} modifié{modifiedCount(g) > 1 ? "s" : ""})</span> : null}
            </button>
          ))}
        </div>
      </SettingsCard>

      {current ? (
        <SettingsCard title={current.label} description={current.description}>
          <div className="space-y-4">
            {current.settings.map((s) => (
              <SettingRow key={s.key} setting={s} onSaved={onSaved} onError={setError} />
            ))}
          </div>
        </SettingsCard>
      ) : null}

      <SettingsCard title="Dernières modifications" description="Changements de paramètres techniques (clé, ancienne et nouvelle valeur, auteur). Conservés selon la rétention du journal de sécurité.">
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune modification récente.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {history.slice(0, 15).map((h, i) => (
              <li key={`${h.at}-${i}`} className="flex flex-col gap-0.5 border-b border-border/50 pb-2 last:border-b-0">
                <span className="text-foreground">{h.summary}</span>
                <span className="text-xs text-muted-foreground">
                  {formatDate(h.at)} · {h.userId || "inconnu"} · {h.action === "APP_SETTING_RESET" ? "retour au défaut" : "modification"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </SettingsCard>
    </div>
  );
}
