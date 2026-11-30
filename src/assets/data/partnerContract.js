// ---------------------------------------------------------------------------
// CONTRAT DE PARTENARIAT VENDEUR MARKETPLACE : texte officiel remis par le métier
// (docs/metier/CONTRAT VENDEUR MARKETPLACE (1).docx), reproduit à l'identique.
//
// Pour mettre à jour le contrat :
//   1. modifier le texte ci-dessous (ne pas reformuler sans validation du métier) ;
//   2. incrémenter CONTRACT_VERSION et CONTRACT_EFFECTIVE_DATE ;
//   3. incrémenter la même version côté API : PartnerContract.CURRENT_VERSION
//      (lid/src/main/java/com/lifeevent/lid/user/partner/entity/PartnerContract.java).
// Les partenaires ayant accepté une autre version sont alors invités à ré-accepter
// (bandeau dans l'espace partenaire, bouton « J'accepte la nouvelle version »).
// ---------------------------------------------------------------------------

/** Doit être strictement égale à PartnerContract.CURRENT_VERSION (API). */
export const CONTRACT_VERSION = "2.0";
export const CONTRACT_EFFECTIVE_DATE = "30 novembre 2026";
export const CONTRACT_TITLE = "CONTRAT DE PARTENARIAT VENDEUR MARKETPLACE";
export const CONTRACT_PATH = "/contrat-partenaire";

export const CONTRACT_PARTIES = [
  { kind: "intro", text: "Entre :" },
  {
    kind: "party",
    text: "La Plateforme LID, Plateforme de vente en ligne éditée par la société Life Event SARL, société de droit ivoirien au capital de 5.000.000 FCFA, immatriculée au Registre du Commerce et du Crédit Mobilier (RCCM) d’Abidjan sous le numéro CI-ABJ-2019-M-21587, Numéro de Compte Contribuable 1505671 E, dont le siège social est situé à Abidjan – Cococdy Riviera 3 quartier EECI",
  },
  { kind: "alias", text: "Ci-après désignée « La Plateforme »" },
  { kind: "intro", text: "Et," },
  { kind: "party", text: "Le vendeur partenaire (RCCM, N°CC, Pièce d’identité)" },
];

