import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

/**
 * Bouton « Continuer avec Google » conforme aux guidelines de marque Google (fond blanc, logo « G » multicolore,
 * texte Roboto Medium 14 px, hauteur tactile 48 px).
 *
 * Flux d'authentification inchangé : Google Identity Services (renderButton) reste le déclencheur réel et renvoie
 * un ID token au callback. Son iframe officielle (non stylable) est superposée, invisible, au bouton affiché : le clic
 * (ou la touche Entrée au clavier) atteint donc bien le composant Google, tandis que l'apparence, les états
 * hover/focus/disabled/loading sont ceux de notre bouton.
 *
 * @param {string}   clientId     identifiant OAuth Google (VITE_GOOGLE_CLIENT_ID)
 * @param {Function} onCredential appelé avec la réponse GIS ({ credential })
 * @param {boolean}  loading      connexion en cours côté API : bouton inactif avec indicateur
 */
const GOOGLE_BUTTON_MAX_WIDTH = 400; // limite de GIS
const OVERLAY_SCALE = 1.2; // l'iframe GIS mesure 40 px : agrandie à 48 px pour couvrir toute la zone tactile

// GIS ne tolere qu'une initialisation par page (StrictMode monte deux fois les effets).
let initializedClientId = null;

const GoogleLogo = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

export default function GoogleSignInButton({ clientId, onCredential, loading = false }) {
  const hostRef = useRef(null);
  const overlayRef = useRef(null);
  const onCredentialRef = useRef(onCredential);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    onCredentialRef.current = onCredential;
  }, [onCredential]);

  useEffect(() => {
    if (!clientId) return undefined;
    let cancelled = false;
    let observer = null;

    const renderOverlay = () => {
      const host = hostRef.current;
      const overlay = overlayRef.current;
      if (!host || !overlay || !window.google?.accounts?.id) return;
      const width = Math.max(200, Math.min(GOOGLE_BUTTON_MAX_WIDTH, Math.floor(overlay.clientWidth / OVERLAY_SCALE)));
      host.style.width = `${width}px`;
      window.google.accounts.id.renderButton(host, {
        type: "standard",
        theme: "outline",
        size: "large",
        text: "continue_with",
        shape: "rectangular",
        locale: "fr",
        width,
      });
    };

    const tryInit = () => {
      if (cancelled || !window.google?.accounts?.id) return false;
      if (initializedClientId !== clientId) {
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (response) => onCredentialRef.current?.(response),
        });
        initializedClientId = clientId;
      }
      renderOverlay();
      if (typeof ResizeObserver !== "undefined" && overlayRef.current) {
        let lastWidth = overlayRef.current.clientWidth;
        observer = new ResizeObserver(() => {
          const next = overlayRef.current?.clientWidth || 0;
          if (next && Math.abs(next - lastWidth) > 8) {
            lastWidth = next;
            renderOverlay();
          }
        });
        observer.observe(overlayRef.current);
      }
      setReady(true);
      return true;
    };

    let interval = null;
    if (!tryInit()) {
      interval = setInterval(() => {
        if (tryInit()) clearInterval(interval);
      }, 300);
    }
    return () => {
      cancelled = true;
      if (interval) clearInterval(interval);
      if (observer) observer.disconnect();
    };
  }, [clientId]);

  const inactive = loading || !ready;

  return (
    <div
      className={`group relative w-full max-w-[400px] min-h-12 select-none rounded-full border bg-white text-[#1f1f1f] shadow-sm transition
        ${inactive ? "border-[#e3e3e3] opacity-70" : "border-[#747775] hover:bg-[#f7f8f8] hover:shadow-md active:bg-[#eceeee] focus-within:ring-2 focus-within:ring-[#4285F4] focus-within:ring-offset-2 focus-within:ring-offset-neutral-950"}`}
      data-testid="google-signin"
      data-state={loading ? "loading" : ready ? "ready" : "initializing"}
      aria-busy={loading || undefined}
    >
      <div className="pointer-events-none flex min-h-12 items-center justify-center gap-3 px-4" aria-hidden="true">
        {loading || !ready ? (
          <Loader2 size={18} className="animate-spin text-[#5f6368]" />
        ) : (
          <GoogleLogo />
        )}
        <span className="text-sm font-medium leading-5 font-[Roboto,Arial,sans-serif]">
          {loading ? "Connexion en cours…" : "Continuer avec Google"}
        </span>
      </div>

      {/* Composant Google réel : invisible mais cliquable, par-dessus le bouton. */}
      <div
        ref={overlayRef}
        className={`absolute inset-0 flex items-center justify-center overflow-hidden rounded-full opacity-[0.003] ${inactive ? "pointer-events-none" : ""}`}
      >
        <div ref={hostRef} style={{ transform: `scale(${OVERLAY_SCALE})`, transformOrigin: "center" }} />
      </div>
    </div>
  );
}
