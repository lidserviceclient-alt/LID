import api from "./api";
import { friendlyErrorMessage } from "../utils/errorMessages";

const MEDIA_CACHE_TTL_MS = 10_000;

const mediaCache = new Map();
const mediaRequests = new Map();

function mediaCacheKey({ folder = "", q = "", page = 0, size = 24 } = {}) {
  return JSON.stringify({
    folder: `${folder || ""}`.trim(),
    q: `${q || ""}`.trim(),
    page: Number(page) || 0,
    size: Number(size) || 24,
  });
}

function invalidateMediaCache() {
  mediaCache.clear();
  mediaRequests.clear();
}

/**
 * Message affichable pour un upload refusé (taille, format...). Un ré-upload du même fichier n'est plus une erreur :
 * l'API remplace l'image et renvoie une URL versionnée (?v=...), l'aperçu se met donc à jour tout seul.
 */
export function uploadErrorMessage(error, fallback = "Envoi de l'image impossible. Réessayez.") {
  if (error?.response?.status === 413) {
    return "Image trop volumineuse : réduisez sa taille (10 Mo maximum) puis réessayez.";
  }
  return friendlyErrorMessage(error, fallback);
}

/** Messages des fichiers refusés d'un upload groupé (les autres sont bien enregistrés). */
export function failedUploadsMessage(response) {
  const failed = (Array.isArray(response?.files) ? response.files : []).filter((item) => item && !item.success);
  if (!failed.length) return "";
  return failed
    .map((item) => `${item.originalFilename || "Fichier"} : ${item.errorMessage || "envoi impossible"}`)
    .join(" · ");
}

// Un ré-upload au même emplacement remplace toujours l'image côté API ; « overwrite » n'est gardé que par compatibilité.
export async function uploadFile(file, { folder, overwrite = true } = {}) {
  const form = new FormData();
  form.append("file", file);
  form.append("overwrite", `${overwrite}`);
  if (folder) {
    form.append("folder", folder);
  }
  const res = await api.post("/api/v1/storage/upload", form, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });
  invalidateMediaCache();
  return res?.data;
}

export async function uploadFiles(files, { folder, overwrite = true } = {}) {
  const form = new FormData();
  Array.from(files || []).forEach((file) => form.append("files", file));
  form.append("overwrite", `${overwrite}`);
  if (folder) {
    form.append("folder", folder);
  }
  const res = await api.post("/api/v1/storage/upload-bulk", form, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });
  invalidateMediaCache();
  return res?.data;
}

export async function listMedia({ folder = "", q = "", page = 0, size = 24, force = false } = {}) {
  const key = mediaCacheKey({ folder, q, page, size });
  const cached = mediaCache.get(key);
  if (!force && cached && Date.now() - cached.at < MEDIA_CACHE_TTL_MS) {
    return cached.data;
  }
  if (!force && mediaRequests.has(key)) {
    return mediaRequests.get(key);
  }

  const request = api.get("/api/v1/storage/media", {
    params: {
      ownerScope: "PARTNER",
      folder: folder || undefined,
      q: q || undefined,
      page,
      size,
    },
  }).then((res) => {
    const data = res?.data;
    mediaCache.set(key, { data, at: Date.now() });
    return data;
  }).finally(() => {
    mediaRequests.delete(key);
  });

  mediaRequests.set(key, request);
  return request;
}

export async function deleteFile(objectKey) {
  await api.delete("/api/v1/storage/delete", { params: { objectKey } });
  invalidateMediaCache();
}
