import { useEffect, useState } from "react";
import Modal from "../../../components/ui/Modal.jsx";
import Button from "../../../components/ui/Button.jsx";
import Input from "../../../components/ui/Input.jsx";
import Label from "../../../components/ui/Label.jsx";
import { displayOrderErrorMessage } from "../partnersUtils.js";

/**
 * Fixe la position d'un partenaire dans la boutique (1 = première boutique affichée). La position doit être libre :
 * le serveur refuse (409) si un autre partenaire l'occupe déjà, avec un message qui le nomme.
 */
export default function PartnerPinPositionModal({ row, maxPosition = 999, visibleCount = 0, onClose, onSave }) {
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!row) return;
    setValue(`${row.pinnedPosition || row.position || 1}`);
    setError("");
    setSaving(false);
  }, [row]);

  if (!row) return null;
  const name = row.shopName || row.partnerName || row.email || row.partnerId;
  const parsed = Number(value);
  const valid = Number.isInteger(parsed) && parsed >= 1 && parsed <= maxPosition;

  const submit = async (event) => {
    event?.preventDefault();
    if (!valid) {
      setError(`Saisissez un nombre entier entre 1 et ${maxPosition}.`);
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave(row, parsed);
    } catch (err) {
      setError(displayOrderErrorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={saving ? () => {} : onClose}
      title="Fixer la position"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Annuler
          </Button>
          <Button onClick={submit} disabled={saving || !valid}>
            {saving ? "Enregistrement..." : "Fixer la position"}
          </Button>
        </>
      }
    >
      <form className="space-y-3" onSubmit={submit}>
        <p className="text-sm text-muted-foreground">
          <span className="font-semibold text-foreground">{name}</span> sera toujours affiché à cette place dans la liste des
          boutiques, quel que soit son nombre de commandes.
        </p>
        <div className="space-y-1">
          <Label htmlFor="pin-position">Position (1 = en premier)</Label>
          <Input
            id="pin-position"
            type="number"
            min={1}
            max={maxPosition}
            step={1}
            value={value}
            autoFocus
            onChange={(e) => setValue(e.target.value)}
          />
        </div>
        {valid && visibleCount > 0 && parsed > visibleCount ? (
          <p className="text-xs text-amber-700">
            Il n'y a que {visibleCount} boutique(s) visible(s) : ce partenaire sera affiché en fin de liste tant qu'il n'y en aura
            pas davantage.
          </p>
        ) : null}
        {error ? (
          <div role="alert" className="rounded-lg border border-border bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </div>
        ) : null}
      </form>
    </Modal>
  );
}
