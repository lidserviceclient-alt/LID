import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Ban, Eye, EyeOff } from "lucide-react";
import Badge from "../../components/ui/Badge.jsx";
import Button from "../../components/ui/Button.jsx";
import Card from "../../components/ui/Card.jsx";
import { cn } from "../../utils/cn.js";
import { backofficeApi } from "../../services/api.js";
import { PartnerLogisticsModeSection } from "../../components/logistics/LogisticsMode.jsx";
import PartnerVerificationPanel from "./components/PartnerVerificationPanel.jsx";
import PartnerBlockPanel from "./components/PartnerBlockPanel.jsx";
import PartnerProductsPanel from "./components/PartnerProductsPanel.jsx";
import PartnerPaymentSettingsPanel from "./components/PartnerPaymentSettingsPanel.jsx";
import { notifyPartnersChanged } from "./hooks/usePartnersList.js";
import { PARTNER_DISPLAY_ORDER_PATH, PARTNER_PAYMENTS_PATH } from "./sections.js";
import {
  WRAP_TEXT,
  formatDate,
  formatShortDate,
  partnerActionErrorMessage,
  registrationStepLabel,
  stateUi
} from "./partnersUtils.js";

const TABS = [
  { key: "overview", label: "Identité et boutique" },
  { key: "verification", label: "Vérification" },
  { key: "status", label: "Statut et blocage" },
  { key: "products", label: "Produits" },
  { key: "logistics", label: "Logistique" },
  { key: "payments", label: "Paiements" }
];

function Field({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={`text-sm font-medium text-foreground ${WRAP_TEXT}`}>{children || "-"}</dd>
    </div>
  );
}

function Stat({ label, value, hint, to }) {
  const body = (
    <Card className="h-full space-y-1 p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-2xl font-semibold tabular-nums text-foreground">{value}</div>
      {hint ? <div className="text-xs text-muted-foreground">{hint}</div> : null}
    </Card>
  );
  return to ? <Link to={to} className="block rounded-lg hover:ring-2 hover:ring-primary/30">{body}</Link> : body;
}

/**
 * /partners/:partnerId : fiche partenaire. En-tête (état, visibilité sur le site, chiffres clés) et onglets portés par
 * l'URL (?tab=) : identité et boutique, vérification du dossier, statut et blocage (avec historique), produits,
 * logistique, paiements.
 */
