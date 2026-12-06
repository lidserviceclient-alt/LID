import { useEffect } from 'react';

// Verrou de défilement de la page (body) partagé entre plusieurs surfaces (modales, menus).
// Compteur de références : le verrou n'est levé que lorsque la dernière surface active se ferme,
// et la valeur d'origine de body est restaurée (y compris au démontage du composant).
let lockCount = 0;
let saved = null;

function acquire() {
  if (typeof document === 'undefined') return;
  if (lockCount === 0) {
    const { body, documentElement } = document;
    saved = { overflow: body.style.overflow, paddingRight: body.style.paddingRight };
    // Compense la largeur de la barre de défilement disparue pour éviter le saut de mise en page.
    const scrollbarWidth = window.innerWidth - documentElement.clientWidth;
    if (scrollbarWidth > 0) {
      const currentPadding = parseFloat(window.getComputedStyle(body).paddingRight) || 0;
      body.style.paddingRight = `${currentPadding + scrollbarWidth}px`;
    }
    body.style.overflow = 'hidden';
  }
  lockCount += 1;
}

function release() {
  if (typeof document === 'undefined') return;
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0 && saved) {
    document.body.style.overflow = saved.overflow;
    document.body.style.paddingRight = saved.paddingRight;
    saved = null;
  }
}

/**
 * Verrouille le défilement de la page tant que `active` est vrai.
 * Usage : useScrollLock(isOpen) dans le composant qui possède la modale.
 */
export function useScrollLock(active) {
  useEffect(() => {
    if (!active) return undefined;
    acquire();
    return release;
  }, [active]);
}

export default useScrollLock;
