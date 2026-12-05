import api, { refreshAccessToken, isDefinitiveRefreshFailure } from './api';
import { setAccessToken, clearAccessToken, getAccessTokenPayload, hasValidAccessToken, hasSessionHint } from './auth';
import { clearCustomerSessionCache } from './sessionCleanup';

const profileCache = new Map();
const PROFILE_CACHE_TTL_MS = 60 * 1000;

/**
 * Service centralisant toute la logique d'authentification et de gestion utilisateur.
 * (Connexion, Déconnexion, Données de l'utilisateur)
 */

/**
 * Connecte l'utilisateur via le token Google et sauvegarde la session.
 * @param {string} idToken - Le token d'identité fourni par Google.
 * @returns {Promise<Object>} La réponse du serveur incluant l'accessToken.
 */
export const loginWithGoogle = async (idToken) => {
  const { data } = await api.post(
    "/api/v1/auth/login",
    null,
    { headers: { Authorization: `Bearer ${idToken}` }, timeout: 30000 }
  );
  
  if (data?.accessToken) {
    setAccessToken(data.accessToken);
  }
  return data;
};

/**
 * Inscription client par email + mot de passe : ouvre la session (access token + cookie refresh_token),
 * exactement comme la connexion Google.
 */
export const registerCustomer = async ({ firstName, lastName, email, password }) => {
  const { data } = await api.post(
    "/api/v1/auth/register/customer",
    { firstName, lastName, email, password },
    { timeout: 30000 }
  );
  if (data?.accessToken) {
    setAccessToken(data.accessToken);
  }
  return data;
};

/** Confirme l'adresse e-mail avec le code reçu à l'inscription et ouvre la session. */
export const verifyCustomerEmail = async ({ email, code }) => {
  const { data } = await api.post(
    "/api/v1/auth/register/customer/verify",
    { email, code },
    { timeout: 30000 }
  );
  if (data?.accessToken) {
    setAccessToken(data.accessToken);
  }
  return data;
};

/** Renvoie le code de confirmation (réponse toujours identique côté serveur). */
export const resendCustomerEmailVerification = async (email) => {
  const { data } = await api.post("/api/v1/auth/register/customer/resend", { email });
  return data;
};

/** Connexion client par email + mot de passe (mêmes jetons que Google). */
export const loginCustomerLocal = async ({ email, password }) => {
  const { data } = await api.post(
    "/api/v1/auth/login/customer/local",
    { email, password },
    { timeout: 30000 }
  );
  if (data?.accessToken) {
    setAccessToken(data.accessToken);
  }
  return data;
};

export const loginPartnerLocal = async ({ email, password }) => {
  const { data } = await api.post("/api/v1/auth/login/local/partner", { email, password }, { timeout: 30000 });
  if (data?.accessToken) {
    setAccessToken(data.accessToken);
  }
  return data;
};

export const storeAccessToken = (token) => {
  setAccessToken(token);
};
/**
 * Déconnecte l'utilisateur : appel API pour invalider la session serveur
 * puis nettoyage du token local.
 */
export const logout = async () => {
  try {
    await api.post('/api/v1/auth/logout');
  } catch (error) {
    // On log l'erreur mais on procède quand même au nettoyage local
    console.warn('Erreur lors de la déconnexion serveur (token peut-être déjà expiré):', error);
  } finally {
    profileCache.clear();
    clearCustomerSessionCache();
    clearAccessToken();
  }
};

/**
 * Récupère le profil complet de l'utilisateur depuis l'API.
 * Vérifie le rôle de l'utilisateur avant de requêter l'endpoint approprié.
 * @param {string} userId - L'identifiant unique de l'utilisateur (sub).
 * @returns {Promise<Object>} Les données du profil utilisateur.
 */