export default function PartnerProfilePage() {
  const { partnerId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS.some((t) => t.key === searchParams.get("tab")) ? searchParams.get("tab") : "overview";
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const abortRef = useRef(null);

  const load = useCallback(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    backofficeApi
      .partnerProfile(partnerId, { signal: controller.signal })
      .then((res) => !controller.signal.aborted && setProfile(res))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError({ status: err?.status, message: partnerActionErrorMessage(err, "Impossible de charger la fiche du partenaire.") });
      })
      .finally(() => !controller.signal.aborted && setLoading(false));
  }, [partnerId]);

  useEffect(() => {
    load();
    return () => abortRef.current?.abort();
  }, [load]);

  const changed = useCallback((next) => {
    if (next && next.partner) setProfile(next);
    else load();
    notifyPartnersChanged();
  }, [load]);

  const selectTab = (key) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (key === "overview") next.delete("tab");
      else next.set("tab", key);
      return next;
    }, { replace: true });
  };

  if (loading && !profile) {
    return <Card className="p-6 text-sm text-muted-foreground">Chargement de la fiche…</Card>;
  }
  if (error && !profile) {
    return (
      <Card className="space-y-3 p-6">
        <p role="alert" className="text-sm text-destructive">{error.message}</p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate("/partners")}><ArrowLeft className="mr-2 h-4 w-4" />Retour à la liste</Button>
          {error.status !== 404 ? <Button size="sm" onClick={load}>Réessayer</Button> : null}
        </div>
      </Card>
    );
  }

  const partner = profile?.partner || {};
  const ui = stateUi(profile?.state);
  const step = registrationStepLabel(partner.registrationStatus);
  const fullName = `${partner.firstName || ""} ${partner.lastName || ""}`.trim();
  const title = partner.shopName || fullName || partnerId;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <Link to="/partners" className="inline-flex items-center text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="mr-1 h-3.5 w-3.5" />
            Tous les partenaires
          </Link>
          <h2 className={`text-xl font-semibold text-foreground ${WRAP_TEXT}`}>{title}</h2>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge label={ui.label} variant={ui.variant} />
            {step ? <span className="text-xs text-muted-foreground">{step}</span> : null}
            {profile?.visibleInShop ? (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-700"><Eye className="h-3.5 w-3.5" />Visible sur le site</span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><EyeOff className="h-3.5 w-3.5" />Masqué du site</span>
            )}
            {fullName && partner.shopName ? <span className="text-xs text-muted-foreground">· {fullName}</span> : null}
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>{loading ? "Actualisation…" : "Actualiser"}</Button>
      </div>

      {profile?.blocked ? (
        <div role="status" className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          <div className="min-w-0">
            <div className="flex items-center gap-2 font-semibold text-destructive"><Ban className="h-4 w-4" />Partenaire bloqué depuis le {formatDate(profile.blockedAt)}</div>
            <div className={`text-foreground ${WRAP_TEXT}`}>Motif : {profile.blockedReason || "-"}</div>
          </div>
          {tab !== "status" ? <Button variant="outline" size="sm" onClick={() => selectTab("status")}>Gérer le blocage</Button> : null}
        </div>
      ) : null}
      {error && profile ? <div role="alert" className="rounded-lg bg-destructive/10 px-4 py-2 text-sm text-destructive">{error.message}</div> : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Produits en ligne" value={profile?.activeProducts ?? 0}
              hint={`${profile?.draftProducts ?? 0} brouillon(s) · ${profile?.archivedProducts ?? 0} archivé(s)`} />
        <Stat label="Commandes payées" value={profile?.paidOrders ?? 0} hint="Voir les reversements" to={`${PARTNER_PAYMENTS_PATH}?partnerId=${encodeURIComponent(partnerId)}`} />
        <Stat
          label="Position d'affichage"
          value={profile?.displayPosition ? `n° ${profile.displayPosition}` : "Automatique"}
          hint={profile?.displayPosition && !profile?.visibleInShop ? "Réservée (partenaire masqué)" : "Ordre des boutiques sur le site"}
          to={PARTNER_DISPLAY_ORDER_PATH}
        />
        <Stat label="Inscrit le" value={formatShortDate(profile?.createdAt)}
              hint={profile?.registrationSubmittedAt ? `Dossier soumis le ${formatShortDate(profile.registrationSubmittedAt)}` : "Dossier non soumis"} />
      </div>

      <div role="tablist" aria-label="Sections de la fiche" className="flex flex-wrap gap-1 border-b border-border">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => selectTab(t.key)}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              tab === t.key ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {t.label}
            {t.key === "status" && profile?.blocked ? <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-destructive" aria-label="bloqué" /> : null}
          </button>
        ))}
      </div>

      {tab === "overview" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="space-y-3 p-4">
            <h3 className="text-sm font-semibold text-foreground">Contact</h3>
            <dl className="grid gap-3 sm:grid-cols-2">
              <Field label="Nom">{fullName}</Field>
              <Field label="Email">{partner.email}</Field>
              <Field label="Téléphone">{partner.phoneNumber}</Field>
              <Field label="Ville / Pays">{[partner.city, partner.country].filter(Boolean).join(" / ")}</Field>
              <Field label="Adresse du siège">{partner.headOfficeAddress}</Field>
              <Field label="Identifiant"><span className="font-mono text-xs">{partner.partnerId || partnerId}</span></Field>
            </dl>
          </Card>
          <Card className="space-y-3 p-4">
            <h3 className="text-sm font-semibold text-foreground">Boutique</h3>
            <div className="flex items-center gap-3">
              {partner.logoUrl ? <img src={partner.logoUrl} alt="" className="h-12 w-12 rounded-lg border border-border object-cover" /> : null}
              <div className="min-w-0">
                <div className={`font-semibold text-foreground ${WRAP_TEXT}`}>{partner.shopName || "-"}</div>
                <div className="text-xs text-muted-foreground">Catégorie principale n° {partner.mainCategoryId ?? "-"}</div>
              </div>
            </div>
            <p className={`whitespace-pre-wrap text-sm text-muted-foreground ${WRAP_TEXT}`}>{partner.shopDescription || partner.description || "Pas de description."}</p>
            {profile?.visibleInShop ? (
              <p className="text-xs text-muted-foreground">Boutique publique : /sellers/{partner.partnerId || partnerId}</p>
            ) : null}
          </Card>
        </div>
      ) : null}

      {tab === "verification" ? (
        <PartnerVerificationPanel partnerId={partnerId} detail={partner} blocked={profile?.blocked} onChanged={() => changed()} />
      ) : null}

      {tab === "status" ? (
        <PartnerBlockPanel partnerId={partnerId} profile={profile} onChanged={changed} onReload={load} />
      ) : null}

      {tab === "products" ? (
        <PartnerProductsPanel partnerId={partnerId} blocked={profile?.blocked} visibleInShop={profile?.visibleInShop} />
      ) : null}

      {tab === "logistics" ? (
        <Card className="p-4">
          <PartnerLogisticsModeSection partnerId={partnerId} onChanged={() => notifyPartnersChanged()} />
        </Card>
      ) : null}

      {tab === "payments" ? (
        <div className="space-y-3">
          <Card className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
            <span className="text-muted-foreground">
              Les reversements en cours ne sont pas suspendus par un blocage : suivez-les dans la page Paiements.
            </span>
            <Button variant="outline" size="sm" onClick={() => navigate(`${PARTNER_PAYMENTS_PATH}?partnerId=${encodeURIComponent(partnerId)}`)}>
              Voir les reversements de ce partenaire
            </Button>
          </Card>
          <PartnerPaymentSettingsPanel partnerId={partnerId} />
        </div>
      ) : null}
    </div>
  );
}
