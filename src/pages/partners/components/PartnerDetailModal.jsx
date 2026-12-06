import { useCallback, useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import Badge from "../../../components/ui/Badge.jsx";
import Button from "../../../components/ui/Button.jsx";
import Input from "../../../components/ui/Input.jsx";
import Textarea from "../../../components/ui/Textarea.jsx";
import Modal from "../../../components/ui/Modal.jsx";
import Label from "../../../components/ui/Label.jsx";
import { backofficeApi } from "../../../services/api.js";
import { PartnerLogisticsModeSection } from "../../../components/logistics/LogisticsMode.jsx";
import {
  OVERRIDE_CONFIRM_WORD,
  OVERRIDE_REASON_MAX,
  OVERRIDE_REASON_MIN,
  REJECT_COMMENT_MAX,
  WRAP_TEXT,
  canOverrideDocuments,
  formatDate,
  overrideBadgeTitle,
  statusUi
} from "../partnersUtils.js";

function DocumentPreview({ label, url }) {
  if (!url) {
    return <div className={`text-muted-foreground ${WRAP_TEXT}`}>{label}: -</div>;
  }
  return (
    <div className="min-w-0 rounded-xl border border-border bg-muted/20 p-3">
      <div className="flex items-center justify-between gap-3">
        <div className={`${WRAP_TEXT} text-sm font-semibold text-foreground`}>{label}</div>
        <a className="shrink-0 text-xs font-medium text-primary underline" href={url} target="_blank" rel="noreferrer">
          Ouvrir
        </a>
      </div>
    </div>
  );
}

/**
 * Fiche détaillée d'un partenaire (documents, mode logistique) avec approbation / refus.
 * `partnerId` vide = fermée ; `onChanged` est appelé après une décision ou un changement de mode logistique.
 */
export default function PartnerDetailModal({ partnerId, onClose, onChanged }) {
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [decisionLoading, setDecisionLoading] = useState(false);
  const [rejectComment, setRejectComment] = useState("");
  const [confirmAction, setConfirmAction] = useState(null);
  const [overrideReason, setOverrideReason] = useState("");
  const [overrideTyped, setOverrideTyped] = useState("");
  const [decisionError, setDecisionError] = useState("");

  const resetDecisionForm = () => {
    setOverrideReason("");
    setOverrideTyped("");
    setDecisionError("");
  };

  const loadDetail = useCallback(async (id) => {
    if (!id) return;
    setDetailLoading(true);
    setDetailError("");
    try {
      const res = await backofficeApi.partner(id);
      setDetail(res);
    } catch (err) {
      setDetailError(err?.message || "Impossible de charger le partenaire.");
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    setDetail(null);
    setRejectComment("");
    setConfirmAction(null);
    resetDecisionForm();
    if (partnerId) loadDetail(partnerId);
  }, [partnerId, loadDetail]);

  const closeDetail = () => {
    setDetail(null);
    setRejectComment("");
    setConfirmAction(null);
    resetDecisionForm();
    onClose?.();
  };

  const missingItems = Array.isArray(detail?.missingVerificationItems) ? detail.missingVerificationItems : [];
  // Dossier incomplet et pas encore validé : « Approuver » passe par la confirmation de dérogation.
  const needsOverride = detail?.registrationStatus !== "VERIFIED" && missingItems.length > 0;
  const overrideReasonOk = overrideReason.trim().length >= OVERRIDE_REASON_MIN;
  const overrideTypedOk = overrideTyped.trim().toUpperCase() === OVERRIDE_CONFIRM_WORD;
  const overrideAllowed = canOverrideDocuments();

  const openApprove = () => {
    resetDecisionForm();
    setConfirmAction("approve");
  };

  const approve = async () => {
    if (!partnerId) return;
    setDecisionLoading(true);
    try {
      if (needsOverride) {
        if (!overrideAllowed || !overrideReasonOk || !overrideTypedOk) return;
        await backofficeApi.approvePartner(partnerId, { overrideMissingDocuments: true, reason: overrideReason.trim() });
      } else {
        await backofficeApi.approvePartner(partnerId);
      }
      setConfirmAction(null);
      resetDecisionForm();
      await loadDetail(partnerId);
      onChanged?.();
    } catch (err) {
      // Erreur affichée dans la confirmation (la fiche reste visible) : 400 motif, 403 rôle, 422 pièces manquantes, réseau.
      const details = Array.isArray(err?.errorDetails) && err.errorDetails.length > 0 ? ` (${err.errorDetails.join(", ")})` : "";
      setDecisionError(`${err?.message || "Action impossible."}${err?.errorKey === "PARTNER_DOCUMENTS_MISSING" ? "" : details}`);
    } finally {
      setDecisionLoading(false);
    }
  };

  const reject = async () => {
    if (!partnerId) return;
    setDecisionLoading(true);
    try {
      await backofficeApi.rejectPartner(partnerId, { comment: rejectComment });
      await loadDetail(partnerId);
      onChanged?.();
    } catch (err) {
      setDetailError(err?.message || "Action impossible.");
    } finally {
      setDecisionLoading(false);
      setConfirmAction(null);
    }
  };


  return (
    <Modal
      isOpen={Boolean(partnerId)}
      onClose={closeDetail}
      title="Détails partenaire"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div className="min-w-0 max-w-full break-all text-xs text-muted-foreground font-mono">{partnerId || ""}</div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={closeDetail}>
              Fermer
            </Button>
            <Button
              variant="destructive"
              onClick={() => setConfirmAction("reject")}
              disabled={decisionLoading || detailLoading}
            >
              <X className="mr-2 h-4 w-4" />
              Refuser
            </Button>
            <Button
              onClick={openApprove}
              disabled={decisionLoading || detailLoading || !detail}
              variant={needsOverride ? "destructive" : undefined}
              title={missingItems.length > 0 ? `Pièces manquantes : ${missingItems.join(", ")}` : undefined}
            >
              <Check className="mr-2 h-4 w-4" />
              Approuver
            </Button>
          </div>
        </div>
      }
    >
      {detailLoading ? (
        <div className="text-sm text-muted-foreground">Chargement...</div>
      ) : detailError ? (
        <div className="text-sm text-destructive">{detailError}</div>
      ) : detail ? (
        <div className="space-y-5 min-w-0">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground">Nom</div>
              <div className={`font-semibold text-foreground ${WRAP_TEXT}`}>
                {`${detail.firstName || ""} ${detail.lastName || ""}`.trim() || "-"}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground">Email</div>
              <div className={`font-semibold text-foreground ${WRAP_TEXT}`}>{detail.email || "-"}</div>
            </div>
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground">Téléphone</div>
              <div className={`font-semibold text-foreground ${WRAP_TEXT}`}>{detail.phoneNumber || "-"}</div>
            </div>
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground">Statut</div>
              <div className="mt-1">
                <div className="flex flex-wrap items-center gap-1">
                  <Badge {...statusUi(detail.registrationStatus)} />
                  {detail.verifiedWithOverride ? (
                    <span title={overrideBadgeTitle(detail)} data-testid="override-badge">
                      <Badge label="Validé avec dérogation" variant="warning" />
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground">Boutique</div>
              <div className={`font-semibold text-foreground ${WRAP_TEXT}`}>{detail.shopName || "-"}</div>
            </div>
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground">Catégorie principale</div>
              <div className={`font-semibold text-foreground ${WRAP_TEXT}`}>{detail.mainCategoryId ?? "-"}</div>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground">Adresse</div>
              <div className={`font-semibold text-foreground whitespace-pre-wrap ${WRAP_TEXT}`}>{detail.headOfficeAddress || "-"}</div>
            </div>
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground">Ville / Pays</div>
              <div className={`font-semibold text-foreground ${WRAP_TEXT}`}>
                {[detail.city, detail.country].filter(Boolean).join(" / ") || "-"}
              </div>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground">Contrat</div>
              <Badge label={detail.contractAccepted ? "Accepté" : "Non accepté"} variant={detail.contractAccepted ? "success" : "warning"} />
              {detail.contractAccepted && (
                <div className={`mt-1 text-xs text-muted-foreground ${WRAP_TEXT}`}>
                  Version {detail.contractVersion || "inconnue (avant traçage)"}
                  {detail.contractAcceptedAt ? ` - accepté le ${formatDate(detail.contractAcceptedAt)}` : ""}
                  {!detail.contractUpToDate && " - version périmée, ré-acceptation demandée au partenaire"}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground">Documents</div>
              <div className="mt-2 grid gap-3">
                <DocumentPreview label="Registre commerce" url={detail.businessRegistrationDocumentUrl} />
                <DocumentPreview label="Pièce identité" url={detail.idDocumentUrl} />
                <DocumentPreview label="NINEA" url={detail.nineaDocumentUrl} />
                <DocumentPreview label="DFE (Déclaration Fiscale d'Existence)" url={detail.dfeDocumentUrl} />
              </div>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground">N° DFE</div>
              <div className={`font-semibold text-foreground ${WRAP_TEXT}`}>{detail.dfeNumber || "-"}</div>
            </div>
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground">Pièces de vérification</div>
              {Array.isArray(detail.missingVerificationItems) && detail.missingVerificationItems.length > 0 ? (
                <Badge
                  label={`Manquant : ${detail.missingVerificationItems.join(", ")}`}
                  variant="warning"
                  className="max-w-full whitespace-normal rounded-lg text-left [overflow-wrap:anywhere]"
                />
              ) : (
                <Badge label="Dossier complet" variant="success" />
              )}
            </div>
          </div>

          <PartnerLogisticsModeSection partnerId={detail.partnerId || partnerId} onChanged={() => onChanged?.()} />

          {confirmAction === "reject" ? (
            <div className="min-w-0 rounded-lg border border-border bg-muted/30 p-4 space-y-3">
              <div className="text-sm font-semibold text-foreground">Confirmer le refus</div>
              <div className="space-y-2">
                <Label htmlFor="rejectComment">Motif (optionnel)</Label>
                <Textarea
                  id="rejectComment"
                  rows={3}
                  maxLength={REJECT_COMMENT_MAX}
                  value={rejectComment}
                  onChange={(e) => setRejectComment(e.target.value)}
                  placeholder="Ex: documents incomplets"
                  aria-describedby="rejectComment-count"
                />
                <p id="rejectComment-count" className="text-right text-xs text-muted-foreground">
                  {rejectComment.length} / {REJECT_COMMENT_MAX} caractères
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" onClick={() => setConfirmAction(null)} disabled={decisionLoading}>
                  Annuler
                </Button>
                <Button variant="destructive" onClick={reject} disabled={decisionLoading}>
                  {decisionLoading ? "Traitement..." : "Confirmer"}
                </Button>
              </div>
            </div>
          ) : null}

          {confirmAction === "approve" && !needsOverride ? (
            <div className="min-w-0 rounded-lg border border-border bg-muted/30 p-4 space-y-3">
              <div className="text-sm font-semibold text-foreground">Confirmer l’approbation</div>
              {decisionError ? <div role="alert" className="text-sm text-destructive break-words [overflow-wrap:anywhere]">{decisionError}</div> : null}
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" onClick={() => setConfirmAction(null)} disabled={decisionLoading}>
                  Annuler
                </Button>
                <Button onClick={approve} disabled={decisionLoading}>
                  {decisionLoading ? "Traitement..." : "Confirmer"}
                </Button>
              </div>
            </div>
          ) : null}

          {confirmAction === "approve" && needsOverride ? (
            <div className="min-w-0 rounded-lg border border-destructive/50 bg-destructive/5 p-4 space-y-3" data-testid="override-confirm">
              <div className="text-sm font-semibold text-destructive">Valider un dossier incomplet (dérogation)</div>
              <div className="text-sm text-foreground">Pièces manquantes :</div>
              <ul className="max-h-40 min-w-0 overflow-y-auto list-disc pl-5 text-sm text-foreground" data-testid="override-missing-list">
                {missingItems.map((item) => (
                  <li key={item} className="break-words [overflow-wrap:anywhere]">{item}</li>
                ))}
              </ul>
              <div className="text-sm text-muted-foreground break-words">
                Attention : en validant, le partenaire pourra publier des produits, vendre et être payé (reversements) sans dossier complet.
                La dérogation est tracée (auteur, date, pièces manquantes, motif) et le dossier restera marqué « Validé avec dérogation ».
                Le motif reste interne et n’est pas communiqué au partenaire.
              </div>
              {!overrideAllowed ? (
                <div role="alert" className="text-sm text-destructive break-words">
                  Seul un super administrateur peut valider un dossier incomplet. Demandez-lui de le faire ou faites compléter le dossier.
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="overrideReason">Motif de la dérogation (obligatoire, {OVERRIDE_REASON_MIN} caractères minimum)</Label>
                    <Textarea
                      id="overrideReason"
                      rows={3}
                      maxLength={OVERRIDE_REASON_MAX}
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder="Ex: dossier papier reçu en main propre, scan à venir"
                      aria-describedby="overrideReason-count"
                    />
                    <p id="overrideReason-count" className={`text-right text-xs ${overrideReasonOk ? "text-muted-foreground" : "text-destructive"}`}>
                      {overrideReason.trim().length < OVERRIDE_REASON_MIN
                        ? `Encore ${OVERRIDE_REASON_MIN - overrideReason.trim().length} caractère(s) minimum · `
                        : ""}
                      {overrideReason.length} / {OVERRIDE_REASON_MAX}
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="overrideTyped">Tapez {OVERRIDE_CONFIRM_WORD} pour confirmer</Label>
                    <Input
                      id="overrideTyped"
                      value={overrideTyped}
                      onChange={(e) => setOverrideTyped(e.target.value)}
                      placeholder={OVERRIDE_CONFIRM_WORD}
                      autoComplete="off"
                    />
                  </div>
                </>
              )}
              {decisionError ? <div role="alert" className="text-sm text-destructive break-words [overflow-wrap:anywhere]">{decisionError}</div> : null}
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" onClick={() => setConfirmAction(null)} disabled={decisionLoading}>
                  Annuler
                </Button>
                <Button
                  variant="destructive"
                  onClick={approve}
                  disabled={decisionLoading || !overrideAllowed || !overrideReasonOk || !overrideTypedOk}
                >
                  {decisionLoading ? "Traitement..." : "Valider malgré les pièces manquantes"}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="text-sm text-muted-foreground">Aucun contenu.</div>
      )}
    </Modal>
  );
}
