// Messages d'erreur conviviaux : un message technique du backend ne doit jamais atteindre le client.

const RESOURCE_LABELS = {
  payment: { noun: 'ce paiement', hint: true },
  order: { noun: 'cette commande', hint: true },
  article: { noun: 'cet article', hint: false },
  product: { noun: 'ce produit', hint: false },
  customer: { noun: 'ce compte', hint: false },
  partner: { noun: 'ce vendeur', hint: false },
  category: { noun: 'cette catégorie', hint: false },
  address: { noun: 'cette adresse', hint: false },
};

const PAYMENT_NOT_FOUND_HELP = ' Si vous avez été débité, ne payez pas une seconde fois : contactez-nous avec votre numéro de commande.';

// Motifs révélant un message technique (à ne jamais afficher tel quel).
const TECHNICAL_PATTERNS = [
  /resource\s+\S+\s+not\s+found/i,
  /field\s+\S+\s+equals\s+to/i,
  /\bequals to\b/i,
  /exception/i,
  /\bat\s+[\w$.]+\(.*\)/,
  /stack\s*trace/i,
  /\bnull\s*pointer/i,
  /sql|jdbc|hibernate|constraint|duplicate key|could not execute/i,
  /status code \d{3}/i,
  /request failed/i,
  /network\s*error/i,
  /timeout of \d+/i,
  /\bECONN\w+|\bERR_\w+/,
  /<\/?[a-z][\s\S]*>/i,
  /^\s*[{[]/,
  /[?&]merchantId=/i,
  /\bLID-[0-9A-F]{8,}/i,
  // Messages bruts de désérialisation JSON (Jackson) : « JSON parse error: Cannot map `null` into type `boolean`… »
  /json parse error|cannot (map|deserialize|construct|coerce)|deserializationfeature|FAIL_ON_|`\w+`/i,
];

/** Connexion refusée : compte bloqué par l'administration LID. */
export const ACCOUNT_BLOCKED_ERROR_KEY = 'ACCOUNT_BLOCKED';
const ACCOUNT_BLOCKED_MESSAGE = "Votre compte est suspendu. Contactez l'équipe LID pour plus d'informations.";

/** Code renvoyé quand un article appartient à une boutique fermée (vendeur bloqué ou pas encore validé par LID). */
export const SELLER_UNAVAILABLE_ERROR_KEY = 'PARTNER_NOT_VERIFIED';
const SELLER_UNAVAILABLE_MESSAGE =
  "Un article de votre panier n'est plus disponible à la vente : la boutique du vendeur n'est pas ouverte actuellement. Retirez-le de votre panier pour continuer.";

/** Code renvoyé par l'API quand le corps JSON est illisible (champ manquant, null ou mal formé). */
export const INVALID_REQUEST_BODY = 'INVALID_REQUEST_BODY';

const INVALID_PARAMS_MESSAGE = 'Certains paramètres sont invalides. Vérifiez les informations saisies puis réessayez.';

/**
 * Message métier pour une requête refusée en 400 : champ en cause (libellé lisible si fourni) quand l'API le précise.
 * @param {*} data corps d'erreur de l'API ({ errorKey, errorDetails, errorMessage })
 * @param {Record<string, string>} [fieldLabels] libellés métier par nom de champ (ex. { mainCategoryId: 'Catégorie principale' })
 */
function invalidParamsMessage(data, fieldLabels = {}) {
  const field = Array.isArray(data?.errorDetails) ? `${data.errorDetails[0] ?? ''}`.trim() : '';
  if (!field) return INVALID_PARAMS_MESSAGE;
  const rootField = field.split(/[.[]/)[0];
  const label = fieldLabels[field] || fieldLabels[rootField] || field;
  return `Certains paramètres sont invalides : le champ « ${label} » est manquant ou mal formé. Vérifiez la saisie puis réessayez.`;
}

export function isTechnicalMessage(message) {
  const text = `${message ?? ''}`.trim();
  if (!text) return true;
  if (text.length > 200) return true;
  return TECHNICAL_PATTERNS.some((re) => re.test(text));
}

function notFoundMessage(rawMessage) {
  const match = /resource\s+(\w+)\s+not\s+found/i.exec(`${rawMessage ?? ''}`);
  const key = match ? match[1].toLowerCase() : '';
  const info = RESOURCE_LABELS[key];
  if (key === 'payment') {
    return `Nous n'avons pas retrouvé ce paiement.${PAYMENT_NOT_FOUND_HELP}`;
  }
  if (key === 'order') {
    return `Nous n'avons pas retrouvé cette commande.${PAYMENT_NOT_FOUND_HELP}`;
  }
  if (info) return `Nous n'avons pas retrouvé ${info.noun}. Il a peut-être été supprimé ou n'est plus disponible.`;
  return "Nous n'avons pas retrouvé l'élément demandé. Il a peut-être été supprimé ou n'est plus disponible.";
}

/**
 * Convertit n'importe quelle erreur (axios, Error, string) en message français affichable.
 * @param {*} err erreur capturée
 * @param {string} fallback message par défaut (contexte métier) si rien de mieux
 * @param {{ allowServerMessage?: boolean, fieldLabels?: Record<string, string> }} [options] autorise le message
 *   serveur s'il n'est pas technique (4xx) ; libellés métier des champs pour les 400 « corps invalide »
 */
export function friendlyErrorMessage(err, fallback = 'Une erreur est survenue. Veuillez réessayer.', options = {}) {
  const { allowServerMessage = true, fieldLabels } = options;
  const status = err?.response?.status ?? err?.status;
  const data = err?.response?.data;
  const serverMessage =
    (typeof data === 'string' ? data : null) ||
    data?.errorMessage || data?.message || data?.error || '';
  const rawMessage = `${serverMessage || err?.message || (typeof err === 'string' ? err : '')}`;

  if (/resource\s+\S+\s+not\s+found/i.test(rawMessage)) return notFoundMessage(rawMessage);
  if (status === 429) return 'Trop de requêtes en peu de temps. Patientez un instant puis réessayez.';
  if (status >= 500) return 'Un problème est survenu de notre côté, réessayez dans un instant.';
  if (status === 401) return 'Votre session a expiré. Veuillez vous reconnecter.';
  // Compte suspendu par LID (client ou vendeur bloqué) : message dédié, sans motif interne.
  if (status === 403 && data?.errorKey === ACCOUNT_BLOCKED_ERROR_KEY) return ACCOUNT_BLOCKED_MESSAGE;
  if (status === 403) return "Vous n'avez pas l'autorisation d'effectuer cette action.";
  if (status === 404) return "Nous n'avons pas retrouvé l'élément demandé. Il a peut-être été supprimé ou n'est plus disponible.";
  if (!err?.response && (err?.code === 'ECONNABORTED' || /timeout/i.test(rawMessage))) {
    return 'Le serveur met trop de temps à répondre. Vérifiez votre connexion et réessayez.';
  }
  if (!err?.response && (err?.request || err?.code === 'ERR_NETWORK' || /network\s*error|failed to fetch/i.test(rawMessage))) {
    return 'Connexion impossible. Vérifiez votre connexion internet et réessayez.';
  }
  if (status === 400 && data?.errorKey === INVALID_REQUEST_BODY) return invalidParamsMessage(data, fieldLabels);
  // Article d'un vendeur bloqué ou non validé : message métier du serveur, ou message clair s'il est trop long.
  if (data?.errorKey === SELLER_UNAVAILABLE_ERROR_KEY) {
    return serverMessage && !isTechnicalMessage(serverMessage) ? `${serverMessage}`.trim() : SELLER_UNAVAILABLE_MESSAGE;
  }
  if (allowServerMessage && status >= 400 && status < 500 && serverMessage && !isTechnicalMessage(serverMessage)) {
    return `${serverMessage}`.trim();
  }
  // 400 au message technique (ancienne API, désérialisation…) : jamais le message brut, toujours un message métier.
  if (status === 400 && serverMessage) return invalidParamsMessage(data, fieldLabels);
  return fallback;
}

/** Extrait le jeton LID-… d'une valeur brute (supprime tout suffixe « ?merchantId=… » ou « &… »). */
export function sanitizePaymentToken(raw) {
  const value = `${raw ?? ''}`.trim();
  if (!value) return '';
  return value.split(/[?&#\s]/)[0].trim();
}

/** Valeur d'un paramètre collé au jeton par le prestataire (« token=LID-…?merchantId=… »). */
function readFromRawToken(rawToken, name) {
  const m = new RegExp(`[?&]${name}=([^&#\\s]+)`, 'i').exec(rawToken);
  if (!m) return '';
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return '';
  }
}

/**
 * Lit token, merchantId et responsecode depuis les paramètres, même si le prestataire a collé « ?merchantId=… » au
 * jeton. Le responsecode n'est pas interprété ici : il est transmis tel quel au backend, qui décide.
 */
export function readPaymentReturnParams(params) {
  const rawToken = params.get('token') || params.get('invoice_token') || params.get('invoiceToken') || '';
  const merchantId = params.get('merchantId') || params.get('merchant_id') || readFromRawToken(rawToken, 'merchantId');
  const responseCode = params.get('responsecode') || params.get('responseCode') || readFromRawToken(rawToken, 'responsecode');
  return {
    token: sanitizePaymentToken(rawToken),
    merchantId: `${merchantId}`.trim(),
    responseCode: `${responseCode}`.trim(),
  };
}
