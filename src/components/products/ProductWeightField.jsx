import Input from "../ui/Input.jsx";
import Label from "../ui/Label.jsx";
import Select from "../ui/Select.jsx";
import {
  WEIGHT_MAX_KG,
  WEIGHT_QUOTE_THRESHOLD_KG,
  isQuoteOnRequestWeight,
  weightEquivalent,
  weightInputError
} from "../../utils/productWeight.js";

const UNIT_OPTIONS = [
  { value: "KG", label: "kg" },
  { value: "G", label: "g" }
];

/**
 * Poids du produit : saisie libre (virgule acceptée) + unité kg / g ; le serveur convertit en grammes.
 * Contrôlé : value (texte saisi), unit ("KG" | "G"), onChange({ value, unit }).
 */
export default function ProductWeightField({ id = "productWeight", value, unit, onChange, label = "Poids du colis (optionnel)" }) {
  const error = weightInputError(value, unit);
  const equivalent = error ? "" : weightEquivalent(value, unit);
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder={unit === "G" ? "Ex : 250" : "Ex : 1,5"}
          value={value}
          onChange={(e) => onChange({ value: e.target.value, unit })}
          aria-invalid={error ? "true" : "false"}
          aria-describedby={`${id}-help`}
          className={error ? "border-destructive" : ""}
        />
        <div className="w-24 shrink-0">
          <Select
            id={`${id}-unit`}
            aria-label="Unité du poids"
            value={unit}
            onChange={(e) => onChange({ value, unit: e.target.value })}
            options={UNIT_OPTIONS}
          />
        </div>
      </div>
      <div id={`${id}-help`} className="space-y-1 text-xs">
        {error ? <div className="text-destructive" role="alert">{error}</div> : null}
        {equivalent ? <div className="text-muted-foreground">{equivalent}</div> : null}
        {isQuoteOnRequestWeight(value, unit) ? (
          <div className="text-amber-700">Au-delà de {WEIGHT_QUOTE_THRESHOLD_KG} kg, la livraison est sur devis.</div>
        ) : null}
        <div className="text-muted-foreground">Emballage compris, en kg ou en g (jusqu’à {WEIGHT_MAX_KG} kg).</div>
      </div>
    </div>
  );
}
