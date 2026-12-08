import api from "./api";

const BASE = "/api/v1/backoffice/partners/me/settings";

export async function getMyPartnerSettings() {
  const res = await api.get(BASE);
  return res?.data;
}

export async function getMyPartnerSettingsCollection() {
  const res = await api.get(`${BASE}/collection`);
  return res?.data;
}

export async function updateMyPartnerSettings(payload) {
  const res = await api.put(BASE, payload);
  return res?.data;
}

const PAYOUT = "/api/v1/backoffice/partners/me/payout-settings";

/** Mode de retrait des versements : { payoutWithdrawMode, payoutEnabled, suggestedWithdrawMode, operatorMismatch }. */
export async function getMyPayoutSettings() {
  const res = await api.get(PAYOUT);
  return res?.data;
}

/** { payoutWithdrawMode, phoneNumber } : le mode est vérifié contre le numéro saisi dans le même formulaire. */
export async function updateMyPayoutSettings(payload) {
  const res = await api.put(PAYOUT, payload);
  return res?.data;
}
