﻿import { clearAccessToken, getAccessToken } from "./auth.js";
import { setAccessToken } from "./auth.js";
import { trackedFetch } from "./apiStatus.js";

const BASE_URL = import.meta.env.VITE_BACKOFFICE_API_URL || "http://localhost:9000";
let refreshPromise = null;
const inflightGetRequests = new Map();

function requestMethod(options = {}) {
  return `${options?.method || "GET"}`.trim().toUpperCase();
}

function shouldDedupeRequest(path, options = {}) {
  return !options?.skipDedupe && requestMethod(options) === "GET" && !options?.signal;
}

function dedupeKey(path, options = {}) {
  const headers = options?.headers || {};
  const accept = headers.Accept || headers.accept || "";
  return `${requestMethod(options)} ${path} ${accept}`;
}

const REFRESH_MAX_ATTEMPTS = 3;
const REFRESH_BUDGET_MS = 5000;
const TOO_MANY_REQUESTS_MESSAGE = "Trop de requêtes, réessayez dans un instant";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(res) {
  const raw = res?.headers?.get?.("retry-after");
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(raw);
  return Number.isNaN(date) ? null : Math.max(0, date - Date.now());
}

// Une tentative de refresh. Erreur "definitive" = token invalide/expiré (401/403) : seule situation qui déconnecte.
async function refreshOnce() {
  let res;
  try {
    res = await trackedFetch(`${BASE_URL}/api/v1/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include"
    });
  } catch {
    const error = new Error("API indisponible");
    error.transient = true;
    throw error;
  }
  if (!res.ok) {
    const error = new Error(`Refresh failed: ${res.status}`);
    if (res.status === 401 || res.status === 403) {
      error.definitive = true;
    } else {
      error.transient = true;
      error.retryAfterMs = parseRetryAfterMs(res);
      error.status = res.status;
    }
    throw error;
  }
  const data = await res.json().catch(() => null);
  const accessToken = data?.accessToken;
  if (!accessToken) {
    const error = new Error("Token manquant");
    error.definitive = true;
    throw error;
  }
  setAccessToken(accessToken);
  return accessToken;
}

// Réessaie sur 429 / réseau / 5xx (backoff, Retry-After respecté), borné à REFRESH_MAX_ATTEMPTS et REFRESH_BUDGET_MS.
async function refreshWithRetry() {
  const startedAt = Date.now();
  let lastError = null;
  for (let attempt = 1; attempt <= REFRESH_MAX_ATTEMPTS; attempt += 1) {
    try {
      return await refreshOnce();
    } catch (error) {
      if (error?.definitive || !error?.transient) throw error;
      lastError = error;
      if (attempt === REFRESH_MAX_ATTEMPTS) break;
      const backoff = 500 * 2 ** (attempt - 1);
      const remaining = REFRESH_BUDGET_MS - (Date.now() - startedAt);
      const wait = Math.min(error.retryAfterMs ?? backoff, remaining);
      if (wait <= 0 || (error.retryAfterMs != null && error.retryAfterMs > remaining)) break;
      await sleep(wait);
    }
  }
  throw lastError;
}

async function refreshAccessToken() {
  if (refreshPromise) {
    return refreshPromise;
  }
  refreshPromise = refreshWithRetry().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

// Refresh en échec transitoire : on ne touche ni à la session ni à la navigation, l'erreur remonte à l'appelant.
function transientRefreshError(error) {
  return new Error(error?.status === 429 ? TOO_MANY_REQUESTS_MESSAGE : "Service momentanément indisponible, réessayez dans un instant");
}

async function request(path, options = {}, retryAuth = true) {
  if (shouldDedupeRequest(path, options)) {
    const key = dedupeKey(path, options);
    const existing = inflightGetRequests.get(key);
    if (existing) {
      return existing;
    }
    const pending = request(path, { ...options, method: requestMethod(options), skipDedupe: true }, retryAuth)
      .finally(() => {
        inflightGetRequests.delete(key);
      });
    inflightGetRequests.set(key, pending);
    return pending;
  }

  const accessToken = getAccessToken();
  const { headers: optionHeaders, retryAuth: retryAuthOverride, skipDedupe, ...restOptions } = options || {};
  const shouldRetryAuth = typeof retryAuthOverride === "boolean" ? retryAuthOverride : retryAuth;
  let res;
  try {
    const isFormData = typeof FormData !== "undefined" && restOptions.body instanceof FormData;
    res = await trackedFetch(`${BASE_URL}${path}`, {
      headers: {
        // Multipart : le navigateur doit poser lui-même le Content-Type (avec la boundary)
        ...(isFormData ? {} : { "Content-Type": "application/json" }),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...(optionHeaders || {})
      },
      credentials: "include",
      ...restOptions
    });
  } catch {
    throw new Error(`API indisponible. Vérifie que le backend tourne sur ${BASE_URL}.`);
  }

  if (!res.ok) {
    const contentType = res.headers.get("content-type") || "";
    let message = `Request failed: ${res.status}`;
    let errorKey = null;
    let errorDetails = null;

    if (contentType.includes("application/json")) {
      const payload = await res.json().catch(() => null);
      message = payload?.errorMessage || payload?.message || message;
      errorKey = payload?.errorKey || null;
      errorDetails = Array.isArray(payload?.errorDetails) ? payload.errorDetails : null;
    } else {
      const text = await res.text();
      if (text) message = text;
    }

    if (res.status === 401 && shouldRetryAuth && !path.includes("/api/v1/auth/refresh") && !path.includes("/api/v1/auth/login")) {
      let refreshedToken = null;
      try {
        refreshedToken = await refreshAccessToken();
      } catch (refreshError) {
        if (!refreshError?.definitive) throw transientRefreshError(refreshError);
        clearAccessToken();
      }
      if (refreshedToken) {
        const nextHeaders = {
          ...(optionHeaders || {}),
          Authorization: `Bearer ${refreshedToken}`
        };
        // skipDedupe : sans lui, le rejeu d'un GET retrouve sa propre promesse dans inflightGetRequests et ne part jamais
        // (la requête reste en attente indéfiniment). Une erreur du rejeu remonte telle quelle, sans déconnecter.
        return request(path, { ...restOptions, headers: nextHeaders, skipDedupe: true }, false);
      }
    }

    // 403 « métier » (code d'erreur explicite, ex. dérogation réservée au SUPER_ADMIN) : ce n'est pas une session expirée.
    const businessForbidden = res.status === 403 && Boolean(errorKey);
    if (res.status === 401 || (res.status === 403 && !businessForbidden)) {
      clearAccessToken();
      if (typeof window !== "undefined") {
        const currentPath = window.location?.pathname || "";
        if (currentPath !== "/login") {
          window.location.href = "/login";
        }
      }
      throw new Error("Session expirée ou accès refusé. Merci de vous reconnecter.");
    }

    if (res.status === 429) {
      throw new Error(TOO_MANY_REQUESTS_MESSAGE);
    }

    const apiError = new Error(message);
    apiError.status = res.status;
    apiError.errorKey = errorKey;
    apiError.errorDetails = errorDetails;
    throw apiError;
  }

  if (res.status === 204) {
    return null;
  }
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return res.json();
  }
  return res.text();
}

async function requestBlob(path, options = {}, retryAuth = true) {
  const accessToken = getAccessToken();
  const { headers: optionHeaders, retryAuth: retryAuthOverride, ...restOptions } = options || {};
  const shouldRetryAuth = typeof retryAuthOverride === "boolean" ? retryAuthOverride : retryAuth;
  let res;
  try {
    res = await trackedFetch(`${BASE_URL}${path}`, {
      headers: {
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...(optionHeaders || {})
      },
      credentials: "include",
      ...restOptions
    });
  } catch {
    throw new Error(`API indisponible. Vérifie que le backend tourne sur ${BASE_URL}.`);
  }

  if (!res.ok) {
    const contentType = res.headers.get("content-type") || "";
    let message = `Request failed: ${res.status}`;

    if (contentType.includes("application/json")) {
      const payload = await res.json().catch(() => null);
      message = payload?.errorMessage || payload?.message || message;
    } else {
      const text = await res.text().catch(() => "");
      if (text) message = text;
    }

    if (res.status === 401 && shouldRetryAuth && !path.includes("/api/v1/auth/refresh") && !path.includes("/api/v1/auth/login")) {
      let refreshedToken = null;
      try {
        refreshedToken = await refreshAccessToken();
      } catch (refreshError) {
        if (!refreshError?.definitive) throw transientRefreshError(refreshError);
        clearAccessToken();
      }
      if (refreshedToken) {
        const nextHeaders = {
          ...(optionHeaders || {}),
          Authorization: `Bearer ${refreshedToken}`
        };
        return await requestBlob(path, { ...restOptions, headers: nextHeaders }, false);
      }
    }

    if (res.status === 401 || res.status === 403) {
      clearAccessToken();
      if (typeof window !== "undefined") {
        const currentPath = window.location?.pathname || "";
        if (currentPath !== "/login") {
          window.location.href = "/login";
        }
      }
      throw new Error("Session expirée ou accès refusé. Merci de vous reconnecter.");
    }

    if (res.status === 429) {
      throw new Error(TOO_MANY_REQUESTS_MESSAGE);
    }

    throw new Error(message);
  }

  return res.blob();
}

async function requestForm(path, options = {}, retryAuth = true) {
  const accessToken = getAccessToken();
  const { headers: optionHeaders, retryAuth: retryAuthOverride, ...restOptions } = options || {};
  const shouldRetryAuth = typeof retryAuthOverride === "boolean" ? retryAuthOverride : retryAuth;
  let res;
  try {
    res = await trackedFetch(`${BASE_URL}${path}`, {
      headers: {
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...(optionHeaders || {})
      },
      credentials: "include",
      ...restOptions
    });
  } catch {
    throw new Error(`API indisponible. Vérifie que le backend tourne sur ${BASE_URL}.`);
  }

  if (!res.ok) {
    const contentType = res.headers.get("content-type") || "";
    let message = `Request failed: ${res.status}`;

    if (contentType.includes("application/json")) {
      const payload = await res.json().catch(() => null);
      message = payload?.errorMessage || payload?.message || message;
    } else {
      const text = await res.text().catch(() => "");
      if (text) message = text;
    }

    if (res.status === 401 && shouldRetryAuth && !path.includes("/api/v1/auth/refresh") && !path.includes("/api/v1/auth/login")) {
      let refreshedToken = null;
      try {
        refreshedToken = await refreshAccessToken();
      } catch (refreshError) {
        if (!refreshError?.definitive) throw transientRefreshError(refreshError);
        clearAccessToken();
      }
      if (refreshedToken) {
        const nextHeaders = {
          ...(optionHeaders || {}),
          Authorization: `Bearer ${refreshedToken}`
        };
        return await requestForm(path, { ...restOptions, headers: nextHeaders }, false);
      }
    }

    if (res.status === 401 || res.status === 403) {
      clearAccessToken();
      if (typeof window !== "undefined") {
        const currentPath = window.location?.pathname || "";
        if (currentPath !== "/login") {
          window.location.href = "/login";
        }
      }
      throw new Error("Session expirée ou accès refusé. Merci de vous reconnecter.");
    }

    if (res.status === 429) {
      throw new Error(TOO_MANY_REQUESTS_MESSAGE);
    }

    // Refus de taille (API ou proxy, parfois en HTML) : message clair plutôt que la page d'erreur brute
    if (res.status === 413) {
      throw new Error("Fichier trop volumineux : réduisez sa taille (10 Mo maximum) puis réessayez.");
    }

    throw new Error(message);
  }

  if (res.status === 204) {
    return null;
  }
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return res.json();
  }
  return res.text();
}

export const backofficeApi = {
  loginLocal: (email, password) =>
    request("/api/v1/auth/login/local", {
      method: "POST",
      body: JSON.stringify({ email, password })
    }),
  logout: () =>
    request("/api/v1/auth/logout", {
      method: "POST"
    }),
  realtimeWsAccess: (topics = []) =>
    request("/api/v1/realtime/ws-access", {
      method: "POST",
      body: JSON.stringify({ topics: Array.isArray(topics) ? topics : [] })
    }),
  verifyAdminMfa: (mfaTokenId, code) =>
    request("/api/v1/auth/login/local/verify", {
      method: "POST",
      body: JSON.stringify({ mfaTokenId, code })
    }),
  overview: (days) => {
    const params = new URLSearchParams();
    if (days !== null && days !== undefined && `${days}`.trim() !== "") {
      params.set("days", `${days}`);
    }
    const query = params.toString();
    return request(`/api/v1/backoffice/overview${query ? `?${query}` : ""}`);
  },
  analyticsCollection: (days) => {
    const params = new URLSearchParams();
    if (days !== null && days !== undefined && `${days}`.trim() !== "") {
      params.set("days", `${days}`);
    }
    const query = params.toString();
    return request(`/api/v1/backoffice/analytics/collection${query ? `?${query}` : ""}`);
  },
  dashboard: () => request("/api/v1/backoffice/dashboard"),
  settingsCollection: () => request("/api/v1/backoffice/setting/collection"),
  recentOrders: () => request("/api/v1/backoffice/orders/recent"),
  categories: (page = 0, size = 20) => {
    const params = new URLSearchParams({ page, size });
    return request(`/api/v1/backoffice/categories?${params.toString()}`);
  },
  createCategory: (payload) =>
    request("/api/v1/backoffice/categories", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  bulkCreateCategories: (categories) =>
    request("/api/v1/backoffice/categories/bulk", {
      method: "POST",
      body: JSON.stringify({ categories })
    }),
  bulkDeleteCategories: (ids) =>
    request("/api/v1/backoffice/categories/bulk-delete", {
      method: "POST",
      body: JSON.stringify({ ids })
    }),
  purgeCategories: (withProducts = false) =>
    request(`/api/v1/backoffice/categories/purge${withProducts ? "?withProducts=true" : ""}`, {
      method: "POST"
    }),
  updateCategory: (id, payload) =>
    request(`/api/v1/backoffice/categories/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  deleteCategory: (id) =>
    request(`/api/v1/backoffice/categories/${id}`, {
      method: "DELETE"
    }),
  // Un ré-upload au même emplacement remplace toujours l'image côté API ; « overwrite » n'est gardé que par compatibilité.
  uploadCategoryImage: (file, { overwrite = true } = {}) => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("folder", "categories");
    formData.append("overwrite", `${overwrite}`);
    return requestForm("/api/v1/storage/upload", {
      method: "POST",
      body: formData
    });
  },
  uploadMedia: (file, folder = "uploads", { overwrite = true } = {}) => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("folder", folder);
    formData.append("overwrite", `${overwrite}`);
    return requestForm("/api/v1/storage/upload", {
      method: "POST",
      body: formData
    });
  },
  uploadMediaBulk: (files, folder = "uploads", { overwrite = true } = {}) => {
    const formData = new FormData();
    for (const file of Array.from(files || [])) {
      formData.append("files", file);
    }
    formData.append("folder", folder);
    formData.append("overwrite", `${overwrite}`);
    return requestForm("/api/v1/storage/upload-bulk", {
      method: "POST",
      body: formData
    });
  },
  listMedia: ({ ownerScope = "LID", ownerUserId = "", folder = "", q = "", page = 0, size = 24 } = {}) => {
    const params = new URLSearchParams();
    if (ownerScope) params.set("ownerScope", ownerScope);
    if (ownerUserId) params.set("ownerUserId", ownerUserId);
    if (folder) params.set("folder", folder);
    if (q) params.set("q", q);
    params.set("page", `${page}`);
    params.set("size", `${size}`);
    return request(`/api/v1/storage/media?${params.toString()}`);
  },
  deleteMedia: (objectKey) =>
    request(`/api/v1/storage/delete?objectKey=${encodeURIComponent(objectKey)}`, {
      method: "DELETE"
    }),
  boutiques: () => request("/api/v1/backoffice/shops"),
  promoCodes: (page = 0, size = 10) => {
    const params = new URLSearchParams({ page, size });
    return request(`/api/v1/backoffice/promo-codes?${params.toString()}`);
  },
  promoCodesCollection: (days, page = 0, size = 10) => {
    const params = new URLSearchParams();
    if (days !== null && days !== undefined && `${days}`.trim() !== "") {
      params.set("days", `${days}`);
    }
    params.set("page", `${page}`);
    params.set("size", `${size}`);
    const query = params.toString();
    return request(`/api/v1/backoffice/promo-codes/collection${query ? `?${query}` : ""}`);
  },
  promoCodeStats: (days) => {
    const params = new URLSearchParams();
    if (days !== null && days !== undefined && `${days}`.trim() !== "") {
      params.set("days", `${days}`);
    }
    const query = params.toString();
    return request(`/api/v1/backoffice/promo-codes/stats${query ? `?${query}` : ""}`);
  },
  createPromoCode: (payload) =>
    request("/api/v1/backoffice/promo-codes", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  updatePromoCode: (id, payload) =>
    request(`/api/v1/backoffice/promo-codes/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  deletePromoCode: (id) =>
    request(`/api/v1/backoffice/promo-codes/${id}`, {
      method: "DELETE"
    }),
  blogPosts: (page = 0, size = 10) => {
    const params = new URLSearchParams({ page, size });
    return request(`/api/v1/backoffice/blog-posts?${params.toString()}`);
  },
  createBlogPost: (payload) =>
    request("/api/v1/backoffice/blog-posts", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  updateBlogPost: (id, payload) =>
    request(`/api/v1/backoffice/blog-posts/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  deleteBlogPost: (id) =>
    request(`/api/v1/backoffice/blog-posts/${id}`, {
      method: "DELETE"
    }),
  marketingOverview: (days = 30) => {
    const params = new URLSearchParams();
    if (days !== null && days !== undefined && `${days}`.trim() !== "") params.set("days", `${days}`);
    return request(`/api/v1/backoffice/marketing/overview?${params.toString()}`);
  },
  marketingCampaigns: (page = 0, size = 20, status = "") => {
    const params = new URLSearchParams({ page, size });
    if (status) params.set("status", status);
    return request(`/api/v1/backoffice/marketing/campaigns?${params.toString()}`);
  },
  createMarketingCampaign: (payload) =>
    request("/api/v1/backoffice/marketing/campaigns", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  updateMarketingCampaign: (id, payload) =>
    request(`/api/v1/backoffice/marketing/campaigns/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  sendMarketingCampaign: (id) =>
    request(`/api/v1/backoffice/marketing/campaigns/${id}/send`, {
      method: "POST"
    }),
  deleteMarketingCampaign: (id) =>
    request(`/api/v1/backoffice/marketing/campaigns/${id}`, {
      method: "DELETE"
    }),
  newsletterStats: () => request("/api/v1/backoffice/marketing/newsletter/stats"),
  newsletterCollection: (page = 0, size = 20, status = "", q = "") => {
    const params = new URLSearchParams({ page, size });
    if (status) params.set("status", status);
    if (q) params.set("q", q);
    return request(`/api/v1/backoffice/marketing/newsletter/collection?${params.toString()}`);
  },
  newsletterSubscribers: (page = 0, size = 20, status = "", q = "") => {
    const params = new URLSearchParams({ page, size });
    if (status) params.set("status", status);
    if (q) params.set("q", q);
    return request(`/api/v1/backoffice/marketing/newsletter/subscribers?${params.toString()}`);
  },
  createNewsletterSubscriber: (payload) =>
    request("/api/v1/backoffice/marketing/newsletter/subscribers", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  unsubscribeNewsletterSubscriber: (id) =>
    request(`/api/v1/backoffice/marketing/newsletter/subscribers/${id}/unsubscribe`, {
      method: "POST"
    }),
  deleteNewsletterSubscriber: (id) =>
    request(`/api/v1/backoffice/marketing/newsletter/subscribers/${id}`, {
      method: "DELETE"
    }),
  loyaltyOverview: () => request("/api/v1/backoffice/loyalty/overview"),
  loyaltyCollection: (q = "", page = 0, size = 10, topLimit = 10) => {
    const params = new URLSearchParams({ page, size, topLimit });
    if (q) params.set("q", q);
    return request(`/api/v1/backoffice/loyalty/collection?${params.toString()}`);
  },
  loyaltyTiers: (page = 0, size = 20) => {
    const params = new URLSearchParams({ page, size });
    return request(`/api/v1/backoffice/loyalty/tiers?${params.toString()}`);
  },
  loyaltyCustomers: (limit = 10) => request(`/api/v1/backoffice/loyalty/customers?limit=${encodeURIComponent(limit)}`),
  loyaltyCustomersPage: (q = "", page = 0, size = 10) =>
    request(
      `/api/v1/backoffice/loyalty/customers?q=${encodeURIComponent(q || "")}&page=${encodeURIComponent(page)}&size=${encodeURIComponent(size)}`
    ),
  loyaltyCustomer: (userId) => request(`/api/v1/backoffice/loyalty/customers/${encodeURIComponent(userId)}`),
  loyaltyCustomerTransactions: (userId, page = 0, size = 20) =>
    request(
      `/api/v1/backoffice/loyalty/customers/${encodeURIComponent(userId)}/transactions?page=${encodeURIComponent(page)}&size=${encodeURIComponent(size)}`
    ),
  adjustLoyaltyPoints: (userId, payload) =>
    request(`/api/v1/backoffice/loyalty/customers/${encodeURIComponent(userId)}/adjust`, {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  createLoyaltyTier: (payload) =>
    request("/api/v1/backoffice/loyalty/tiers", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  deleteLoyaltyTier: (id) =>
    request(`/api/v1/backoffice/loyalty/tiers/${encodeURIComponent(id)}`, {
      method: "DELETE"
    }),
  loyaltyConfig: () => request("/api/v1/backoffice/loyalty/config"),
  updateLoyaltyConfig: (payload) =>
    request("/api/v1/backoffice/loyalty/config", {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  updateLoyaltyTier: (id, payload) =>
    request(`/api/v1/backoffice/loyalty/tiers/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  financeOverview: (days = 30) => {
    const params = new URLSearchParams();
    if (days !== null && days !== undefined && `${days}`.trim() !== "") params.set("days", `${days}`);
    return request(`/api/v1/backoffice/finance/overview?${params.toString()}`);
  },
  financeTransactions: (page = 0, size = 50) => {
    const params = new URLSearchParams();
    params.set("page", `${page}`);
    if (size !== null && size !== undefined && `${size}`.trim() !== "") params.set("size", `${size}`);
    return request(`/api/v1/backoffice/finance/transactions?${params.toString()}`);
  },
  financeExportCsv: (days = 30) => {
    const params = new URLSearchParams();
    if (days !== null && days !== undefined && `${days}`.trim() !== "") params.set("days", `${days}`);
    return requestBlob(`/api/v1/backoffice/finance/export?${params.toString()}`, {
      headers: { Accept: "text/csv" }
    });
  },
  // Factures de commission et avoirs numérotés (R7)
  invoices: (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== null && value !== undefined && `${value}`.trim() !== "") query.set(key, `${value}`);
    });
    return request(`/api/v1/backoffice/invoices?${query.toString()}`);
  },
  invoiceDetail: (id) => request(`/api/v1/backoffice/invoices/${encodeURIComponent(id)}`),
  invoiceReadiness: () => request("/api/v1/backoffice/invoices/readiness"),
  invoiceDocument: (id) =>
    requestBlob(`/api/v1/backoffice/invoices/${encodeURIComponent(id)}/document`, { headers: { Accept: "text/html" } }),
  invoicesExportCsv: (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== null && value !== undefined && `${value}`.trim() !== "") query.set(key, `${value}`);
    });
    return requestBlob(`/api/v1/backoffice/invoices/export?${query.toString()}`, { headers: { Accept: "text/csv" } });
  },
  invoiceResend: (id) => request(`/api/v1/backoffice/invoices/${encodeURIComponent(id)}/resend`, { method: "POST" }),
  // `orderStatus` : statut réel (PENDING, PAID, PROCESSING, READY_TO_DELIVER, DELIVERY_IN_PROGRESS, DELIVERY_FAILED, DELIVERED, CANCELED, REFUNDED)
  orders: (page = 0, size = 20, status = "", q = "", orderStatus = "") => {
    const params = new URLSearchParams({ page, size });
    if (status) params.set("status", status);
    if (orderStatus) params.set("orderStatus", orderStatus);
    if (q) params.set("q", q);
    return request(`/api/v1/backoffice/orders?${params.toString()}`);
  },
  orderStatusCounts: () => request("/api/v1/backoffice/orders/status-counts"),
  orderDetail: (reference) => request(`/api/v1/backoffice/orders/${encodeURIComponent(reference)}`),
  // Resynchronise le paiement avec Paiement Pro (webhook perdu) et renvoie la commande à jour
  resyncOrderPayment: (reference) =>
    request(`/api/v1/backoffice/orders/${encodeURIComponent(reference)}/resync-payment`, { method: "POST" }),
  // Remboursement d'une commande annulée (montant optionnel = tout le reste remboursable)
  refundOrder: (reference, { amount, reason }) =>
    request(`/api/v1/backoffice/orders/${encodeURIComponent(reference)}/refunds`, {
      method: "POST",
      body: JSON.stringify(amount ? { amount, reason } : { reason })
    }),
  // Clôture d'un remboursement fait hors plateforme (référence obligatoire) / relance du traitement automatique
  completeRefund: (refundId, reference) =>
    request(`/api/v1/refunds/${encodeURIComponent(refundId)}/complete`, {
      method: "POST",
      body: JSON.stringify({ reference })
    }),
  processRefund: (refundId) =>
    request(`/api/v1/refunds/${encodeURIComponent(refundId)}/process`, { method: "POST" }),
  // Relance du remboursement automatique : { success, status, message, refund } (success=false : nouvel échec, message explicatif)
  retryRefund: (refundId) =>
    request(`/api/v1/refunds/${encodeURIComponent(refundId)}/retry`, { method: "POST" }),
  // Transfert pay-in -> wallet Paiement Pro (admin) : trancher un état INCERTAIN (sans rappeler l'API) / relancer un échec certain
  resolveWalletTransfer: (id, { succeeded, reason }) =>
    request(`/api/v1/backoffice/wallet-transfers/${encodeURIComponent(id)}/resolve`, {
      method: "POST",
      body: JSON.stringify({ succeeded, reason })
    }),
  retryWalletTransfer: (id) =>
    request(`/api/v1/backoffice/wallet-transfers/${encodeURIComponent(id)}/retry`, {
      method: "POST",
      body: JSON.stringify({ confirmed: true })
    }),
  // Remboursements à traiter avec ancienneté et niveau d'alerte (OK / WARNING > 48 h / CRITICAL > 10 j)
  refundSla: () => request("/api/v1/refunds/sla"),
  createOrder: (payload) =>
    request("/api/v1/backoffice/orders", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  // Statut réel de la commande. `comment` : motif (obligatoire pour annuler) ; `force` : transition hors parcours normal, tracée
  updateOrderStatus: (id, orderStatus, { force = false, comment = "", sellerFault } = {}) =>
    request(`/api/v1/backoffice/orders/${encodeURIComponent(id)}/status`, {
      method: "PUT",
      body: JSON.stringify({ orderStatus, ...(comment ? { comment } : {}), ...(force ? { force: "true" } : {}), ...(typeof sellerFault === "boolean" ? { sellerFault: String(sellerFault) } : {}) })
    }),
  unlockShipmentCode: (id) =>
    request(`/api/v1/backoffice/logistics/shipments/${encodeURIComponent(id)}/unlock-code`, { method: "POST" }),
  assignShipmentCourier: (id, { courierUser, courierName, courierPhone }) =>
    request(`/api/v1/backoffice/logistics/shipments/${encodeURIComponent(id)}/courier`, {
      method: "PUT",
      body: JSON.stringify({ courierUser, courierName, courierPhone })
    }),
  // Suivi des livraisons : synthèse légère (compteurs, charge livreurs) + liste paginée/filtrée/triée côté serveur
  deliveryBoardSummary: ({ preparationAlertHours, transitAlertHours } = {}) => {
    const params = new URLSearchParams();
    if (preparationAlertHours) params.set("preparationAlertHours", `${preparationAlertHours}`);
    if (transitAlertHours) params.set("transitAlertHours", `${transitAlertHours}`);
    const query = params.toString();
    return request(`/api/v1/backoffice/logistics/board/summary${query ? `?${query}` : ""}`);
  },
  // `history` : tous les colis (livrés des jours précédents, commandes annulées comprises) ; `status`/`carrier` : filtres optionnels
  deliveryBoardShipments: ({ column, courier, late, q, page = 0, size = 25, sort, preparationAlertHours, transitAlertHours, history, status, carrier } = {}) => {
    const params = new URLSearchParams();
    if (history) params.set("history", "true");
    if (status) params.set("status", status);
    if (carrier) params.set("carrier", carrier);
    if (column) params.set("column", column);
    if (courier) params.set("courier", courier);
    if (late) params.set("late", "true");
    if (q) params.set("q", q);
    if (sort) params.set("sort", sort);
    if (preparationAlertHours) params.set("preparationAlertHours", `${preparationAlertHours}`);
    if (transitAlertHours) params.set("transitAlertHours", `${transitAlertHours}`);
    params.set("page", `${page}`);
    params.set("size", `${size}`);
    return request(`/api/v1/backoffice/logistics/board/shipments?${params.toString()}`);
  },
  shipmentTimeline: (id) => request(`/api/v1/backoffice/logistics/shipments/${encodeURIComponent(id)}/timeline`),
  // Option B (R4) : reception a l'entrepot LID d'un colis partenaire collecte (idempotent).
  // `check` : CONFORME (defaut) | ANOMALIE (note obligatoire) ; `photoUrl` : photo deja televersee (optionnelle)
  receiveShipmentAtWarehouse: (id, { check, note, photoUrl } = {}) =>
    request(`/api/v1/backoffice/logistics/shipments/${encodeURIComponent(id)}/warehouse-receipt`, {
      method: "POST",
      ...(check || note || photoUrl ? { body: JSON.stringify({ check: check || "CONFORME", note: note || null, photoUrl: photoUrl || null }) } : {})
    }),
  // Trajets (option B) : collectes partenaire -> entrepot, affectation par trajet, fiche colis
  collectionSummary: ({ waitAlertHours, transitAlertHours } = {}) => {
    const params = new URLSearchParams();
    if (waitAlertHours) params.set("waitAlertHours", `${waitAlertHours}`);
    if (transitAlertHours) params.set("transitAlertHours", `${transitAlertHours}`);
    const query = params.toString();
    return request(`/api/v1/backoffice/logistics/collections/summary${query ? `?${query}` : ""}`);
  },
  collections: ({ stage, courier, partnerId, late, q, sort, history, page = 0, size = 25, waitAlertHours, transitAlertHours } = {}) => {
    const params = new URLSearchParams();
    if (stage) params.set("stage", stage);
    if (courier) params.set("courier", courier);
    if (partnerId) params.set("partnerId", partnerId);
    if (late) params.set("late", "true");
    if (q) params.set("q", q);
    if (sort) params.set("sort", sort);
    if (history) params.set("history", "true");
    if (waitAlertHours) params.set("waitAlertHours", `${waitAlertHours}`);
    if (transitAlertHours) params.set("transitAlertHours", `${transitAlertHours}`);
    params.set("page", `${page}`);
    params.set("size", `${size}`);
    return request(`/api/v1/backoffice/logistics/collections?${params.toString()}`);
  },
  lookupCollection: (qr) =>
    request(`/api/v1/backoffice/logistics/collections/lookup?qr=${encodeURIComponent(qr)}`, { skipDedupe: true }),
  assignCollectionCourier: (id, { courierUser, courierName, courierPhone }) =>
    request(`/api/v1/backoffice/logistics/shipments/${encodeURIComponent(id)}/collection/courier`, {
      method: "PUT",
      body: JSON.stringify({ courierUser, courierName, courierPhone })
    }),
  // Affectation en masse d'un trajet (legType COLLECTE | LIVRAISON), 200 colis max par appel
  bulkAssignLeg: ({ legType, shipmentIds, courierUser, courierName, courierPhone }) =>
    request("/api/v1/backoffice/logistics/legs/bulk-assign", {
      method: "POST",
      body: JSON.stringify({ legType, shipmentIds, courierUser, courierName, courierPhone })
    }),
  shipmentLegs: (id) => request(`/api/v1/backoffice/logistics/shipments/${encodeURIComponent(id)}/legs`, { skipDedupe: true }),
  returnShipmentToDepot: (id, reason) =>
    request(`/api/v1/backoffice/logistics/shipments/${encodeURIComponent(id)}/return-to-depot`, {
      method: "POST",
      body: JSON.stringify({ reason })
    }),
  completeReturnRefund: (id, reference) =>
    request(`/api/v1/backoffice/returns/${encodeURIComponent(id)}/refund/complete`, {
      method: "POST",
      body: JSON.stringify({ reference })
    }),
  orderQuote: (payload) =>
    request("/api/v1/backoffice/orders/quote", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  orderCreateBootstrap: (customersPage = 0, customersSize = 20, productsPage = 0, productsSize = 20) => {
    const params = new URLSearchParams({ customersPage, customersSize, productsPage, productsSize });
    return request(`/api/v1/backoffice/orders/create-bootstrap?${params.toString()}`);
  },
  // q : recherche serveur (nom ou SKU, insensible à la casse) ; signal : annule la requête devenue obsolète.
  products: (page = 0, size = 20, q = "", { signal } = {}) => {
    const params = new URLSearchParams({ page, size });
    if (`${q || ""}`.trim()) params.set("q", `${q}`.trim());
    return request(`/api/v1/backoffice/products?${params.toString()}`, signal ? { signal } : undefined);
  },
  productCollection: (page = 0, size = 20, status = "", q = "", { signal } = {}) => {
    const params = new URLSearchParams({ page, size });
    if (status) params.set("status", status);
    if (`${q || ""}`.trim()) params.set("q", `${q}`.trim());
    return request(`/api/v1/backoffice/products/collection?${params.toString()}`, signal ? { signal } : undefined);
  },
  stockMovements: (page = 0, size = 20, sku = "", type = "") => {
    const params = new URLSearchParams({ page, size });
    if (sku) params.set("sku", sku);
    if (type) params.set("type", type);
    return request(`/api/v1/backoffice/stocks/movements?${params.toString()}`);
  },
  createStockMovement: (payload) =>
    request("/api/v1/backoffice/stocks/movements", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  inventoryCollection: (productsPage = 0, productsSize = 20, movementsPage = 0, movementsSize = 20, sku = "", type = "", productsQuery = "", { signal } = {}) => {
    const params = new URLSearchParams({ productsPage, productsSize, movementsPage, movementsSize });
    if (sku) params.set("sku", sku);
    if (type) params.set("type", type);
    if (`${productsQuery || ""}`.trim()) params.set("productsQuery", `${productsQuery}`.trim());
    return request(`/api/v1/backoffice/stocks/collection?${params.toString()}`, signal ? { signal } : undefined);
  },
  createProduct: (payload) =>
    request("/api/v1/backoffice/products", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  bulkCreateProducts: (products) =>
    request("/api/v1/backoffice/products/bulk", {
      method: "POST",
      body: JSON.stringify({ products })
    }),
  // Archivage en lot (au plus 200 ids) : { requested, archived: [id], skipped: [{ id, reason, message }] }
  bulkArchiveProducts: (ids) =>
    request("/api/v1/backoffice/products/bulk-archive", {
      method: "POST",
      body: JSON.stringify({ ids })
    }),
  updateProduct: (id, payload) =>
    request(`/api/v1/backoffice/products/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  deleteProduct: (id) =>
    request(`/api/v1/backoffice/products/${id}`, {
      method: "DELETE"
    }),
  productReviews: (page = 0, size = 20, status = "", q = "", productId = "", userId = "") => {
    const params = new URLSearchParams({ page, size });
    if (status) params.set("status", status);
    if (q) params.set("q", q);
    if (productId) params.set("productId", productId);
    if (userId) params.set("userId", userId);
    return request(`/api/v1/backoffice/product-reviews?${params.toString()}`);
  },
  productReview: (id) => request(`/api/v1/backoffice/product-reviews/${encodeURIComponent(id)}`),
  updateProductReview: (id, payload) =>
    request(`/api/v1/backoffice/product-reviews/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  validateProductReview: (id) =>
    request(`/api/v1/backoffice/product-reviews/${encodeURIComponent(id)}/validate`, { method: "POST" }),
  unvalidateProductReview: (id) =>
    request(`/api/v1/backoffice/product-reviews/${encodeURIComponent(id)}/unvalidate`, { method: "POST" }),
  restoreProductReview: (id) =>
    request(`/api/v1/backoffice/product-reviews/${encodeURIComponent(id)}/restore`, { method: "POST" }),
  deleteProductReview: (id) =>
    request(`/api/v1/backoffice/product-reviews/${encodeURIComponent(id)}`, { method: "DELETE" }),
  customers: (page = 0, size = 20) => {
    const params = new URLSearchParams({ page, size });
    return request(`/api/v1/backoffice/customers?${params.toString()}`);
  },
  customerCollection: (page = 0, size = 20, q = "", segment = "") => {
    const params = new URLSearchParams({ page, size });
    if (q) params.set("q", q);
    if (segment) params.set("segment", segment);
    return request(`/api/v1/backoffice/customers/collection?${params.toString()}`);
  },
  users: (page = 0, size = 20, role = "", q = "") => {
    const params = new URLSearchParams({ page, size });
    if (role) params.set("role", role);
    if (q) params.set("q", q);
    return request(`/api/v1/backoffice/users?${params.toString()}`);
  },
  user: (id) => request(`/api/v1/backoffice/users/${id}`),
  createUser: (payload) =>
    request("/api/v1/backoffice/users", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  couriers: (page = 0, size = 20, { q = "", status = "", agency = "" } = {}) => {
    const params = new URLSearchParams({ page, size });
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    if (agency) params.set("agency", agency);
    return request(`/api/v1/backoffice/couriers?${params.toString()}`);
  },
  createCourier: (payload) =>
    request("/api/v1/backoffice/couriers", { method: "POST", body: JSON.stringify(payload) }),
  importCouriers: (file) => {
    const body = new FormData();
    body.append("file", file);
    return request("/api/v1/backoffice/couriers/import", { method: "POST", body });
  },
  updateCourier: (id, payload) =>
    request(`/api/v1/backoffice/couriers/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(payload) }),
  setCourierStatus: (id, active) =>
    request(`/api/v1/backoffice/couriers/${encodeURIComponent(id)}/status`, {
      method: "PATCH",
      body: JSON.stringify({ active })
    }),
  resetCourierPassword: (id) =>
    request(`/api/v1/backoffice/couriers/${encodeURIComponent(id)}/reset-password`, { method: "POST" }),
  updateUser: (id, payload) =>
    request(`/api/v1/backoffice/users/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  // signal : annule la requête devenue obsolète (recherche au fil de la frappe).
  partners: (page = 0, size = 20, status = "ALL", q = "", { signal } = {}) => {
    const params = new URLSearchParams({ page, size });
    if (status) params.set("status", status);
    if (q) params.set("q", q);
    return request(`/api/v1/backoffice/partners?${params.toString()}`, signal ? { signal } : undefined);
  },
  partner: (id) => request(`/api/v1/backoffice/partners/${encodeURIComponent(id)}`),
  // Partenaires > liste : state = IN_PROGRESS | UNDER_REVIEW | VERIFIED | REJECTED | BLOCKED (vide = tous) ; sort = "submitted" (file des demandes)
  partnersList: ({ page = 0, size = 20, q = "", state = "", sort = "" } = {}, { signal } = {}) => {
    const params = new URLSearchParams({ page, size });
    if (state) params.set("state", state);
    if (sort) params.set("sort", sort);
    if (q) params.set("q", q);
    return request(`/api/v1/backoffice/partners?${params.toString()}`, signal ? { signal } : undefined);
  },
  partnerStatusCounts: (q = "", { signal } = {}) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    const query = params.toString();
    return request(`/api/v1/backoffice/partners/status-counts${query ? `?${query}` : ""}`, signal ? { signal, skipDedupe: true } : { skipDedupe: true });
  },
  partnerProfile: (id, { signal } = {}) =>
    request(`/api/v1/backoffice/partners/${encodeURIComponent(id)}/profile`, signal ? { signal, skipDedupe: true } : { skipDedupe: true }),
  partnerProducts: (id, { status = "", page = 0, size = 10 } = {}, { signal } = {}) => {
    const params = new URLSearchParams({ page, size });
    if (status) params.set("status", status);
    return request(`/api/v1/backoffice/partners/${encodeURIComponent(id)}/products?${params.toString()}`, signal ? { signal } : undefined);
  },
  // Blocage : motif obligatoire (10 caractères minimum) ; déblocage : commentaire facultatif. Réponse : la fiche à jour.
  blockPartner: (id, reason) =>
    request(`/api/v1/backoffice/partners/${encodeURIComponent(id)}/block`, { method: "POST", body: JSON.stringify({ reason }) }),
  unblockPartner: (id, comment) =>
    request(`/api/v1/backoffice/partners/${encodeURIComponent(id)}/unblock`, { method: "POST", body: JSON.stringify({ reason: comment || null }) }),
  // Partenaires > Reversements : taux globaux (fractions, 0.10 = 10 %)
  partnerCommissionSettings: () => request("/api/v1/backoffice/partners/commission-settings", { skipDedupe: true }),
  updatePartnerCommissionSettings: (payload) =>
    request("/api/v1/backoffice/partners/commission-settings", { method: "PUT", body: JSON.stringify(payload) }),
  partnerPaymentSettings: (id) => request(`/api/v1/backoffice/partners/${encodeURIComponent(id)}/payment-settings`),
  // « Utiliser Moov Money » : mode de retrait aligné sur l'opérateur du numéro du partenaire (journalisé)
  alignPartnerPayoutOperator: (id) =>
    request(`/api/v1/backoffice/partners/${encodeURIComponent(id)}/payment-settings/align-operator`, { method: "POST" }),
  updatePartnerPaymentSettings: (id, payload) =>
    request(`/api/v1/backoffice/partners/${encodeURIComponent(id)}/payment-settings`, {
      method: "PUT",
      body: JSON.stringify(payload || {})
    }),
  // payload optionnel : { overrideMissingDocuments: true, reason } = validation par dérogation (SUPER_ADMIN, motif obligatoire).
  approvePartner: (id, payload) =>
    request(`/api/v1/backoffice/partners/${encodeURIComponent(id)}/approve`, {
      method: "POST",
      ...(payload ? { body: JSON.stringify(payload) } : {})
    }),
  rejectPartner: (id, payload) =>
    request(`/api/v1/backoffice/partners/${encodeURIComponent(id)}/reject`, {
      method: "POST",
      body: JSON.stringify(payload || {})
    }),
  partnerTransactions: (id, fromDate, toDate, page = 0, size = 20) => {
    const params = new URLSearchParams({ page, size });
    if (fromDate) params.set("fromDate", fromDate);
    if (toDate) params.set("toDate", toDate);
    return request(`/api/v1/backoffice/partners/${encodeURIComponent(id)}/transactions?${params.toString()}`);
  },
  // Reversements de TOUS les partenaires (page Partenaires > Paiements) : filtres facultatifs, page + agrégats (`summary`).
  partnerPayments: ({ partnerId, fromDate, toDate, status, page = 0, size = 20 } = {}, { signal } = {}) => {
    const params = new URLSearchParams({ page, size });
    if (partnerId) params.set("partnerId", partnerId);
    if (fromDate) params.set("fromDate", fromDate);
    if (toDate) params.set("toDate", toDate);
    if (status && status !== "ALL") params.set("status", status);
    return request(`/api/v1/backoffice/partner-payments?${params.toString()}`, signal ? { signal } : undefined);
  },
  // Export CSV serveur des mêmes filtres (borné côté serveur : 422 au-delà de 10 000 lignes).
  partnerPaymentsExportCsv: ({ partnerId, fromDate, toDate, status } = {}) => {
    const params = new URLSearchParams();
    if (partnerId) params.set("partnerId", partnerId);
    if (fromDate) params.set("fromDate", fromDate);
    if (toDate) params.set("toDate", toDate);
    if (status && status !== "ALL") params.set("status", status);
    return requestBlob(`/api/v1/backoffice/partner-payments/export?${params.toString()}`, { headers: { Accept: "text/csv" } });
  },
  // Ordre d'affichage des partenaires dans la boutique : classement effectif + positions fixées (épinglées).
  partnerDisplayOrder: ({ page = 0, size = 50, q = "" } = {}, { signal } = {}) => {
    const params = new URLSearchParams({ page, size });
    if (q) params.set("q", q);
    return request(`/api/v1/backoffice/partner-display-order?${params.toString()}`, signal ? { signal } : undefined);
  },
  pinPartnerDisplayPosition: (partnerId, position) =>
    request(`/api/v1/backoffice/partner-display-order/${encodeURIComponent(partnerId)}`, {
      method: "PUT",
      body: JSON.stringify({ position })
    }),
  unpinPartnerDisplayPosition: (partnerId) =>
    request(`/api/v1/backoffice/partner-display-order/${encodeURIComponent(partnerId)}`, { method: "DELETE" }),
  payPartnerTransactionDirect: (partnerId, transactionId) =>
    request(`/api/v1/backoffice/partners/${encodeURIComponent(partnerId)}/transactions/${encodeURIComponent(transactionId)}/pay`, {
      method: "POST"
    }),
  payPartnerTransactionManual: (partnerId, transactionId) =>
    request(`/api/v1/backoffice/partners/${encodeURIComponent(partnerId)}/transactions/${encodeURIComponent(transactionId)}/pay-manual`, {
      method: "POST"
    }),
  schedulePartnerTransaction: (partnerId, transactionId, scheduledAt) =>
    request(`/api/v1/backoffice/partners/${encodeURIComponent(partnerId)}/transactions/${encodeURIComponent(transactionId)}/schedule`, {
      method: "POST",
      body: JSON.stringify({ scheduledAt })
    }),
  cancelPartnerTransaction: (partnerId, transactionId) =>
    request(`/api/v1/backoffice/partners/${encodeURIComponent(partnerId)}/transactions/${encodeURIComponent(transactionId)}/cancel`, {
      method: "POST"
    }),
  // Regle R4 : modes logistiques A/B (LID decide ; motif obligatoire, historique conserve)
  partnerLogisticsMode: (partnerId) =>
    request(`/api/v1/backoffice/logistics-modes/partners/${encodeURIComponent(partnerId)}`, { skipDedupe: true }),
  updatePartnerLogisticsMode: (partnerId, payload) =>
    request(`/api/v1/backoffice/logistics-modes/partners/${encodeURIComponent(partnerId)}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  productLogisticsMode: (articleId) =>
    request(`/api/v1/backoffice/logistics-modes/products/${encodeURIComponent(articleId)}`, { skipDedupe: true }),
  updateProductLogisticsMode: (articleId, payload) =>
    request(`/api/v1/backoffice/logistics-modes/products/${encodeURIComponent(articleId)}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  returns: (page = 0, size = 20, status = "", q = "") => {
    const params = new URLSearchParams({ page, size });
    if (status) params.set("status", status);
    if (q) params.set("q", q);
    return request(`/api/v1/backoffice/returns?${params.toString()}`);
  },
  returnDetail: (id) => request(`/api/v1/backoffice/returns/${id}`),
  updateReturnStatus: (id, status, sellerFault) =>
    request(`/api/v1/backoffice/returns/${id}/status`, {
      method: "PUT",
      body: JSON.stringify({ status, ...(typeof sellerFault === "boolean" ? { sellerFault } : {}) })
    }),
  deleteUser: (id) =>
    request(`/api/v1/backoffice/users/${id}`, {
      method: "DELETE"
    }),
  blockUser: (id) =>
    request(`/api/v1/backoffice/users/${id}/block`, {
      method: "POST"
    }),
  unblockUser: (id) =>
    request(`/api/v1/backoffice/users/${id}/unblock`, {
      method: "POST"
    }),
  freeShippingRules: () => request("/api/v1/backoffice/free-shipping-rules"),
  shippingPricing: () => request("/api/v1/backoffice/shipping-pricing"),
  shippingPricingChangeStrategy: (code) =>
    request("/api/v1/backoffice/shipping-pricing/strategy", { method: "PUT", body: JSON.stringify({ code }) }),
  shippingPricingSaveSettings: (payload) =>
    request("/api/v1/backoffice/shipping-pricing/settings", { method: "PUT", body: JSON.stringify(payload) }),
  shippingPricingHistory: () => request("/api/v1/backoffice/shipping-pricing/settings/history"),
  shippingPricingSimulate: (payload) =>
    request("/api/v1/backoffice/shipping-pricing/simulate", { method: "POST", body: JSON.stringify(payload) }),
  shippingPricingGeocode: (address) =>
    request("/api/v1/backoffice/shipping-pricing/geocode", { method: "POST", body: JSON.stringify({ address }) }),
  shippingPricingSaveZone: (code, payload) =>
    request(`/api/v1/backoffice/shipping-pricing/zones/${encodeURIComponent(code)}`, { method: "PUT", body: JSON.stringify(payload) }),
  // Determination du quartier (docs/guide/23) : centres, rayons, alias et simulateur « adresse -> quartier »
  shippingPricingZoneLocations: () => request("/api/v1/backoffice/shipping-pricing/zone-locations"),
  shippingPricingSaveZoneLocation: (code, payload) =>
    request(`/api/v1/backoffice/shipping-pricing/zone-locations/${encodeURIComponent(code)}`, { method: "PUT", body: JSON.stringify(payload) }),
  shippingPricingLocate: (payload) =>
    request("/api/v1/backoffice/shipping-pricing/locate", { method: "POST", body: JSON.stringify(payload) }),
  shippingPricingDeleteZone: (code) =>
    request(`/api/v1/backoffice/shipping-pricing/zones/${encodeURIComponent(code)}`, { method: "DELETE" }),
  shippingPricingSaveTier: (code, payload) =>
    request(`/api/v1/backoffice/shipping-pricing/tiers/${encodeURIComponent(code)}`, { method: "PUT", body: JSON.stringify(payload) }),
  shippingPricingDeleteTier: (code) =>
    request(`/api/v1/backoffice/shipping-pricing/tiers/${encodeURIComponent(code)}`, { method: "DELETE" }),
  shippingPricingSaveRates: (rates) =>
    request("/api/v1/backoffice/shipping-pricing/rates", { method: "PUT", body: JSON.stringify(rates) }),
  shippingPricingImportRates: (csv) =>
    request("/api/v1/backoffice/shipping-pricing/rates/import", { method: "POST", body: JSON.stringify({ csv }) }),
  // Grille de livraison : export / modele CSV, import en deux temps (apercu puis application), sauvegardes
  shippingGridExport: () => requestBlob("/api/v1/backoffice/shipping-pricing/export", { headers: { Accept: "text/csv" } }),
  shippingGridTemplate: () => requestBlob("/api/v1/backoffice/shipping-pricing/export/template", { headers: { Accept: "text/csv" } }),
  shippingGridImportPreview: (file, { mode = "MERGE", validated = false } = {}) => {
    const body = new FormData();
    body.append("file", file);
    body.append("mode", mode);
    body.append("validated", String(Boolean(validated)));
    return request("/api/v1/backoffice/shipping-pricing/import/preview", { method: "POST", body });
  },
  shippingGridImportApply: (file, token, { mode = "MERGE", validated = false } = {}) => {
    const body = new FormData();
    body.append("file", file);
    body.append("token", token);
    body.append("mode", mode);
    body.append("validated", String(Boolean(validated)));
    return request("/api/v1/backoffice/shipping-pricing/import/apply", { method: "POST", body });
  },
  shippingGridBackups: () => request("/api/v1/backoffice/shipping-pricing/import/backups"),
  shippingGridBackupDownload: (id) =>
    requestBlob(`/api/v1/backoffice/shipping-pricing/import/backups/${encodeURIComponent(id)}/download`, { headers: { Accept: "text/csv" } }),
  shippingGridRestore: (id) =>
    request(`/api/v1/backoffice/shipping-pricing/import/backups/${encodeURIComponent(id)}/restore`, { method: "POST" }),
  shippingPricingPartnerPickups: () => request("/api/v1/backoffice/shipping-pricing/partners/pickups"),
  shippingPricingSavePartnerPickup: (partnerId, payload) =>
    request(`/api/v1/backoffice/shipping-pricing/partners/${encodeURIComponent(partnerId)}/pickup`, { method: "PUT", body: JSON.stringify(payload) }),
  shippingPricingCostReport: () => request("/api/v1/backoffice/shipping-pricing/cost-report"),
  // Grille par zone : detail par colis d'une commande (zone, tarif, collecte option B) et cout reel du trajet
  shippingPricingOrderParcels: (orderId) =>
    request(`/api/v1/backoffice/shipping-pricing/orders/${encodeURIComponent(orderId)}/parcels`),
  shippingPricingSaveShipmentCost: (shipmentId, cost) =>
    request(`/api/v1/backoffice/shipping-pricing/shipments/${encodeURIComponent(shipmentId)}/cost`, {
      method: "PUT",
      body: JSON.stringify({ cost })
    }),
  createFreeShippingRule: (payload) =>
    request("/api/v1/backoffice/free-shipping-rules", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  updateFreeShippingRule: (id, payload) =>
    request(`/api/v1/backoffice/free-shipping-rules/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  deleteFreeShippingRule: (id) =>
    request(`/api/v1/backoffice/free-shipping-rules/${id}`, {
      method: "DELETE"
    }),
  enableFreeShippingRule: (id) =>
    request(`/api/v1/backoffice/free-shipping-rules/${id}/enable`, {
      method: "POST"
    }),
  disableFreeShippingRule: (id) =>
    request(`/api/v1/backoffice/free-shipping-rules/${id}/disable`, {
      method: "POST"
    }),
  shippingMethods: () => request("/api/v1/backoffice/shipping-methods"),
  createShippingMethod: (payload) =>
    request("/api/v1/backoffice/shipping-methods", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  updateShippingMethod: (id, payload) =>
    request(`/api/v1/backoffice/shipping-methods/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  deleteShippingMethod: (id) =>
    request(`/api/v1/backoffice/shipping-methods/${id}`, {
      method: "DELETE"
    }),
  enableShippingMethod: (id) =>
    request(`/api/v1/backoffice/shipping-methods/${id}/enable`, {
      method: "POST"
    }),
  disableShippingMethod: (id) =>
    request(`/api/v1/backoffice/shipping-methods/${id}/disable`, {
      method: "POST"
    }),
  setDefaultShippingMethod: (id) =>
    request(`/api/v1/backoffice/shipping-methods/${id}/default`, {
      method: "POST"
    }),
  logisticsKpis: (days = 30) => {
    const params = new URLSearchParams();
    if (days !== null && days !== undefined && `${days}`.trim() !== "") params.set("days", `${days}`);
    return request(`/api/v1/backoffice/logistics/kpis?${params.toString()}`);
  },
  shipments: (page = 0, size = 20, status = "", carrier = "", q = "") => {
    const params = new URLSearchParams({ page, size });
    if (status) params.set("status", status);
    if (carrier) params.set("carrier", carrier);
    if (q) params.set("q", q);
    return request(`/api/v1/backoffice/logistics/shipments?${params.toString()}`);
  },
  shipment: (id) => request(`/api/v1/backoffice/logistics/shipments/${id}`),
  logisticsCollection: ({
    days = 30,
    page = 0,
    size = 20,
    status = "",
    carrier = "",
    q = "",
    deliveredPage = 0,
    deliveredSize = 10,
    deliveredStatus = "LIVREE",
    deliveredCarrier = "",
    deliveredQ = ""
  } = {}) => {
    const params = new URLSearchParams({ days, page, size, deliveredPage, deliveredSize });
    if (status) params.set("status", status);
    if (carrier) params.set("carrier", carrier);
    if (q) params.set("q", q);
    if (deliveredStatus) params.set("deliveredStatus", deliveredStatus);
    if (deliveredCarrier) params.set("deliveredCarrier", deliveredCarrier);
    if (deliveredQ) params.set("deliveredQ", deliveredQ);
    return request(`/api/v1/backoffice/logistics/collection?${params.toString()}`);
  },
  upsertShipment: (payload) =>
    request("/api/v1/backoffice/logistics/shipments", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  updateShipmentStatus: (id, payload) =>
    request(`/api/v1/backoffice/logistics/shipments/${encodeURIComponent(id)}/status`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  createCustomer: (payload) =>
    request("/api/v1/backoffice/customers", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  forgotPassword: (email) =>
    request("/api/v1/auth/password/forgot", {
      method: "POST",
      body: JSON.stringify({ email })
    }),
  verifyResetCode: (email, code) =>
    request("/api/v1/auth/password/verify", {
      method: "POST",
      body: JSON.stringify({ email, code })
    }),
  resetPassword: (payload) =>
    request("/api/v1/auth/password/reset", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  notifications: (page = 0, size = 20) =>
    request(`/api/v1/backoffice/notifications?${new URLSearchParams({ page, size }).toString()}`),
  notificationsCount: () => request("/api/v1/backoffice/notifications/unread-count"),
  markNotificationRead: (id) =>
    request(`/api/v1/backoffice/notifications/${encodeURIComponent(id)}/read`, {
      method: "POST"
    }),
  readAllNotifications: () =>
    request("/api/v1/backoffice/notifications/read-all", {
      method: "POST"
    }),
  securitySettings: () => request("/api/v1/backoffice/security/settings"),
  updateSecuritySettings: (payload) =>
    request("/api/v1/backoffice/security/settings", {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  securityActivityExportCsv: (size = 500) => {
    const params = new URLSearchParams();
    if (size !== null && size !== undefined && `${size}`.trim() !== "") params.set("size", `${size}`);
    return requestBlob(`/api/v1/backoffice/security/activity/export?${params.toString()}`, {
      headers: { Accept: "text/csv" }
    });
  },
  // Paramètres techniques (surcharges en base ; valeur par défaut = application.yaml puis registre)
  appSettings: () => request("/api/v1/backoffice/app-settings", { skipDedupe: true }),
  appSettingsHistory: () => request("/api/v1/backoffice/app-settings/history", { skipDedupe: true }),
  updateAppSetting: (key, value) =>
    request(`/api/v1/backoffice/app-settings/${encodeURIComponent(key)}`, {
      method: "PUT",
      body: JSON.stringify({ value })
    }),
  resetAppSetting: (key) =>
    request(`/api/v1/backoffice/app-settings/${encodeURIComponent(key)}`, { method: "DELETE" }),
  appConfig: () => request("/api/v1/backoffice/app-config"),
  updateAppConfig: (payload) =>
    request("/api/v1/backoffice/app-config", {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  socialLinks: () => request("/api/v1/backoffice/app-config/social-links"),
  createSocialLink: (payload) =>
    request("/api/v1/backoffice/app-config/social-links", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  updateSocialLink: (id, payload) =>
    request(`/api/v1/backoffice/app-config/social-links/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  deleteSocialLink: (id) =>
    request(`/api/v1/backoffice/app-config/social-links/${id}`, {
      method: "DELETE"
    }),
  notificationPreferences: () => request("/api/v1/backoffice/notification-preferences"),
  updateNotificationPreferences: (payload) =>
    request("/api/v1/backoffice/notification-preferences", {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  logs: ({ page = 0, size = 20, from = "", to = "", level = "", logger = "", q = "" } = {}) => {
    const params = new URLSearchParams({ page, size });
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (level) params.set("level", level);
    if (logger) params.set("logger", logger);
    if (q) params.set("q", q);
    return request(`/api/v1/backoffice/logs?${params.toString()}`);
  },
  purgeLogs: (before = "") => {
    const params = new URLSearchParams();
    if (before) params.set("before", before);
    return request(`/api/v1/backoffice/logs${params.toString() ? `?${params.toString()}` : ""}`, {
      method: "DELETE"
    });
  },
  recipients: ({ segment = "CLIENT", roles = [], q = "", limit = 200 } = {}) => {
    const params = new URLSearchParams();
    if (segment) params.set("segment", segment);
    for (const r of roles || []) {
      if (r) params.append("roles", r);
    }
    if (q) params.set("q", q);
    if (limit !== null && limit !== undefined) params.set("limit", `${limit}`);
    return request(`/api/v1/backoffice/recipients?${params.toString()}`);
  },
  // Filtres optionnels : direction (INBOUND|OUTBOUND), handling (NEW|READ|PROCESSED|ARCHIVED), status (PENDING|SENT|FAILED), q
  messages: (page = 0, size = 20, { direction, handling, status, q } = {}) => {
    const params = new URLSearchParams({ page, size });
    if (direction) params.set("direction", direction);
    if (handling) params.set("handling", handling);
    if (status) params.set("status", status);
    if (q && `${q}`.trim()) params.set("q", `${q}`.trim());
    return request(`/api/v1/backoffice/messages?${params.toString()}`);
  },
  // Compteurs de la boîte de réception Contact : { unread, read, processed, archived, total }
  contactSummary: () => request("/api/v1/backoffice/messages/summary"),
  message: (id) => request(`/api/v1/backoffice/messages/${id}`),
  // Traitement d'un message reçu : { status?, internalNote? } (champ absent = inchangé)
  updateMessageHandling: (id, payload) =>
    request(`/api/v1/backoffice/messages/${id}/handling`, {
      method: "PUT", // PATCH n'est pas autorisé par la configuration CORS (CORS_ALLOWED_METHODS)
      body: JSON.stringify(payload)
    }),
  // Réponse e-mail à l'expéditeur : { subject?, body }
  replyToMessage: (id, payload) =>
    request(`/api/v1/backoffice/messages/${id}/reply`, {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  createMessage: (payload) =>
    request("/api/v1/backoffice/messages", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  retryMessage: (id) =>
    request(`/api/v1/backoffice/messages/${id}/retry`, {
      method: "POST"
    }),
  deleteMessage: (id) =>
    request(`/api/v1/backoffice/messages/${id}`, {
      method: "DELETE"
    }),
  searchBootstrap: ({
    productsPage = 0,
    productsSize = 200,
    customersPage = 0,
    customersSize = 200,
    usersPage = 0,
    usersSize = 200,
    usersRole = "",
    usersQuery = ""
  } = {}) => {
    const params = new URLSearchParams({
      productsPage,
      productsSize,
      customersPage,
      customersSize,
      usersPage,
      usersSize
    });
    if (usersRole) params.set("usersRole", usersRole);
    if (usersQuery) params.set("usersQuery", usersQuery);
    return request(`/api/v1/backoffice/search/bootstrap?${params.toString()}`);
  },
  financeCollection: (days = 30, page = 0, size = 50) => {
    const params = new URLSearchParams({ days, page, size });
    return request(`/api/v1/backoffice/finance/collection?${params.toString()}`);
  }
};
