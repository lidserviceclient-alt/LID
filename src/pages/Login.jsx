import { useCallback, useEffect, useRef, useState } from "react";
import PageSEO from "@/components/PageSEO";
import { motion } from "framer-motion";
import { ArrowRight, Info } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { BackgroundLines } from "../components/textAnimat.jsx";
import { useNavigate } from "react-router-dom";
import { loginWithGoogle } from "@/services/authService.js";
import { toast } from "sonner";
import CustomerAuthForm from "../components/CustomerAuthForm.jsx";

const avatars = [
  "https://images.unsplash.com/photo-1599566150163-29194dcaad36?q=80&w=100&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?q=80&w=100&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1580489944761-15a19d654956?q=80&w=100&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?q=80&w=100&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?q=80&w=100&auto=format&fit=crop",
];

const FloatingCard = ({ delay, className, icon: Icon, isCenter = false }) => (
  <motion.div
    initial={{ y: 0, rotate: isCenter ? 0 : (className.includes("-rotate-12") ? -12 : 12), rotateX: 0, rotateY: 0 }}
    animate={{ 
      y: [-10, 10, -10],
      rotate: isCenter ? 0 : (className.includes("-rotate-12") ? -12 : 12)
    }}
    whileHover={{ 
        scale: 1.1, 
        rotateX: isCenter ? 5 : 10, 
        rotateY: isCenter ? -5 : (className.includes("-rotate-12") ? -10 : 10),
        zIndex: 50,
        boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.5)" 
    }}
    transition={{ 
        y: { duration: 5, repeat: Infinity, ease: "easeInOut", delay },
        default: { type: "spring", stiffness: 300, damping: 20 }
    }}
    style={{ transformStyle: 'preserve-3d' }}
    className={`absolute rounded-2xl flex items-center justify-center shadow-2xl backdrop-blur-md border border-white/10 ${className} ${isCenter ? 'bg-white shadow-white/20' : 'bg-neutral-900/80'}`}
  >
    <div style={{ transform: "translateZ(20px)" }}>
        {Icon ? (
          <Icon size={isCenter ? 48 : 32} className={isCenter ? "text-black" : "text-neutral-500"} />
        ) : (
           <div className={`w-12 h-12 rounded-full ${isCenter ? 'bg-black' : 'bg-neutral-800'}`} />
        )}
    </div>
  </motion.div>
);

const AnimatedBagIcon = ({ className, size = 52 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
    <motion.path
      d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      initial={{ pathLength: 0, opacity: 0 }}
      animate={{ pathLength: 1, opacity: 1 }}
      transition={{ duration: 1.5, ease: "easeInOut" }}
    />
    <motion.path
      d="M3 6h18"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      initial={{ pathLength: 0 }}
      animate={{ pathLength: 1 }}
      transition={{ duration: 1.5, delay: 0.5, ease: "easeInOut" }}
    />
    <motion.path
      d="M16 10a4 4 0 0 1-8 0"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      initial={{ pathLength: 0 }}
      animate={{ pathLength: 1 }}
      transition={{ duration: 1.5, delay: 0.8, ease: "easeInOut" }}
    />
  </svg>
);

const AnimatedCartIcon = ({ className, size = 32 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
    <motion.circle cx="9" cy="21" r="1" stroke="currentColor" strokeWidth="2" 
       initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 1, duration: 0.5 }} />
    <motion.circle cx="20" cy="21" r="1" stroke="currentColor" strokeWidth="2"
       initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 1.1, duration: 0.5 }} />
    <motion.path
      d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      initial={{ pathLength: 0, opacity: 0 }}
      animate={{ pathLength: 1, opacity: 1 }}
      transition={{ duration: 2, ease: "easeInOut" }}
    />
  </svg>
);

