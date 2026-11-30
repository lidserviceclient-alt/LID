import { useEffect, useRef, useState } from 'react';
import api from './api';

// Grille par zone : la boutique demande la commune de livraison (Abidjan) ; hors Abidjan, la livraison est estimee
// par la distance (ou forfaitaire / indisponible selon le back-office). Le montant fait foi cote serveur (devis).

const STORAGE_KEY = 'lid_shipping_zone';
let zonesPromise = null;

export const fetchShippingZones = async () => {
  if (!zonesPromise) {
    zonesPromise = api.get('/api/v1/public/shipping/zones')
      .then(({ data }) => (Array.isArray(data) ? data : []))
      .catch((err) => {
        zonesPromise = null;
        throw err;
      });
  }
  return zonesPromise;
};

/**
 * Options du selecteur : groupes « Abidjan — Zone n » (communes rattachees a une zone tarifaire) puis
 * « Hors Abidjan (estimation) » (villes et pays hors des zones tarifees).
 */
export const buildZoneGroups = (zones = []) => {
  const byCode = new Map(zones.map((z) => [z.code, z]));
  const tariffZones = zones.filter((z) => z.level === 'TARIFF_ZONE')
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || `${a.name}`.localeCompare(`${b.name}`));
  const tariffOf = (zone) => {
    let current = zone;
    for (let i = 0; current && i < 6; i += 1) {
      if (current.level === 'TARIFF_ZONE') return current;
      current = byCode.get(current.parentCode);
    }
    return null;
  };
  const groups = tariffZones.map((tz) => ({
    code: tz.code,
    label: `Abidjan — ${tz.name}`,
    outside: false,
    options: zones.filter((z) => z.level === 'COMMUNE' && tariffOf(z)?.code === tz.code)
      .sort((a, b) => `${a.name}`.localeCompare(`${b.name}`, 'fr'))
      .map((z) => ({ value: z.code, label: z.name, tariffZoneName: tz.name }))
  })).filter((g) => g.options.length > 0);
  const outside = zones
    .filter((z) => (z.level === 'COMMUNE' || z.level === 'COUNTRY') && !tariffOf(z) && z.code !== 'CI')
    .sort((a, b) => (a.level === b.level ? `${a.name}`.localeCompare(`${b.name}`, 'fr') : a.level === 'COMMUNE' ? -1 : 1))
    .map((z) => ({ value: z.code, label: z.level === 'COUNTRY' ? `${z.name} (pays)` : z.name, tariffZoneName: null }));
  if (outside.length > 0) {
    groups.push({ code: 'OUTSIDE', label: 'Hors Abidjan (livraison estimée)', outside: true, options: outside });
  }
  return groups;
};

const normalize = (value) => `${value || ''}`.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Devine la commune a partir de l'adresse / la ville saisies (pre-selection seulement : le client confirme). */
export const guessZoneCode = (groups = [], ...texts) => {
  const haystack = normalize(texts.filter(Boolean).join(' '));
  if (!haystack.trim()) return '';
  for (const group of groups) {
    for (const option of group.options) {
      const name = normalize(option.label.replace(/\s*\(.*\)\s*$/, ''));
      if (name.length >= 4 && haystack.includes(name)) return option.value;
    }
  }
  return '';
};

export const readStoredZone = () => {
  try {
    return window.localStorage.getItem(STORAGE_KEY) || '';
  } catch {
    return '';
  }
};