export const getUserProfile = async (userId) => {
  const encodedUserId = encodeURIComponent(userId);
  const currentUser = getCurrentUserPayload();
  
  // Vérifier si l'utilisateur a le rôle PARTNER
  const hasPartnerRole = Array.isArray(currentUser?.roles) && 
    currentUser.roles.some(r => r === "PARTNER" || r === "ROLE_PARTNER");

  // Si l'utilisateur n'a pas le rôle PARTNER, récupérer directement le profil client
  if (!hasPartnerRole) {
    const { data } = await api.get(`/api/v1/customers/${encodedUserId}`);
    return data;
  }

  // Si l'utilisateur a le rôle PARTNER, essayer partenaire en premier
  try {
    const { data } = await api.get(`/api/v1/partners/${encodedUserId}`);
    return data;
  } catch (error) {
    const status = error?.response?.status;
    if (status === 404 || status === 403) {
      const { data } = await api.get(`/api/v1/customers/${encodedUserId}`);
      return data;
    }
    throw error;
  }
};

export const getCachedUserProfile = async (userId, { force = false } = {}) => {
  if (!userId) {
    return null;
  }

  const cacheKey = `${userId}`;
  const now = Date.now();
  const cached = profileCache.get(cacheKey);

  if (!force && cached?.data && now - cached.timestamp < PROFILE_CACHE_TTL_MS) {
    return cached.data;
  }

  if (!force && cached?.promise) {
    return await cached.promise;
  }

  const promise = getUserProfile(userId)
    .then((data) => {
      profileCache.set(cacheKey, { data, timestamp: Date.now(), promise: null });
      return data;
    })
    .catch((error) => {
      profileCache.delete(cacheKey);
      throw error;
    });

  profileCache.set(cacheKey, { data: cached?.data || null, timestamp: cached?.timestamp || 0, promise });
  return await promise;
};

export const primeUserProfileCache = (userId, profile) => {
  if (!userId || !profile) return;
  profileCache.set(`${userId}`, { data: profile, timestamp: Date.now(), promise: null });
};

/** Oublie le profil en cache (ex. après passage client -> partenaire) pour que statut et rôles soient relus. */
export const invalidateUserProfileCache = (userId) => {
  if (userId) profileCache.delete(`${userId}`);
  else profileCache.clear();
};

export const updateUserProfile = async (userId, payload) => {
  const encodedUserId = encodeURIComponent(userId);
  const { data } = await api.put(`/api/v1/customers/${encodedUserId}`, payload);
  return data;
};


/**
 * Récupère les informations de l'utilisateur actuel à partir du token stocké.
 * @returns {Object|null} Le payload décodé du token ou null si non connecté.
 */
export const getCurrentUserPayload = () => {
  return getAccessTokenPayload();
};

/**
 * Vérifie si un utilisateur est actuellement connecté.
 * @returns {boolean} True si un token valide existe.
 */
export const isAuthenticated = () => {
  return hasValidAccessToken();
};

/**
 * Tente de rafraîchir le token de session.
 * Utile après un changement de rôle (ex: Customer -> Partner).
 * @returns {Promise<boolean>} True si le refresh a réussi.
 */
export const refreshSession = async () => {
  const result = await refreshSessionDetailed();
  return result === 'ok';
};

/**
 * Variante détaillée : 'ok' | 'none' (aucun indice de session, aucun appel) |
 * 'denied' (401/403 définitif, session vidée) | 'transient' (429/5xx/réseau après réessais, session conservée).
 */
export const refreshSessionDetailed = async () => {
  if (!hasSessionHint()) return 'none';
  try {
    await refreshAccessToken();
    return 'ok';
  } catch (error) {
    if (isDefinitiveRefreshFailure(error)) {
      clearAccessToken();
      return 'denied';
    }
    return 'transient';
  }
};

export const requestPasswordReset = async (email) => {
  const { data } = await api.post('/api/v1/auth/password/forgot', { email });
  return data;
};

export const verifyPasswordResetCode = async (email, code) => {
  await api.post('/api/v1/auth/password/verify', { email, code });
};

export const resetPasswordWithCode = async ({ email, code, newPassword }) => {
  await api.post('/api/v1/auth/password/reset', { email, code, newPassword });
};