// Chaque article : { id, number, title, paragraphs: [{ ref?, text }] }.
// `ref` est la numérotation d'alinéa du document (ex. « 3.1 ») ; absente quand l'article est un texte continu.
export const CONTRACT_ARTICLES = [
  {
    id: "article-1",
    number: 1,
    title: "Objet",
    paragraphs: [
      { text: "La plateforme met à disposition du vendeur un espace de vente sur son site ainsi que son application pour commercialiser ses produits. Le vendeur reste seul propriétaire de son stock." },
    ],
  },
  {
    id: "article-2",
    number: 2,
    title: "Inscription",
    paragraphs: [
      { text: "Le vendeur est tenu de fournir son RCCM, sa CNI et les photos de ses produits. La plateforme peut refuser sans justification tout produit illicite, contrefait ou cosmétique non homologué." },
    ],
  },
  {
    id: "article-3",
    number: 3,
    title: "Prix et commission",
    paragraphs: [
      { ref: "3.1", text: "Le vendeur fixe librement ses prix en FCFA TTC." },
      { ref: "3.2", text: "La plateforme perçoit une commission de 5% HT sur chaque vente validée." },
      { ref: "3.3", text: "La TVA sur commission est de 18%." },
    ],
  },
  {
    id: "article-4",
    number: 4,
    title: "Encaissement – compte séquestre",
    paragraphs: [
      { ref: "4.1", text: "L’intégralité des sommes constituées par les paiements de clients (WAVE, OM, MoMo, carte, espèces) est encaissée par la plateforme." },
      { ref: "4.2", text: "Ces sommes ne constituent pas le chiffre d’affaires de la Plateforme. Elles sont comptabilisées en compte fonds tiers collectés en attente de répartition." },
      { ref: "4.3", text: "Elles seront reversées au Vendeur après déduction de la commission, des retours et des pénalités éventuelles." },
    ],
  },
  {
    id: "article-5",
    number: 5,
    title: "Reversement",
    paragraphs: [
      { text: "Les reversements se feront tous les 15 jours par Mobile Money ou virement, avec un délai de sécurité de 07 jours après livraison pour couvrir les retours. Un sous-compte sera ouvert au nom du Vendeur et un état de compte lui sera fourni pour chaque versement." },
    ],
  },
  {
    id: "article-6",
    number: 6,
    title: "Livraison",
    paragraphs: [
      { text: "Le Vendeur s’engage à livrer sous 24 à 48 heures à Abidjan et 72 heures pour l’intérieur du pays. Il en apportera la preuve par photo du colis plus décharge obligatoire." },
      { text: "Par ailleurs la Plateforme pourrait assurer la livraison facturée au client." },
    ],
  },
  {
    id: "article-7",
    number: 7,
    title: "Droit de rétractation de l’acheteur",
    paragraphs: [
      { text: "Conformément à la loi 2016-412 relative à la consommation, l’acheteur dispose d’un délai de 7 jours à compter de la réception de la marchandise pour se rétracter. Le produit devra être retourné intact dans son emballage." },
      { text: "Le remboursement par la Plateforme interviendra au maximum dans les 14 jours suivant la notification, mais après réception effective du produit retourné. Les frais de retour sont à la charge de l’acheteur. Dans ce cas, le Vendeur ne sera plus crédité." },
    ],
  },
  {
    id: "article-8",
    number: 8,
    title: "Annulation par le Vendeur",
    paragraphs: [
      { text: "Si le vendeur annule une commande payée (rupture de stock, erreur sur le prix), la Plateforme remboursera immédiatement l’acheteur depuis le compte séquestre. Le Vendeur sera débité du montant de la commande avec un avertissement pour la première annulation, une pénalité forfaitaire de 2.000 FCFA pour la deuxième, 5.000 FCFA pour la troisième et la résiliation du contrat à la quatrième annulation." },
      { text: "Au-delà de trois annulations dans le mois, le compte du Vendeur pourra être suspendu." },
    ],
  },
  {
    id: "article-9",
    number: 9,
    title: "Responsabilité",
    paragraphs: [
      { ref: "9.1", text: "Le Vendeur est seul responsable de la conformité, garantie et vices cachés de ses produits." },
      { ref: "9.2", text: "La Plateforme n’est qu’hébergeur au sens de la loi 2013-546 sur les transactions électroniques. Elle n’est pas responsable du produit lui-même." },
      { ref: "9.3", text: "Le Vendeur garantit la Plateforme contre tout recours client lié à ses produits." },
    ],
  },
  {
    id: "article-10",
    number: 10,
    title: "Interdiction de détournement",
    paragraphs: [
      { text: "Il est interdit au Vendeur de détourner la clientèle de la Plateforme au moyen de flyers, contacts personnels dans les colis etc.). En cas de constat une pénalité de 25.000 FCFA sera payée par le Vendeur et son contrat résilié immédiatement." },
    ],
  },
  {
    id: "article-11",
    number: 11,
    title: "Durée et résiliation",
    paragraphs: [
      { text: "Le présent contrat est conclu pour une durée indéterminée. Il pourra être résilié à tout moment moyennant un préavis de 30 jours notifié par email." },
      { text: "En cas de contrefaçon, de fraude, de quatre annulations du fait du vendeur comme indiqué à l’article 8 dudit contrat, ou de constat de détournement de clientèle, la résiliation se fera de façon immédiate sans préavis." },
    ],
  },
  {
    id: "article-12",
    number: 12,
    title: "Règlement des litiges",
    paragraphs: [
      { ref: "12.1", text: "Tout différend découlant de l’interprétation ou de l’exécution du présent contrat sera soumis à une tentative de règlement amiable dans un délai de 15 jours à compter de la survenance du litige." },
      { ref: "12.2", text: "A défaut de solution amiable, le litige sera porté devant le Tribunal de Commerce d’Abidjan. Le droit applicable est le droit ivoirien et OHADA" },
    ],
  },
];

// Annexes : le document officiel n'en donne que l'intitulé ; elles renvoient aux textes publiés sur le site.
export const CONTRACT_ANNEXES = [
  { id: "annexe-1", label: "Annexe 1 : Politique de confidentialité", href: "/privacy" },
  { id: "annexe-2", label: "Annexe 2 : Conditions Générales de Vente", href: "/terms" },
  { id: "annexe-3", label: "Annexe 3 : Conditions Générales d’Utilisation", href: "/cgu" },
];