const AnimatedStoreIcon = ({ className, size = 48 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
    <motion.path d="M3 21h18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" 
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1 }} />
    <motion.path d="M5 21v-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
        initial={{ height: 0 }} animate={{ height: 7 }} transition={{ duration: 1, delay: 0.2 }} />
    <motion.path d="M19 21v-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
        initial={{ height: 0 }} animate={{ height: 7 }} transition={{ duration: 1, delay: 0.2 }} />
    <motion.path d="M2 10l2-6h16l2 6v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
        initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, delay: 0.5 }} />
    <motion.path d="M12 14a2 2 0 1 0 0 4 2 2 0 0 0 0-4z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" 
        initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 1.2, type: "spring" }} />
  </svg>
);
const TokenAvatar = ({ src, index }) => (
  <motion.div
    whileHover={{ 
      scale: 1.25, 
      zIndex: 50,
      rotateY: 25,
      rotateX: 10,
      boxShadow: "0 20px 30px -10px rgba(106, 162, 0, 0.5)"
    }}
    initial={{ rotateY: 0, rotateX: 0 }}
    style={{ transformStyle: 'preserve-3d' }}
    transition={{ type: "spring", stiffness: 300, damping: 15 }}
    className="relative w-10 h-10 rounded-full border-[3px] border-[#6aa200] shadow-[0_5px_15px_-5px_rgba(0,0,0,0.5)] bg-neutral-900 overflow-hidden cursor-pointer flex-shrink-0"
  >
     <div className="absolute inset-0 bg-gradient-to-b from-transparent to-black/50 z-10" />
     <img src={src} alt="User" className="w-full h-full object-cover relative z-0" />
     
     {/* Shine/Reflection */}
     <motion.div 
        className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/60 to-transparent z-20"
        animate={{ x: ['-150%', '150%'] }}
        transition={{ duration: 2.5, repeat: Infinity, delay: index * 0.8, ease: "linear", repeatDelay: 1 }}
     />
  </motion.div>
);

