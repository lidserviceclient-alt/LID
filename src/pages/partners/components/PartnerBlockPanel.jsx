import { useState } from "react";
import { Ban, ShieldCheck } from "lucide-react";
import Badge from "../../../components/ui/Badge.jsx";
import Button from "../../../components/ui/Button.jsx";
import Card from "../../../components/ui/Card.jsx";
import Label from "../../../components/ui/Label.jsx";
import Modal from "../../../components/ui/Modal.jsx";
import Textarea from "../../../components/ui/Textarea.jsx";
import { backofficeApi } from "../../../services/api.js";
import {
  BLOCK_REASON_MAX,
  BLOCK_REASON_MIN,
  WRAP_TEXT,
  formatDate,
  historyEventUi,
  partnerActionErrorMessage
} from "../partnersUtils.js";

/**
 * Onglet « Statut et blocage » : état actuel (bloqué ou non, motif, date, auteur), action Bloquer / Débloquer avec
 * confirmation dans une fenêtre, et historique des décisions. `onChanged(profile)` reçoit la fiche à jour.
 */
export default function PartnerBlockPanel({ partnerId, profile, onChanged, onReload }) {
  const [dialog, setDialog] = useState(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const blocked = Boolean(profile?.blocked);
  const history = Array.isArray(profile?.history) ? profile.history : [];
  const reasonLength = reason.trim().length;
  const reasonOk = !blocked ? reasonLength >= BLOCK_REASON_MIN : true;

  const openDialog = () => {
    setDialog(blocked ? "unblock" : "block");
    setReason("");
    setError("");
    setNotice("");
  };

  const close = () => {
    if (busy) return;
    setDialog(null);
  };

  const submit = async () => {
    if (!reasonOk) return;
    setBusy(true);
    setError("");
    try {
      const next = dialog === "block"
        ? await backofficeApi.blockPartner(partnerId, reason.trim())
        : await backofficeApi.unblockPartner(partnerId, reason.trim());
      setDialog(null);
      setNotice(dialog === "block"
        ? "Partenaire bloqué : sa boutique et ses produits ne sont plus visibles sur le site."
        : "Partenaire débloqué : sa boutique et ses produits sont de nouveau visibles (s'il est validé).");
      onChanged?.(next);
    } catch (err) {
      setError(partnerActionErrorMessage(err));
      if (err?.errorKey === "PARTNER_ALREADY_BLOCKED" || err?.errorKey === "PARTNER_NOT_BLOCKED") onReload?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className={`space-y-3 p-4 ${blocked ? "border-destructive/40 bg-destructive/5" : ""}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              {blocked ? <Ban className="h-4 w-4 text-destructive" /> : <ShieldCheck className="h-4 w-4 text-emerald-600" />}
              {blocked ? "Partenaire bloqué" : "Partenaire non bloqué"}
            </h3>
            {blocked ? (
              <>
                <p className={`text-sm text-foreground ${WRAP_TEXT}`}><span className="font-medium">Motif : </span>{profile?.blockedReason || "-"}</p>
                <p className="text-xs text-muted-foreground">
                  Depuis le {formatDate(profile?.blockedAt)}
                  {profile?.blockedByName || profile?.blockedBy ? ` · par ${profile.blockedByName || profile.blockedBy}` : ""}
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                {profile?.visibleInShop ? "Sa boutique et ses produits en ligne sont visibles sur le site." : "Non visible sur le site tant que son dossier n'est pas validé."}
              </p>
            )}
          </div>
          <Button variant={blocked ? "outline" : "destructive"} onClick={openDialog}>
            {blocked ? "Débloquer" : "Bloquer le partenaire"}
          </Button>
        </div>
        {notice ? <div role="status" className="rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700">{notice}</div> : null}
        {error && !dialog ? <div role="alert" className={`text-sm text-destructive ${WRAP_TEXT}`}>{error}</div> : null}
      </Card>

      <Card className="space-y-3 p-4">
        <h3 className="text-sm font-semibold text-foreground">Historique des décisions</h3>
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune décision enregistrée depuis la mise en place de l'historique.</p>
        ) : (
          <ol className="divide-y divide-border rounded-lg border border-border">
            {history.map((event) => {
              const ui = historyEventUi(event.type);
              return (
                <li key={event.id} className="space-y-1 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Badge label={ui.label} variant={ui.variant} />
                    <span className="text-xs text-muted-foreground">
                      {formatDate(event.at)}{event.actorName || event.actorId ? ` · ${event.actorName || event.actorId}` : ""}
                    </span>
                  </div>
                  {event.reason ? <p className={`text-sm text-foreground ${WRAP_TEXT}`}>{event.reason}</p> : null}
                </li>
              );
            })}
          </ol>
        )}
      </Card>

      <Modal
        isOpen={Boolean(dialog)}
        onClose={close}
        title={dialog === "block" ? "Bloquer ce partenaire ?" : "Débloquer ce partenaire ?"}
        footer={
          <div className="flex w-full flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={close} disabled={busy}>Annuler</Button>
            <Button variant={dialog === "block" ? "destructive" : "primary"} onClick={submit} disabled={busy || !reasonOk}>
              {busy ? "Traitement…" : dialog === "block" ? "Confirmer le blocage" : "Confirmer le déblocage"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4 text-sm">
          {dialog === "block" ? (
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              <li>La boutique disparaît de la liste des boutiques et sa page publique n'est plus accessible.</li>
              <li>Ses produits ne sont plus visibles (catalogue, recherche, accueil, fiches) ni achetables ; les paniers qui les contiennent sont refusés à la commande.</li>
              <li>Le partenaire ne peut plus se connecter à son espace.</li>
              <li>Rien n'est supprimé : produits, commandes passées, livraisons, remboursements et reversements en cours ne sont pas modifiés. Sa position d'affichage reste réservée.</li>
            </ul>
          ) : (
            <p className="text-muted-foreground">
              Le partenaire peut de nouveau se connecter ; sa boutique et ses produits en ligne réapparaissent sur le site
              (s'il est validé), à l'identique.
            </p>
          )}
          <div className="space-y-2">
            <Label htmlFor="partner-block-reason">
              {dialog === "block" ? `Motif du blocage (obligatoire, ${BLOCK_REASON_MIN} caractères minimum, interne)` : "Commentaire (facultatif)"}
            </Label>
            <Textarea
              id="partner-block-reason"
              rows={4}
              maxLength={BLOCK_REASON_MAX}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={dialog === "block" ? "Ex : contrefaçons signalées par plusieurs clients" : "Ex : litige réglé avec le partenaire"}
            />
            <p className={`text-right text-xs ${reasonOk ? "text-muted-foreground" : "text-destructive"}`}>
              {!reasonOk ? `Encore ${BLOCK_REASON_MIN - reasonLength} caractère(s) minimum · ` : ""}
              {reason.length} / {BLOCK_REASON_MAX}
            </p>
          </div>
          {error ? <div role="alert" className={`rounded-lg bg-destructive/10 px-3 py-2 text-destructive ${WRAP_TEXT}`}>{error}</div> : null}
        </div>
      </Modal>
    </div>
  );
}
