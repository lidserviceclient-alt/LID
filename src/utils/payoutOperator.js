/**
 * Modes de retrait des versements partenaires (payout Paiement Pro) et opérateur déduit du numéro ivoirien :
 * 07 Orange (OMCIV2), 05 MTN (MOMOCI), 01 Moov (FLOOZ) ; Wave (WAVECI) accepte tout numéro.
 */
export const PAYOUT_MODE_OPTIONS = [
  { value: 'orange-money-ci', name: 'Orange', label: 'Orange Money', prefix: '07' },
  { value: 'mtn-ci', name: 'MTN', label: 'MTN Mobile Money', prefix: '05' },
  { value: 'moov-ci', name: 'Moov', label: 'Moov Money', prefix: '01' },
  { value: 'wave-ci', name: 'Wave', label: 'Wave', prefix: null },
];

const byValue = (mode) => PAYOUT_MODE_OPTIONS.find((o) => o.value === mode) || null;

export const payoutModeLabel = (mode) => byValue(mode)?.label || mode || '';

/** Deux premiers chiffres du numéro national ivoirien (10 chiffres), ou null. */
export function ciNationalPrefix(phone) {
  const digits = `${phone || ''}`.replace(/\D/g, '');
  const national = digits.length === 13 && digits.startsWith('225') ? digits.slice(3) : digits.length === 10 ? digits : null;
  return national ? national.slice(0, 2) : null;
}

/** Mode qui marche pour ce numéro (01 Moov, 05 MTN, 07 Orange), ou '' si non déductible. */
export function payoutModeForPhone(phone) {
  const prefix = ciNationalPrefix(phone);
  return PAYOUT_MODE_OPTIONS.find((o) => o.prefix && o.prefix === prefix)?.value || '';
}

/** Message si le mode vise un autre opérateur que le numéro (Wave : jamais), sinon ''. */
export function payoutOperatorMismatch(phone, mode) {
  const modeOp = byValue(mode);
  if (!modeOp || !modeOp.prefix) return '';
  const numberOp = byValue(payoutModeForPhone(phone));
  if (!numberOp || numberOp.value === modeOp.value) return '';
  return `Votre numéro (${ciNationalPrefix(phone)}…) est un numéro ${numberOp.name} : un versement ${modeOp.label} serait refusé. Choisissez ${numberOp.label} (ou Wave).`;
}
