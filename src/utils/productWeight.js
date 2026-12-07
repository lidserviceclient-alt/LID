// Poids d'un produit : saisie libre en kg ou en g, convertie côté serveur en grammes (unité de stockage).
// Contrat API : envoyer { weight, weightUnit: "KG" | "G" } ; la réponse renvoie weightKg, weightLabel et weightGrams.

export const WEIGHT_MAX_KG = 1000;
/** Au-delà, la tranche de poids de la grille de livraison est « sur devis ». */
export const WEIGHT_QUOTE_THRESHOLD_KG = 10;

/** "0,25" / "0.25" / " 1 500 " -> nombre ; "" -> null ; texte invalide -> NaN. */
export function parseWeightInput(raw) {
  const text = `${raw ?? ""}`.replace(/\s/g, "").replace(",", ".");
  if (!text) return null;
  if (!/^\d*\.?\d+$|^\d+\.$/.test(text)) return NaN;
  return Number(text);
}

/** Grammes entiers (arrondi au gramme) d'une saisie, ou null si vide / invalide. */
export function weightInputToGrams(raw, unit) {
  const n = parseWeightInput(raw);
  if (n === null || !Number.isFinite(n)) return null;
  return Math.round(unit === "G" ? n : n * 1000);
}

/** Message d'erreur de saisie (null si la valeur est vide ou valide). */
export function weightInputError(raw, unit) {
  const n = parseWeightInput(raw);
  if (n === null) return null;
  if (!Number.isFinite(n)) return "Saisissez un nombre, par exemple 0,25 ou 250.";
  if (n <= 0) return "Le poids doit être supérieur à 0.";
  const grams = weightInputToGrams(raw, unit);
  if (grams < 1) return "Le poids doit être d'au moins 1 g.";
  if (grams > WEIGHT_MAX_KG * 1000) return `Le poids ne peut pas dépasser ${WEIGHT_MAX_KG} kg.`;
  return null;
}

const formatNumber = (n, maxDigits = 3) => n.toLocaleString("fr-FR", { maximumFractionDigits: maxDigits });

/** "250 g" sous 1 kg, sinon "12,5 kg". */
export function formatWeightGrams(grams) {
  const g = Number(grams);
  if (!Number.isFinite(g) || g <= 0) return "";
  return g < 1000 ? `${formatNumber(g, 0)} g` : `${formatNumber(g / 1000)} kg`;
}

/** Équivalent affiché sous le champ : "= 0,25 kg" (saisie en g) ou "= 1 500 g" (saisie en kg). */
export function weightEquivalent(raw, unit) {
  if (weightInputError(raw, unit) || parseWeightInput(raw) === null) return "";
  const grams = weightInputToGrams(raw, unit);
  return unit === "G" ? `= ${formatNumber(grams / 1000)} kg` : `= ${formatNumber(grams, 0)} g`;
}

/** Valeur rechargée en édition, dans une unité lisible : g sous 1 kg, sinon kg (virgule décimale). */
export function weightFieldFromGrams(grams) {
  const g = Number(grams);
  if (!Number.isFinite(g) || g <= 0) return { value: "", unit: "KG" };
  if (g < 1000) return { value: `${Math.round(g)}`, unit: "G" };
  return { value: `${Number((g / 1000).toFixed(3))}`.replace(".", ","), unit: "KG" };
}

/** Champs à envoyer à l'API (vide = poids inchangé / non renseigné). */
export function weightPayload(raw, unit) {
  const n = parseWeightInput(raw);
  if (n === null || !Number.isFinite(n)) return {};
  return { weight: n, weightUnit: unit === "G" ? "G" : "KG" };
}

/** Vrai si le poids saisi dépasse le seuil de la tranche « sur devis ». */
export function isQuoteOnRequestWeight(raw, unit) {
  const grams = weightInputToGrams(raw, unit);
  return grams !== null && !weightInputError(raw, unit) && grams > WEIGHT_QUOTE_THRESHOLD_KG * 1000;
}
