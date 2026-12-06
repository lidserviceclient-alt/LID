import api from "./api";

const BASE = "/api/v1/backoffice/partners/me/stock";

/**
 * Stock des produits du partenaire connecté (jamais ceux d'un autre : 404 côté API).
 * level : ALL | LOW | OUT. `signal` (AbortController) permet d'annuler une requête devenue obsolète.
 */
export async function listMyStock({ page = 0, size = 20, q = "", level = "ALL" } = {}, { signal } = {}) {
  const params = { page, size, level };
  if (q && q.trim()) params.q = q.trim();
  const res = await api.get(BASE, { params, signal });
  return res?.data;
}

export async function listMyStockMovements(productId, { page = 0, size = 10 } = {}, { signal } = {}) {
  const res = await api.get(`${BASE}/${productId}/movements`, { params: { page, size }, signal });
  return res?.data;
}

/** type : ENTREE | SORTIE (quantity) ou AJUSTEMENT (newStock) ; reason obligatoire. */
export async function adjustMyStock(productId, { type, quantity, newStock, reason, comment }) {
  const body = { type, reason, comment: comment?.trim() || undefined };
  if (type === "AJUSTEMENT") body.newStock = newStock;
  else body.quantity = quantity;
  const res = await api.post(`${BASE}/${productId}/adjustments`, body);
  return res?.data;
}

export function stockErrorMessage(error, fallback) {
  if (error?.code === "ERR_CANCELED") return "";
  return error?.response?.data?.errorMessage || error?.response?.data?.message || fallback;
}