const MotionLink = motion.create(Link);

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = /^\/(?!\/)/.test(location.state?.from?.pathname || '')
    ? `${location.state.from.pathname}${location.state.from.search || ''}`
    : '/';
  const videoSrc = `${import.meta.env.BASE_URL || '/'}videos/video-og.mp4`;
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const googleInitRef = useRef(false);
  const googleButtonRef = useRef(null);
  const [googleReady, setGoogleReady] = useState(false);
  const isDebug = import.meta.env.DEV || import.meta.env.VITE_DEBUG === 'true';

  const handleCredentialResponse = useCallback(async (credentialResponse) => {
    const idToken = credentialResponse?.credential;
    if (!idToken) {
      toast.error("Connexion Google impossible : token manquant.");
      return;
    }

    try {
      if (isDebug) {
        console.info('[AUTH] Google credential reçu, appel API login.');
      }
      
      const data = await loginWithGoogle(idToken);
      const accessToken = data?.accessToken;

      if (isDebug) {
        console.info('[AUTH] Login OK, access token présent:', Boolean(accessToken));
      }
      navigate(returnTo, { replace: true });
    } catch (error) {
      console.error("Erreur lors de la connexion Google:", error);
      const message =
        error?.response?.data?.message ||
        error?.response?.data?.error ||
        "Erreur lors de la connexion Google.";
      toast.error(message);
      if (isDebug) {
        if (!error.response && error.request) {
          console.info('[AUTH] Réseau/CORS: aucune réponse API.');
        }
      }
    }
  }, [isDebug, navigate, returnTo]);

  useEffect(() => {
    if (!googleClientId || googleInitRef.current) {
      if (isDebug && !googleClientId) {
        console.info('[AUTH] VITE_GOOGLE_CLIENT_ID manquant.');
      }
      if (!googleClientId) {
        toast.error("Configuration Google manquante (VITE_GOOGLE_CLIENT_ID).");
      }
      return;
    }

    const tryInit = () => {
      if (window.google?.accounts?.id) {
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: handleCredentialResponse,
        });
        if (googleButtonRef.current) {
          window.google.accounts.id.renderButton(googleButtonRef.current, {
            theme: 'outline',
            size: 'large',
            shape: 'pill',
            text: 'continue_with',
            width: 320,
          });
        }
        googleInitRef.current = true;
        setGoogleReady(true);
        if (isDebug) {
          console.info('[AUTH] Google Identity Services initialisé.');
        }
        return true;
      }
      return false;
    };

    if (!tryInit()) {
      const interval = setInterval(() => {
        if (tryInit()) {
          clearInterval(interval);
        }
      }, 300);
      return () => clearInterval(interval);
    }
  }, [googleClientId, handleCredentialResponse, isDebug]);

  const renderFallbackButton = !googleReady;

  return (
    <div className="relative h-screen w-screen bg-neutral-950 text-white flex lg:flex-row overflow-hidden font-sans selection:bg-purple-500/30">
      <PageSEO title="Connexion" description="Connectez-vous à votre compte Lid." noindex />
      {/* Left Side - Hero/Branding */}
      <div className="absolute inset-0 z-0 w-full h-full lg:static lg:z-auto lg:w-1/2 lg:h-auto flex flex-col justify-center items-center lg:p-12 bg-neutral-950 lg:border-r border-neutral-800 overflow-hidden">
        {/* Background Video */}
        <video 
          autoPlay 
          loop 
          muted 
          playsInline
          className="absolute inset-0 w-full h-full object-cover opacity-60 lg:opacity-50 mix-blend-screen pointer-events-none"
        >
          <source src={videoSrc} type="video/mp4" />
        </video>

        {/* Spotlight Effect */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-full bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-amber-800/40 via-yellow-950/0 to-neutral-950/0 pointer-events-none" />
        
        {/* Content Container - Hidden on Mobile */}
        <div className="hidden lg:flex flex-col items-center w-full h-full justify-center relative z-10">
            {/* Top Section: 3 Floating Cards */}
            <div className="relative w-full max-w-[500px] h-[350px] flex justify-center items-center scale-100 mb-12" style={{ perspective: "1200px" }}>
                {/* Left Card - Product/Tag */}
                <FloatingCard 
                  delay={0} 
                  className="w-40 h-40 z-10 -left-[40px] top-15 -rotate-12 bg-neutral-900 border-neutral-800" 
                  icon={({ className, size }) => <AnimatedBagIcon className={className} size={size} />}
                />
                {/* Right Card - Cart/Transaction */}
                <FloatingCard 
                  delay={2} 
                  className="w-40 h-40 z-10 -right-[40px] top-15 rotate-12 bg-neutral-900 border-neutral-800" 
                  icon={({ className, size }) => <AnimatedCartIcon className={className} size={size} />}
                />
                {/* Center Card (Main) - Marketplace/Store */}
                <FloatingCard 
                  delay={1} 
                  isCenter={true}
                  className="w-48 h-48 z-20 left-[calc(50%-100px)] top-0 -translate-x-1/2" 
                  icon={({ className, size }) => <AnimatedStoreIcon className={className} size={size} />}
                />
            </div>

            {/* Text Content */}
            <div className="relative z-10 w-full max-w-xl mx-auto flex flex-col items-center text-center">
              <h1 className="text-5xl font-bold text-white mb-12 leading-tight tracking-tight">
                Nous vous donnons <br />
                <span className="text-neutral-500">
                  une raison de plus d'être notre partenaire ?
                </span>
              </h1>
              
              <div className="flex flex-row items-center justify-between gap-1 w-full px-4 mb-16">
                  {/* Left Text Paragraph */}
                  <p className="text-neutral-100 text-left text-sm leading-relaxed max-w-[320px]">
                    Chaque jour, de plus en plus de commerçants développent leur activité en vendant sur LID. Ne restez pas simple spectateur.
                  </p>

                  {/* Right Social Proof Pill */}
                  <div className="flex items-center gap-3 bg-white border border-neutral-800 rounded-full py-2 pl-2 pr-5 shadow-lg">
                     <div className="flex -space-x-3" style={{ perspective: "1000px" }}>
                        {avatars.slice(0, 3).map((avatar, i) => (
                            <TokenAvatar key={i} src={avatar} index={i} />
                        ))}
                     </div>
                     <span className="text-black text-xs font-medium whitespace-nowrap">+500 partenaires</span>
                  </div>
              </div>
              
              {/* CTA Button */}
              <MotionLink 
                to="/seller-join" 
                className="group relative inline-flex items-center justify-center gap-3 bg-[#E3B576] text-black font-semibold text-lg py-4 px-8 rounded-full shadow-xl shadow-orange-500/20 w-full max-w-md overflow-hidden"
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                initial={{ opacity: 0, y: 20 }}
                animate={{ 
                    opacity: 1, 
                    y: 0,
                    boxShadow: ["0px 10px 15px -3px rgba(227, 181, 118, 0.1)", "0px 20px 25px -5px rgba(227, 181, 118, 0.3)", "0px 10px 15px -3px rgba(227, 181, 118, 0.1)"]
                }}
                transition={{ 
                    duration: 0.5,
                    boxShadow: {
                        duration: 3, 
                        repeat: Infinity, 
                        repeatType: "reverse"
                    }
                }}
              >
                 <motion.div 
                    className="absolute inset-0 bg-white/30 translate-x-[-100%] skew-x-12 group-hover:translate-x-[200%] transition-transform duration-1000 ease-in-out" 
                 />
                 <span className="relative z-10">Poursuivez votre aventure !</span>
                 <ArrowRight className="w-5 h-5 relative z-10 group-hover:translate-x-1 transition-transform" />
              </MotionLink>
            </div>
        </div>
      </div>

      {/* Right Side - Form */}
      <BackgroundLines 
        className="relative z-10 w-full min-h-screen max-h-screen overflow-y-auto lg:w-1/2 lg:h-auto flex flex-col items-center p-4 md:p-6 !bg-black/60 lg:!bg-neutral-950 backdrop-blur-sm lg:backdrop-blur-none" 
        svgOptions={{ duration: 10 }}
      >
        {/* Mobile Gradient */}
        <div className="absolute top-0 right-0 w-[300px] h-[300px] bg-[#E3B576]/10 blur-[100px] rounded-full pointer-events-none lg:hidden" />

        <div className="my-auto w-full flex flex-col items-center py-6">
        <div className="w-full max-w-md space-y-6 lg:space-y-8 relative z-10 scale-100 origin-center">
          <motion.div 
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            className="space-y-6 lg:space-y-8"
          >
            <div className="text-center ">
              <h2 className="text-2xl md:text-3xl font-bold mb-2 text-white">
                Bienvenue
              </h2>
              <p className="text-neutral-400 text-sm md:text-base">
                Connectez-vous ou inscrivez-vous pour continuer.
              </p>
            </div>

            {/* Social Buttons */}
            <div className="">
              <div className="flex w-full items-center justify-center">
                <div ref={googleButtonRef} />
              </div>
              {renderFallbackButton && (
                <div className="mt-2 text-center text-xs text-neutral-500">
                  Chargement du bouton Google...
                </div>
              )}
            </div>

            <p className="flex items-start justify-center gap-2 text-center text-xs text-neutral-400">
              <Info size={14} className="mt-0.5 shrink-0 text-[#E3B576]" aria-hidden="true" />
              <span>Vous pouvez aussi vous connecter avec une adresse e-mail autre que Google.</span>
            </p>

            <div className="flex items-center gap-3 text-xs uppercase tracking-wide text-neutral-600" aria-hidden="true">
              <span className="h-px flex-1 bg-neutral-800" />
              ou avec votre e-mail
              <span className="h-px flex-1 bg-neutral-800" />
            </div>

            <CustomerAuthForm onSuccess={() => navigate(returnTo, { replace: true })} />

            <div className="text-center text-sm">
              <span className="text-neutral-500">
                Vous souhaitez vendre sur LID ?{" "}
              </span>
              <button 
                onClick={() => navigate("/seller-join")}
                className="gold-text text-[#E3B576] font-medium hover:underline"
              >
                Devenez partenaire
              </button>
            </div>
          </motion.div>
        </div>
          
          <div className="mt-8 text-center">
              <Link to="/" className="text-xs text-neutral-600 hover:text-white transition-colors flex items-center justify-center gap-1 z-50 relative">
                 <ArrowRight size={12} className="rotate-180" /> Retour à l'accueil
              </Link>
          </div>
        </div>
      </BackgroundLines>
    </div>
  );
}

