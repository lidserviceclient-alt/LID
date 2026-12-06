import api from "./api";

const BASE = "/api/v1/backoffice/partners/me/products-crud";

// archived=true : produits archives du partenaire (lecture seule). Sans ce parametre : produits hors archives.
export async function listMyProducts({ page = 0, size = 100, archived = false } = {}) {
  const params = archived ? { page, size, archived: true } : { page, size };
  const res = await api.get(BASE, { params });
  return res?.data;
}

export async function createMyProduct(dto) {
  const res = await api.post(BASE, dto);
  return res?.data;
}

export async function updateMyProduct(id, dto) {
  const res = await api.put(`${BASE}/${id}`, dto);
  return res?.data;
}

export async function deleteMyProduct(id) {
  await api.delete(`${BASE}/${id}`);
}
