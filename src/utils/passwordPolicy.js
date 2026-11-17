// Règles de saisie de l'inscription client (miroir de la validation serveur : 8 à 72 caractères, une lettre, un chiffre).
// Le serveur reste l'autorité ; ces contrôles évitent un aller-retour inutile et guident l'utilisateur.

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(value) {
  const email = `${value ?? ''}`.trim();
  if (!email) return "L'adresse e-mail est obligatoire.";
  if (email.length > 254 || !EMAIL_RE.test(email)) return "L'adresse e-mail n'est pas valide.";
  return '';
}

export function validateName(value, label) {
  const text = `${value ?? ''}`.trim();
  if (!text) return `${label} est obligatoire.`;
  if (text.length > 100) return `${label} est trop long (100 caractères maximum).`;
  return '';
}

/** Critères affichés sous le champ (liste de contrôle) et score de robustesse 0 à 4. */
export function passwordChecks(password) {
  const value = `${password ?? ''}`;
  return [
    { id: 'length', label: `${PASSWORD_MIN} caractères minimum`, ok: value.length >= PASSWORD_MIN },
    { id: 'letter', label: 'Une lettre', ok: /\p{L}/u.test(value) },
    { id: 'digit', label: 'Un chiffre', ok: /\d/.test(value) },
    { id: 'bonus', label: 'Une majuscule ou un symbole (recommandé)', ok: /\p{Lu}/u.test(value) || /[^\p{L}\d\s]/u.test(value), optional: true },
  ];
}

export function passwordStrength(password) {
  const value = `${password ?? ''}`;
  if (!value) return { score: 0, label: '' };
  const checks = passwordChecks(value);
  const required = checks.filter((c) => !c.optional);
  if (!required.every((c) => c.ok)) return { score: 1, label: 'Trop faible' };
  let score = 2;
  if (checks.find((c) => c.id === 'bonus')?.ok) score += 1;
  if (value.length >= 12) score += 1;
  return { score, label: score >= 4 ? 'Très bon' : score === 3 ? 'Bon' : 'Acceptable' };
}

export function validatePassword(value) {
  const password = `${value ?? ''}`;
  if (!password) return 'Le mot de passe est obligatoire.';
  if (password.length < PASSWORD_MIN) return `Le mot de passe doit contenir au moins ${PASSWORD_MIN} caractères.`;
  if (new TextEncoder().encode(password).length > PASSWORD_MAX) return `Le mot de passe est trop long (${PASSWORD_MAX} caractères maximum).`;
  if (!/\p{L}/u.test(password) || !/\d/.test(password)) return 'Le mot de passe doit contenir au moins une lettre et un chiffre.';
  return '';
}
