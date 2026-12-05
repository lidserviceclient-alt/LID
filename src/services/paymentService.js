import api from './api';

/**
 * @param {string} invoiceToken
 * @param {string} [providerResponseCode] « responsecode » lu sur l'URL de retour du prestataire : transmis seulement
 *   s'il est présent, c'est le backend qui l'interprète.
 */
export const verifyPayment = async (invoiceToken, providerResponseCode) => {
  const code = `${providerResponseCode ?? ''}`.trim();
  const { data } = await api.get(`/api/v1/payments/verify/${encodeURIComponent(invoiceToken)}`,
    code ? { params: { providerResponseCode: code } } : undefined);
  return data;
};

