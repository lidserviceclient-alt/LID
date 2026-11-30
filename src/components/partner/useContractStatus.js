import { useQuery } from '@tanstack/react-query';
import { getPartnerRegistrationAggregate } from '@/services/partnerService';
import { CONTRACT_VERSION } from '@/assets/data/partnerContract.js';

/** Version du contrat acceptée par le partenaire connecté et conformité à la version en vigueur. */
export function useContractStatus() {
  const query = useQuery({
    queryKey: ['partner-contract-status'],
    queryFn: getPartnerRegistrationAggregate,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  const partner = query.data?.partner || null;
  const acceptedVersion = partner?.contractVersion || null;
  const accepted = Boolean(partner?.contractAccepted);
  return {
    ...query,
    partner,
    acceptedVersion,
    acceptedAt: partner?.contractAcceptedAt || null,
    // inconnu tant que la requête n'a pas abouti : pas de bandeau intempestif
    isOutdated: Boolean(partner) && !(accepted && acceptedVersion === CONTRACT_VERSION),
  };
}
