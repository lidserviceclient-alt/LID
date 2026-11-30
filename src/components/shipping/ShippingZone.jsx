import { Link } from 'react-router-dom';
import { describeShippingQuote } from '@/services/shippingZoneService';

const money = (v) => `${Math.round(Number(v) || 0).toLocaleString('fr-FR')} FCFA`;

/** Selecteur de commune de livraison (obligatoire pour Abidjan ; hors Abidjan = livraison estimee). */
export function ShippingZoneSelect({ id = 'shipping-zone', groups, value, onChange, required = false, className = '', disabled = false }) {
  return (
    <select
      id={id}
      name="shippingZoneCode"
      required={required}
      disabled={disabled}
      value={value || ''}
      onChange={(e) => onChange?.(e.target.value)}
      className={className}
    >
      <option value="">Choisissez votre commune…</option>
      {(groups || []).map((group) => (
        <optgroup key={group.code} label={group.label}>
          {group.options.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

/**
 * Detail de la livraison d'un devis : zone, un tarif par colis (un colis par vendeur), livraison offerte,
 * message « hors Abidjan : estimation » ou livraison indisponible.
 */
export function ShippingBreakdown({ quote, compact = false }) {
  const info = describeShippingQuote(quote);
  if (!info) return null;
  if (info.quoteRequired) {
    return (
      <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/40 dark:bg-amber-900/10 dark:text-amber-300">
        Livraison sur devis — <Link to="/contact" className="font-semibold underline">contactez-nous</Link>.
        {' '}Les colis de plus de 10 kg n'ont pas de tarif automatique.
      </p>
    );
  }
  if (!info.available) {
    return (
      <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/40 dark:bg-red-900/10 dark:text-red-300">
        {info.unavailableReason || "Livraison non disponible pour cette adresse."}
      </p>
    );
  }
  return (
    <div className="space-y-1 text-xs text-neutral-500 dark:text-neutral-400">
      {info.zoneName ? <p>Zone de livraison : <span className="font-semibold text-neutral-700 dark:text-neutral-200">{info.zoneName}</span></p> : null}
      {info.outside ? (
        <p className="text-amber-700 dark:text-amber-400">
          {info.estimate
            ? "Livraison hors Abidjan : estimation calculée selon la distance."
            : "Livraison hors Abidjan : tarif forfaitaire."}
        </p>
      ) : null}
      {!compact && info.parcels.length > 1 ? (
        <ul className="space-y-0.5">
          {info.parcels.map((p, i) => (
            <li key={p.key} className="flex justify-between gap-2">
              <span>Colis {i + 1} · {p.label}{p.weightKg ? ` · ${p.weightKg.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} kg` : ''}</span>
              <span>{money(p.cost)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {!compact && info.parcels.length > 1 ? <p>Un tarif par colis : vos articles viennent de {info.parcels.length} vendeurs.</p> : null}
      {info.freeApplied && Number.isFinite(info.gross) && info.gross > info.cost ? (
        <p className="text-green-600">Livraison offerte : −{money(info.gross - info.cost)}</p>
      ) : null}
    </div>
  );
}

const STATUS_STYLE = {
  ok: 'border-green-200 bg-green-50 text-green-800 dark:border-green-900/40 dark:bg-green-900/10 dark:text-green-300',
  info: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900/40 dark:bg-sky-900/10 dark:text-sky-300',
  warn: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/40 dark:bg-amber-900/10 dark:text-amber-300',
  neutral: 'border-neutral-200 bg-neutral-50 text-neutral-600 dark:border-neutral-700 dark:bg-neutral-800/40 dark:text-neutral-300'
};

/**
 * Resultat de la verification du quartier (docs/guide/24) sous le selecteur : « Adresse vérifiée dans X », doute avec
 * suggestions cliquables, ou repli manuel clair quand la verification est indisponible. Rien en mode OFF.
 */
export function ZoneVerification({ determination, value, onPick, quote, groups = [] }) {
  const { result, loading, failed } = determination || {};
  if (loading) {
    return (
      <p role="status" aria-live="polite" className="mt-2 flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
        <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-orange-400 border-t-transparent" aria-hidden="true" />
        Vérification de l'adresse…
      </p>
    );
  }
  if (failed) {
    return (
      <p role="status" data-testid="zone-check" data-status="UNAVAILABLE" className={`mt-2 rounded-lg border px-3 py-2 text-xs ${STATUS_STYLE.neutral}`}>
        Vérification automatique indisponible : choisissez votre quartier dans la liste.
      </p>
    );
  }
  // Decision du serveur sur le devis : tarif recalcule sur le quartier de l'adresse, ou commande bloquee
  if (quote?.shippingZoneApplied === 'RECALCULATED' || quote?.shippingZoneBlocked) {
    const blocked = Boolean(quote.shippingZoneBlocked);
    const target = quote.shippingZoneDeterminedCode;
    return (
      <div role="status" aria-live="polite" data-testid="zone-check" data-status={blocked ? 'BLOCKED' : 'RECALCULATED'}
        className={`mt-2 space-y-2 rounded-lg border px-3 py-2 text-xs ${blocked ? STATUS_STYLE.warn : STATUS_STYLE.info}`}>
        <p className="font-medium">{quote.shippingZoneCheckMessage}</p>
        {target && target !== value && groups.some((g) => g.options.some((o) => o.value === target)) ? (
          <button type="button" onClick={() => onPick?.(target)}
            className="min-h-[44px] w-full rounded-lg bg-amber-600 px-3 py-2 text-sm font-semibold text-white hover:bg-amber-700 sm:w-auto">
            Choisir {quote.shippingZoneDeterminedName || target}
          </button>
        ) : null}
      </div>
    );
  }
  if (!result || !result.enabled) return null;

  const known = new Set(groups.flatMap((g) => g.options.map((o) => o.value)));
  const checkedIsCurrent = !value || result.checkedZoneCode === value;
  // Le resultat porte sur le quartier verifie a l'appel ; si le client vient de changer de quartier, le devis serveur fait foi
  const determined = result.determined;
  const quoteStatus = quote?.shippingZoneCheckStatus && quote.shippingZoneCheckStatus !== 'NOT_CHECKED' ? quote.shippingZoneCheckStatus : null;
  const status = checkedIsCurrent ? result.status : quoteStatus || 'UNVERIFIED';
  const message = checkedIsCurrent ? result.message
    : (quoteStatus && quote?.shippingZoneCheckMessage) || (determined
      ? `D'après l'adresse, votre quartier semble être ${determined.name}. Vérifiez votre choix.`
      : 'Quartier choisi manuellement.');
  const tone = status === 'VERIFIED' ? 'ok' : status === 'SAME_ZONE' ? 'info' : status === 'MISMATCH' ? 'warn' : 'neutral';
  const suggestions = (result.candidates || [])
    .filter((c) => c.code !== value && known.has(c.code))
    .slice(0, 3);
  const showSuggestions = suggestions.length > 0 && (status !== 'VERIFIED' || result.ambiguous);

  return (
    <div role="status" aria-live="polite" data-testid="zone-check" data-status={status}
      className={`mt-2 space-y-2 rounded-lg border px-3 py-2 text-xs ${STATUS_STYLE[tone]}`}>
      <p className="font-medium">
        {status === 'VERIFIED' ? '✓ ' : status === 'MISMATCH' ? '⚠ ' : ''}{message}
      </p>
      {status === 'MISMATCH' && determined && known.has(determined.code) && determined.code !== value ? (
        <button type="button" onClick={() => onPick?.(determined.code)}
          className="min-h-[44px] w-full rounded-lg bg-amber-600 px-3 py-2 text-sm font-semibold text-white hover:bg-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-500/40 sm:w-auto">
          Choisir {determined.name}{determined.tariffZoneName ? ` (${determined.tariffZoneName})` : ''}
        </button>
      ) : null}
      {showSuggestions ? (
        <div>
          <p className="mb-1">{status === 'VERIFIED' ? 'Quartiers proches :' : 'Votre quartier est peut-être :'}</p>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((c) => (
              <button key={c.code} type="button" onClick={() => onPick?.(c.code)}
                className="min-h-[44px] rounded-full border border-neutral-300 bg-white/70 dark:border-neutral-600 px-3 py-1.5 text-xs font-semibold hover:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/40 dark:bg-neutral-900/40">
                {c.name}{c.tariffZoneName ? ` · ${c.tariffZoneName}` : ''}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {!result.mapsAvailable && status !== 'VERIFIED' ? (
        <p className="opacity-80">Astuce : « Ma position » permet de vérifier votre quartier plus sûrement.</p>
      ) : null}
    </div>
  );
}
