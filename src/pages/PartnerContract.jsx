import PageSEO from "@/components/PageSEO";
import PartnerContractText, { downloadPartnerContractPdf, printPartnerContract } from "@/components/partner/PartnerContractText.jsx";
import { CONTRACT_VERSION } from "@/assets/data/partnerContract.js";

/** Lecture publique du contrat de partenariat vendeur (avant inscription). */
export default function PartnerContract() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <PageSEO title="Contrat de partenariat vendeur" canonical="/contrat-partenaire" />
      <div className="mb-6 flex items-center justify-end gap-4">
        <button type="button" onClick={() => printPartnerContract()} className="text-sm font-bold text-[#6aa200] hover:underline">Imprimer</button>
        <button type="button" onClick={() => downloadPartnerContractPdf()} className="text-sm font-bold text-[#6aa200] hover:underline">Télécharger PDF (v{CONTRACT_VERSION})</button>
      </div>
      <PartnerContractText className="text-sm text-neutral-700" />
    </div>
  );
}