export const storeZone = (code) => {
  try {
    if (code) window.localStorage.setItem(STORAGE_KEY, code);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch { /* stockage indisponible : sans incidence */ }
};

/** Zones publiques groupees (chargees une fois par session de page). */
export const useShippingZones = () => {
  const [state, setState] = useState({ zones: [], groups: [], loading: true, error: false });
  useEffect(() => {
    let active = true;
    fetchShippingZones()
      .then((zones) => active && setState({ zones, groups: buildZoneGroups(zones), loading: false, error: false }))
      .catch(() => active && setState({ zones: [], groups: [], loading: false, error: true }));
    return () => {
      active = false;
    };
  }, []);
  return state;
};

/** Livraison d'un devis : libelle de zone, estimation, detail par colis. */
export const describeShippingQuote = (quote) => {
  if (!quote) return null;
  const parcels = Array.isArray(quote.shippingParcels) ? quote.shippingParcels : [];
  return {
    zoneName: quote.shippingTariffZoneName || null,
    outside: Boolean(quote.shippingOutsideZone),
    estimate: Boolean(quote.shippingEstimate || quote.shippingDistanceEstimated),
    available: quote.shippingAvailable !== false,
    // Colis de plus de 10 kg : pas de prix automatique, livraison sur devis (commande impossible avec ce mode)
    quoteRequired: Boolean(quote.shippingQuoteRequired),
    unavailableReason: quote.shippingUnavailableReason || '',
    freeApplied: Boolean(quote.shippingFreeApplied),
    gross: Number(quote.shippingGrossCost),
    cost: Number(quote.shippingCost),
    parcels: parcels.map((p, i) => ({
      key: `${p.sellerId || i}`,
      label: p.sellerName && p.sellerName !== 'LID' ? p.sellerName : 'LID',
      cost: Number(p.cost),
      weightKg: p.billableWeightGrams ? Number(p.billableWeightGrams) / 1000 : null
    }))
  };
};

// ─── Determination du quartier par l'application (docs/guide/24-determination-quartier.md) ──────────────────────────
// Le serveur reconnait le quartier dans l'adresse (alias), et si Google Maps est actif la geocode UNE fois (cache 30 j).
// Cote boutique : un appel par adresse stabilisee (pause de saisie ou sortie du champ), jamais a chaque frappe, et un
// cache memoire pour la session de page. En cas d'echec (hors ligne, quota, API ancienne) : null => repli manuel.

const locateCache = new Map();
const LOCATE_CACHE_MAX = 50;

const locateKey = ({ address, latitude, longitude, zoneCode }) => [
  normalize(address).replace(/[^a-z0-9]+/g, ' ').trim(),
  Number.isFinite(latitude) ? latitude.toFixed(4) : '',
  Number.isFinite(longitude) ? longitude.toFixed(4) : '',
  zoneCode || ''
].join('|');

/**
 * Determine / verifie le quartier d'une adresse. Resultat : { enabled, status, source, confidence, ambiguous,
 * checkedZoneCode, determined, candidates[], distanceMeters, mapsAvailable, message } ou null si indisponible.
 */
export const locateAddress = async ({ address = '', latitude = null, longitude = null, zoneCode = '' } = {}) => {
  const body = {
    address: `${address || ''}`.trim().slice(0, 600) || null,
    latitude: Number.isFinite(latitude) ? latitude : null,
    longitude: Number.isFinite(longitude) ? longitude : null,
    zoneCode: zoneCode || null
  };
  if (!body.address && body.latitude === null) return null;
  const key = locateKey(body);
  if (locateCache.has(key)) return locateCache.get(key);
  try {
    const { data } = await api.post('/api/v1/public/shipping/locate', body);
    const result = data && typeof data === 'object' && 'status' in data ? data : null;
    if (result) {
      if (locateCache.size >= LOCATE_CACHE_MAX) locateCache.delete(locateCache.keys().next().value);
      locateCache.set(key, result);
    }
    return result;
  } catch {
    return null; // 404 (API sans la fonctionnalite), 429 (quota), reseau : selection manuelle
  }
};

/** Vide le cache (tests). */
export const clearLocateCache = () => locateCache.clear();

/**
 * Determination du quartier pour un formulaire d'adresse. L'appel part quand l'adresse est stable depuis {@code delay} ms
 * (ou tout de suite via {@code verifyNow}, ex. a la sortie du champ) et quand la position GPS change.
 * @returns {{ result: object|null, loading: boolean, failed: boolean, verifyNow: () => void }}
 */
export const useZoneDetermination = ({ address, latitude = null, longitude = null, zoneCode = '', enabled = true, delay = 1200 }) => {
  const [state, setState] = useState({ result: null, loading: false, failed: false });
  const requestId = useRef(0);
  const text = `${address || ''}`.trim();
  const hasCoords = Number.isFinite(latitude) && Number.isFinite(longitude);
  const ready = enabled && (text.length >= 4 || hasCoords);

  const run = () => {
    if (!ready) return;
    const id = requestId.current + 1;
    requestId.current = id;
    setState((prev) => ({ ...prev, loading: true }));
    locateAddress({ address: text, latitude: hasCoords ? latitude : null, longitude: hasCoords ? longitude : null, zoneCode })
      .then((result) => {
        if (requestId.current === id) setState({ result, loading: false, failed: result === null });
      });
  };

  useEffect(() => {
    if (!ready) {
      requestId.current += 1;
      setState({ result: null, loading: false, failed: false });
      return undefined;
    }
    const timer = setTimeout(run, delay);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, text, latitude, longitude, zoneCode, delay]);

  return { ...state, verifyNow: run };
};

/**
 * Quartier a preselectionner d'apres une determination : le quartier determine s'il est sur (confiance haute / moyenne,
 * non ambigu) et present dans le selecteur ; sinon ''.
 */
export const preselectableZone = (result, groups = []) => {
  const code = result?.determined?.code;
  if (!code || !result?.enabled) return '';
  if (result.confidence === 'LOW') return '';
  const known = groups.some((g) => g.options.some((o) => o.value === code));
  return known ? code : '';
};
