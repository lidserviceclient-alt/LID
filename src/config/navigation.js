/**
 * Source UNIQUE de la navigation de la boutique : libellés, routes, icônes, visibilité et badges.
 * Consommée par le desktop (Header, Profile, Footer) ET par le mobile (MobileMenu, NavMobile, en-tête mobile).
 * Le desktop fait foi : tout nouveau lien ou changement de libellé se fait ICI, jamais dans un composant.
 *
 * Les `path` sont des routes réelles de src/App.jsx ; navigation.test.js (script de contrôle) le vérifie.
 */
import {
  Home, Store, Grid, BookOpen, HelpCircle, Package, Heart, ShoppingCart, User, MapPin, Settings, LogOut, Truck, Bell, Mail,
} from 'lucide-react';

/** Menu principal (barre desktop, tiroir mobile). */
export const MAIN_NAV = [
  { id: 'home', label: 'Accueil', path: '/', icon: Home },
  { id: 'sellers', label: 'Partenaires', path: '/sellers', icon: Store },
  { id: 'shop', label: 'Catalogues', path: '/shop', icon: Grid },
  { id: 'blog', label: 'Blog', path: '/blog', icon: BookOpen },
];

/** Bandeau haut desktop (« Suivre ma commande », « Aide »), repris dans le tiroir mobile. */
export const UTILITY_NAV = [
  { id: 'tracking', label: 'Suivre ma commande', path: '/tracking', icon: Truck },
  { id: 'help', label: 'Aide', path: '/help', icon: HelpCircle },
];

/** Colonne « aide » du pied de page (partagée desktop et mobile). */
export const SUPPORT_NAV = [
  { id: 'help-center', label: "Centre d'aide", path: '/help' },
  { id: 'delivery', label: 'Livraisons', path: '/delivery' },
  { id: 'returns', label: 'Retours', path: '/returns' },
  { id: 'contact', label: 'Contact', path: '/contact', icon: Mail },
  { id: 'tracking-footer', label: 'Suivi de commande', path: '/tracking' },
];

/** Colonne légale du pied de page. */
export const LEGAL_NAV = [
  { id: 'privacy', label: 'Confidentialité', path: '/privacy' },
  { id: 'terms', label: 'CGV', path: '/terms' },
  { id: 'cgu', label: 'CGU', path: '/cgu' },
  { id: 'cookies', label: 'Cookies', path: '/privacy#cookies' },
];

/** Liens « Contact » affiché dans la section Aide du tiroir mobile. */
export const CONTACT_NAV = SUPPORT_NAV.find((item) => item.id === 'contact');

export const CATEGORIES_LABEL = 'Nos Catégories';
export const FLASH_SALE_LABEL = 'Ventes Flash';
export const LOCALE = { language: 'FR', currency: 'CFA', footerLabel: 'FR (FCFA)' };

/** Compte : libellés visiteur / connecté (avatar + prénom côté connecté). */
export function getAccountEntry(isAuthenticated) {
  return isAuthenticated
    ? { id: 'account', hint: 'Bon retour,', label: 'Mon Compte', path: '/profile', icon: User }
    : { id: 'account', hint: 'Bonjour, Identifiez-vous', label: 'Mon Compte', path: '/login', icon: User };
}

/** « Mes Commandes » : espace client si connecté, suivi public sinon (comme le Header desktop). */
export function getOrdersEntry(isAuthenticated) {
  return {
    id: 'orders',
    eyebrow: 'Mes',
    title: 'Commandes',
    label: 'Mes Commandes',
    path: isAuthenticated ? '/profile?tab=orders' : '/tracking',
    icon: Package,
  };
}

export const FAVORITES = { id: 'wishlist', label: 'Mes Favoris', path: '/wishlist', icon: Heart, badge: 'wishlist' };
export const CART = { id: 'cart', label: 'Mon Panier', path: '/cart', icon: ShoppingCart, badge: 'cart', action: 'openCart' };
export const NOTIFICATIONS = {
  id: 'notifications', eyebrow: 'Nouveautés', title: 'Produits', label: 'Nouveautés Produits', icon: Bell, badge: 'notifications', action: 'openNotifications',
};

/** Menu du compte (barre latérale de /profile), repris dans le tiroir mobile pour un client connecté. */
const ACCOUNT_MENU = [
  { id: 'overview', label: "Vue d'ensemble", path: '/profile', tab: 'overview', icon: User },
  { id: 'orders', label: 'Commandes', path: '/profile?tab=orders', tab: 'orders', icon: Package, quickAction: true },
  { id: 'wishlist', label: FAVORITES.label, path: FAVORITES.path, icon: Heart, quickAction: true, badge: 'wishlist' },
  { id: 'addresses', label: 'Adresses', path: '/profile?tab=addresses', tab: 'addresses', icon: MapPin },
  { id: 'shop', label: 'Ma boutique', path: '/sel-off', icon: Store, requiresShopAccess: true },
  { id: 'settings', label: 'Paramètres', path: '/profile?tab=settings', tab: 'settings', icon: Settings },
  { id: 'logout', label: 'Déconnexion', icon: LogOut, action: 'logout', danger: true },
];

const normalizeRole = (role) => `${role || ''}`.replace(/^ROLE_/, '').trim().toUpperCase();

/** Les comptes d'équipe (admin, livreur) ne peuvent pas devenir vendeurs : pas de lien « Ma boutique ». */
export function canOpenShop(tokenPayload) {
  const roles = Array.isArray(tokenPayload?.roles) ? tokenPayload.roles : [];
  return !roles.map(normalizeRole).some((r) => ['ADMIN', 'SUPER_ADMIN', 'LIVREUR'].includes(r));
}

/** Entrées du menu compte visibles pour l'utilisateur (visiteur : aucune ; équipe : sans « Ma boutique »). */
export function getAccountMenu({ isAuthenticated, shopAccess }) {
  if (!isAuthenticated) return [];
  return ACCOUNT_MENU.filter((item) => !item.requiresShopAccess || shopAccess);
}

/** Barre de navigation basse mobile (le bouton central est le logo → Accueil). */
export function getBottomNav({ isAuthenticated }) {
  const account = getAccountEntry(isAuthenticated);
  return [
    { ...MAIN_NAV.find((i) => i.id === 'shop') },
    { ...FAVORITES },
    { ...MAIN_NAV.find((i) => i.id === 'home'), isLogo: true },
    { ...CART },
    { ...account, activePaths: ['/profile', '/login'] },
  ];
}

/** Lien actif : même chemin ; pour les liens à onglet (?tab=), même onglet (« overview » par défaut). */
export function isNavItemActive(item, location) {
  if (!item?.path) return false;
  const [pathname, search = ''] = item.path.split('?');
  const paths = item.activePaths || [pathname.split('#')[0]];
  if (!paths.includes(location.pathname)) return false;
  if (item.tab || search) {
    const wanted = item.tab || new URLSearchParams(search).get('tab') || 'overview';
    const current = new URLSearchParams(location.search).get('tab') || 'overview';
    return wanted === current;
  }
  return true;
}
