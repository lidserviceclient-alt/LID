import { useState } from "react";
import { Check, X } from "lucide-react";
import Badge from "../../../components/ui/Badge.jsx";
import Button from "../../../components/ui/Button.jsx";
import Card from "../../../components/ui/Card.jsx";
import Input from "../../../components/ui/Input.jsx";
import Label from "../../../components/ui/Label.jsx";
import Textarea from "../../../components/ui/Textarea.jsx";
import { backofficeApi } from "../../../services/api.js";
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

function DocumentLink({ label, url }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 px-3 py-2">
      <div className={`${WRAP_TEXT} text-sm font-medium text-foreground`}>{label}</div>
      {url ? (
        <a className="shrink-0 text-xs font-medium text-primary underline" href={url} target="_blank" rel="noreferrer">
          Ouvrir
        </a>
      ) : (
        <span className="shrink-0 text-xs text-muted-foreground">Non fourni</span>
      )}
    </div>
  );
}

/**
 * Onglet « Vérification » de la fiche : pièces du dossier, contrat, décision (valider, valider par dérogation réservée
 * au super administrateur, refuser). `detail` : vue administrateur des paramètres du partenaire ; `onChanged` est
 * appelé après une décision (la fiche se recharge).
 */
export default function PartnerVerificationPanel({ partnerId, detail, blocked, onChanged }) {
  const [action, setAction] = useState(null);
  const [rejectComment, setRejectComment] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [overrideTyped, setOverrideTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const missingItems = Array.isArray(detail?.missingVerificationItems) ? detail.missingVerificationItems : [];
  const verified = detail?.registrationStatus === "VERIFIED";
  const needsOverride = !verified && missingItems.length > 0;
  const overrideReasonOk = overrideReason.trim().length >= OVERRIDE_REASON_MIN;
  const overrideTypedOk = overrideTyped.trim().toUpperCase() === OVERRIDE_CONFIRM_WORD;
  const overrideAllowed = canOverrideDocuments();

  const open = (next) => {
    setAction(next);
    setError("");
    setNotice("");
    setOverrideReason("");
    setOverrideTyped("");
  };

  const approve = async () => {
    setBusy(true);
    setError("");
    try {
      if (needsOverride) {
        if (!overrideAllowed || !overrideReasonOk || !overrideTypedOk) return;
        await backofficeApi.approvePartner(partnerId, { overrideMissingDocuments: true, reason: overrideReason.trim() });
      } else {
        await backofficeApi.approvePartner(partnerId);
      }
      setAction(null);
      setNotice("Partenaire validé : sa boutique et ses produits en ligne sont visibles sur le site.");
      onChanged?.();
    } catch (err) {
      const details = Array.isArray(err?.errorDetails) && err.errorDetails.length > 0 ? ` (${err.errorDetails.join(", ")})` : "";
      setError(`${err?.message || "Validation impossible."}${err?.errorKey === "PARTNER_DOCUMENTS_MISSING" ? "" : details}`);
    } finally {
      setBusy(false);
    }
  };

  const reject = async () => {
    setBusy(true);
    setError("");
    try {
      await backofficeApi.rejectPartner(partnerId, { comment: rejectComment });
      setAction(null);
      setRejectComment("");
      setNotice("Dossier refusé. Le partenaire voit le motif dans son espace et peut le compléter.");
      onChanged?.();
    } catch (err) {
      setError(err?.message || "Refus impossible.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Statut du dossier</h3>
            <div className="mt-1 flex flex-wrap items-center gap-1">
              <Badge {...statusUi(detail?.registrationStatus)} />
              {detail?.verifiedWithOverride ? (
                <span title={overrideBadgeTitle(detail)} data-testid="override-badge">
                  <Badge label="Validé avec dérogation" variant="warning" />
                </span>
              ) : null}
              {missingItems.length > 0 ? <Badge label={`${missingItems.length} pièce(s) manquante(s)`} variant="warning" /> : <Badge label="Dossier complet" variant="success" />}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" onClick={() => open("reject")} disabled={busy}>
              <X className="mr-2 h-4 w-4" />
              Refuser
            </Button>
            <Button
              onClick={() => open("approve")}
              disabled={busy || verified}
              variant={needsOverride ? "destructive" : "primary"}
              title={verified ? "Déjà validé" : missingItems.length > 0 ? `Pièces manquantes : ${missingItems.join(", ")}` : undefined}
            >
              <Check className="mr-2 h-4 w-4" />
              {verified ? "Déjà validé" : "Valider"}
            </Button>
          </div>
        </div>
        {blocked ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-foreground">
            Ce partenaire est bloqué : même validé, il reste masqué du site tant qu'il n'est pas débloqué (onglet « Statut et blocage »).
          </div>
        ) : null}
        {detail?.registrationReviewComment ? (
          <div className={`text-sm text-muted-foreground ${WRAP_TEXT}`}>
            <span className="font-medium text-foreground">Dernier commentaire de revue : </span>
            {detail.registrationReviewComment}
          </div>
        ) : null}
        {missingItems.length > 0 ? (
          <div className="text-sm">
            <div className="font-medium text-foreground">Pièces manquantes</div>
            <ul className="mt-1 list-disc pl-5 text-muted-foreground">
              {missingItems.map((item) => <li key={item} className={WRAP_TEXT}>{item}</li>)}
            </ul>
          </div>
        ) : null}
        {notice ? <div role="status" className="rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700">{notice}</div> : null}
      </Card>

      {action === "reject" ? (
        <Card className="space-y-3 border-destructive/40 p-4">
          <div className="text-sm font-semibold text-foreground">Confirmer le refus du dossier</div>
          <div className="space-y-2">
            <Label htmlFor="rejectComment">Motif communiqué au partenaire (facultatif)</Label>
            <Textarea
              id="rejectComment"
              rows={3}
              maxLength={REJECT_COMMENT_MAX}
              value={rejectComment}
              onChange={(e) => setRejectComment(e.target.value)}
              placeholder="Ex : pièce d'identité illisible, merci de la renvoyer"
            />
            <p className="text-right text-xs text-muted-foreground">{rejectComment.length} / {REJECT_COMMENT_MAX} caractères</p>
          </div>
          {error ? <div role="alert" className={`text-sm text-destructive ${WRAP_TEXT}`}>{error}</div> : null}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setAction(null)} disabled={busy}>Annuler</Button>
            <Button variant="destructive" onClick={reject} disabled={busy}>{busy ? "Traitement…" : "Confirmer le refus"}</Button>
          </div>
        </Card>
      ) : null}

      {action === "approve" && !needsOverride ? (
        <Card className="space-y-3 p-4">
          <div className="text-sm font-semibold text-foreground">Confirmer la validation</div>
          <p className="text-sm text-muted-foreground">
            Le partenaire pourra publier et vendre : sa boutique et ses produits en ligne apparaîtront sur le site.
          </p>
          {error ? <div role="alert" className={`text-sm text-destructive ${WRAP_TEXT}`}>{error}</div> : null}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setAction(null)} disabled={busy}>Annuler</Button>
            <Button onClick={approve} disabled={busy}>{busy ? "Traitement…" : "Confirmer la validation"}</Button>
          </div>
        </Card>
      ) : null}

      {action === "approve" && needsOverride ? (
        <div data-testid="override-confirm">
        <Card className="space-y-3 border-destructive/50 bg-destructive/5 p-4">
          <div className="text-sm font-semibold text-destructive">Valider un dossier incomplet (dérogation)</div>
          <ul className="max-h-40 list-disc overflow-y-auto pl-5 text-sm text-foreground" data-testid="override-missing-list">
            {missingItems.map((item) => <li key={item} className={WRAP_TEXT}>{item}</li>)}
          </ul>
          <p className="text-sm text-muted-foreground">
            En validant, le partenaire pourra publier, vendre et être payé sans dossier complet. La dérogation est tracée
            (auteur, date, pièces manquantes, motif) ; le motif reste interne.
          </p>
          {!overrideAllowed ? (
            <div role="alert" className="text-sm text-destructive">
              Seul un super administrateur peut valider un dossier incomplet. Demandez-lui de le faire ou faites compléter le dossier.
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <Label htmlFor="overrideReason">Motif de la dérogation (obligatoire, {OVERRIDE_REASON_MIN} caractères minimum)</Label>
                <Textarea id="overrideReason" rows={3} maxLength={OVERRIDE_REASON_MAX} value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} />
                <p className={`text-right text-xs ${overrideReasonOk ? "text-muted-foreground" : "text-destructive"}`}>
                  {overrideReason.trim().length < OVERRIDE_REASON_MIN ? `Encore ${OVERRIDE_REASON_MIN - overrideReason.trim().length} caractère(s) minimum · ` : ""}
                  {overrideReason.length} / {OVERRIDE_REASON_MAX}
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="overrideTyped">Tapez {OVERRIDE_CONFIRM_WORD} pour confirmer</Label>
                <Input id="overrideTyped" value={overrideTyped} onChange={(e) => setOverrideTyped(e.target.value)} placeholder={OVERRIDE_CONFIRM_WORD} autoComplete="off" />
              </div>
            </>
          )}
          {error ? <div role="alert" className={`text-sm text-destructive ${WRAP_TEXT}`}>{error}</div> : null}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setAction(null)} disabled={busy}>Annuler</Button>
            <Button variant="destructive" onClick={approve} disabled={busy || !overrideAllowed || !overrideReasonOk || !overrideTypedOk}>
              {busy ? "Traitement…" : "Valider malgré les pièces manquantes"}
            </Button>
          </div>
        </Card>
        </div>
      ) : null}

      <Card className="space-y-4 p-4">
        <h3 className="text-sm font-semibold text-foreground">Pièces et informations légales</h3>
        <div className="grid gap-3 md:grid-cols-2">
          <DocumentLink label="Pièce d'identité" url={detail?.idDocumentUrl} />
          <DocumentLink label="Registre du commerce (RCCM)" url={detail?.businessRegistrationDocumentUrl} />
          <DocumentLink label="DFE (Déclaration Fiscale d'Existence)" url={detail?.dfeDocumentUrl} />
          <DocumentLink label="NINEA" url={detail?.nineaDocumentUrl} />
        </div>
        <dl className="grid gap-3 text-sm md:grid-cols-3">
          <div><dt className="text-xs text-muted-foreground">N° RCCM</dt><dd className={`font-medium ${WRAP_TEXT}`}>{detail?.rccm || "-"}</dd></div>
          <div><dt className="text-xs text-muted-foreground">N° DFE</dt><dd className={`font-medium ${WRAP_TEXT}`}>{detail?.dfeNumber || "-"}</dd></div>
          <div>
            <dt className="text-xs text-muted-foreground">Contrat de partenariat</dt>
            <dd>
              <Badge label={detail?.contractAccepted ? "Accepté" : "Non accepté"} variant={detail?.contractAccepted ? "success" : "warning"} />
              {detail?.contractAccepted ? (
                <div className="mt-1 text-xs text-muted-foreground">
                  Version {detail.contractVersion || "inconnue (avant traçage)"}
                  {detail.contractAcceptedAt ? ` · le ${formatDate(detail.contractAcceptedAt)}` : ""}
                  {!detail.contractUpToDate ? " · version périmée, ré-acceptation demandée" : ""}
                </div>
              ) : null}
            </dd>
          </div>
        </dl>
      </Card>
    </div>
  );
}
