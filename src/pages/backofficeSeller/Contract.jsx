import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FileText, Printer, Download, CheckCircle2, AlertTriangle } from 'lucide-react';
import PageSEO from '@/components/PageSEO';
import PartnerContractText, { downloadPartnerContractPdf, printPartnerContract } from '@/components/partner/PartnerContractText.jsx';
import { useContractStatus } from '@/components/partner/useContractStatus';
import { acceptPartnerContract } from '@/services/partnerService';
import { CONTRACT_EFFECTIVE_DATE, CONTRACT_VERSION } from '@/assets/data/partnerContract.js';

const formatDate = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
};

/** Espace partenaire : relecture du contrat officiel, version acceptée, ré-acceptation si le contrat a changé. */
export default function Contract() {
  const queryClient = useQueryClient();
  const { isLoading, isOutdated, acceptedVersion, acceptedAt } = useContractStatus();
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const accept = async () => {
    setSaving(true);
    setError('');
    try {
      await acceptPartnerContract(CONTRACT_VERSION);
      await queryClient.invalidateQueries({ queryKey: ['partner-contract-status'] });
      setChecked(false);
    } catch (e) {
      setError(e?.response?.data?.message || "L'acceptation a échoué. Rechargez la page et réessayez.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <PageSEO title="Contrat de partenariat" noindex />
      <div className={`rounded-2xl border p-4 flex items-start gap-3 ${isOutdated ? 'bg-amber-50 border-amber-200' : 'bg-white border-gray-200'}`}>
        {isOutdated ? <AlertTriangle className="text-amber-600 mt-0.5" size={20} /> : <CheckCircle2 className="text-[#6aa200] mt-0.5" size={20} />}
        <div className="text-sm text-gray-700">
          {isLoading ? 'Chargement...' : isOutdated ? (
            <>
              <p className="font-semibold text-gray-900">Une nouvelle version du contrat est en vigueur (v{CONTRACT_VERSION}, au {CONTRACT_EFFECTIVE_DATE}).</p>
              <p>{acceptedVersion ? `Vous avez accepté la version ${acceptedVersion}.` : "Aucune acceptation enregistrée."} Merci de relire le contrat ci-dessous puis de l'accepter.</p>
            </>
          ) : (
            <>
              <p className="font-semibold text-gray-900">Contrat accepté : version {acceptedVersion}</p>
              {formatDate(acceptedAt) && <p>Accepté le {formatDate(acceptedAt)}.</p>}
            </>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-bold text-sm"><FileText size={16} className="text-[#6aa200]" /> Contrat de partenariat vendeur - v{CONTRACT_VERSION}</div>
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => printPartnerContract()} className="text-xs font-bold text-[#6aa200] hover:underline flex items-center gap-1"><Printer size={14} /> Imprimer</button>
            <button type="button" onClick={() => downloadPartnerContractPdf()} className="text-xs font-bold text-[#6aa200] hover:underline flex items-center gap-1"><Download size={14} /> Télécharger PDF</button>
          </div>
        </div>
        <PartnerContractText className="p-6 text-sm text-neutral-700" />
      </div>

      {isOutdated && !isLoading && (
        <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-3">
          <label className="flex items-start gap-3 cursor-pointer text-sm text-gray-700">
            <input type="checkbox" className="mt-1" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
            <span>Je certifie avoir lu et j'accepte le <strong>Contrat de partenariat vendeur marketplace</strong> (version {CONTRACT_VERSION}) ainsi que ses annexes.</span>
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button type="button" disabled={!checked || saving} onClick={accept}
            className="px-4 py-2 rounded-xl bg-black text-white text-sm font-semibold disabled:opacity-40">
            {saving ? 'Enregistrement...' : "J'accepte la nouvelle version"}
          </button>
        </div>
      )}
    </div>
  );
}
