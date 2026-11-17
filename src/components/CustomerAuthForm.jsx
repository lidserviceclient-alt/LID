import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Eye, EyeOff, KeyRound, Lock, Mail, User, X } from "lucide-react";
import { toast } from "sonner";
import {
  loginCustomerLocal,
  registerCustomer,
  resendCustomerEmailVerification,
  verifyCustomerEmail,
} from "@/services/authService.js";
import { friendlyErrorMessage } from "@/utils/errorMessages.js";
import {
  passwordChecks,
  passwordStrength,
  validateEmail,
  validateName,
  validatePassword,
} from "@/utils/passwordPolicy.js";
import ResetPasswordForm from "./ResetPasswordForm.jsx";

const inputClass = (invalid) =>
  `w-full bg-neutral-900 border rounded-xl pl-11 pr-4 py-3 text-white placeholder:text-neutral-600 focus:outline-none focus:ring-2 focus:border-transparent transition-all ${
    invalid ? "border-red-500/70 focus:ring-red-500" : "border-neutral-800 focus:ring-[#E3B576]"
  }`;

const STRENGTH_COLORS = ["bg-neutral-800", "bg-red-500", "bg-amber-500", "bg-lime-500", "bg-emerald-500"];

/** Message lisible selon le statut HTTP : l'API répond volontairement de façon générique à la connexion. */
function authErrorMessage(error, mode) {
  const status = error?.response?.status;
  if (status === 401 && mode === "login") return "Email ou mot de passe incorrect.";
  if (status === 409) return error?.response?.data?.errorMessage || "Un compte existe déjà avec cette adresse e-mail.";
  if (status === 403) return "Ce compte est suspendu. Contactez le support.";
  if (status === 400 && mode === "verify") return "Code invalide ou expiré. Vérifiez le code ou demandez-en un nouveau.";
  if (status === 429) {
    const wait = Number(error?.response?.headers?.["retry-after"]);
    return Number.isFinite(wait) && wait > 0
      ? `Trop de tentatives. Réessayez dans ${wait} seconde${wait > 1 ? "s" : ""}.`
      : "Trop de tentatives. Patientez un instant puis réessayez.";
  }
  if (status === 400) {
    return friendlyErrorMessage(error, "Les informations saisies ne sont pas valides.");
  }
  return friendlyErrorMessage(error, "Une erreur est survenue. Veuillez réessayer.");
}

function Field({ id, label, icon: Icon, error, children, trailing }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium text-neutral-300">{label}</label>
      <div className="relative">
        <Icon className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-500 pointer-events-none" size={18} />
        {children}
        {trailing}
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-red-400">{error}</p>
      )}
    </div>
  );
}

function PasswordToggle({ shown, onToggle }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={shown ? "Masquer le mot de passe" : "Afficher le mot de passe"}
      className="absolute right-4 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white transition-colors"
    >
      {shown ? <EyeOff size={18} /> : <Eye size={18} />}
    </button>
  );
}

const EMAIL_NOT_VERIFIED = "EMAIL_NOT_VERIFIED";
const RESEND_COOLDOWN_SECONDS = 60;

/** Saisie du code à 6 chiffres envoyé par e-mail à l'inscription ; ouvre la session une fois validé. */
function VerifyEmailStep({ email, devCode, onVerified, onBack }) {
  const uid = useId();
  const [code, setCode] = useState(devCode || "");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const submit = async (event) => {
    event.preventDefault();
    const digits = code.replace(/\D/g, "");
    if (digits.length !== 6) {
      setError("Saisissez le code à 6 chiffres reçu par e-mail.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await verifyCustomerEmail({ email, code: digits });
      toast.success("Adresse e-mail confirmée. Bienvenue !");
      onVerified?.();
    } catch (err) {
      setError(authErrorMessage(err, "verify"));
    } finally {
      setSubmitting(false);
    }
  };

  const resend = async () => {
    try {
      const data = await resendCustomerEmailVerification(email);
      setCooldown(RESEND_COOLDOWN_SECONDS);
      if (data?.devCode) setCode(data.devCode);
      toast.success("Si l'adresse est en attente de confirmation, un nouveau code a été envoyé.");
    } catch (err) {
      setError(authErrorMessage(err, "verify"));
    }
  };

  return (
    <div className="space-y-5">
      <div className="text-center">
        <h2 className="text-xl font-bold text-white">Confirmez votre e-mail</h2>
        <p className="mt-1 text-sm text-neutral-400">
          Nous avons envoyé un code à 6 chiffres à <span className="text-white">{email}</span>. Il expire dans 15 minutes.
        </p>
      </div>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field id={`${uid}-code`} label="Code de confirmation" icon={KeyRound} error="">
          <input
            id={`${uid}-code`} type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
            value={code} onChange={(e) => { setCode(e.target.value); setError(""); }}
            className={`${inputClass(Boolean(error))} tracking-widest font-mono`} placeholder="123456"
          />
        </Field>
        {error && (
          <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</div>
        )}
        <button
          type="submit" disabled={submitting}
          className="w-full bg-[#E3B576] text-black font-bold rounded-xl py-3.5 flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
        >
          {submitting ? (
            <>
              <span className="w-5 h-5 border-2 border-black border-t-transparent rounded-full animate-spin" aria-hidden="true" />
              <span>Vérification...</span>
            </>
          ) : "Confirmer"}
        </button>
      </form>
      <div className="flex items-center justify-between text-sm">
        <button type="button" onClick={onBack} className="text-neutral-500 hover:text-white">Retour</button>
        <button
          type="button" onClick={resend} disabled={cooldown > 0}
          className="text-[#E3B576] hover:underline disabled:opacity-50 disabled:no-underline"
        >
          {cooldown > 0 ? `Renvoyer le code (${cooldown} s)` : "Renvoyer le code"}
        </button>
      </div>
    </div>
  );
}

/**
 * Connexion / inscription client par email + mot de passe (en plus de Google).
 * Après succès, la session est ouverte (jeton en mémoire + cookie refresh) : `onSuccess` redirige.
 */
export default function CustomerAuthForm({ onSuccess }) {
  const uid = useId();
  const [mode, setMode] = useState("login"); // login | register | reset | verify
  const [verifyInfo, setVerifyInfo] = useState({ email: "", devCode: "" });
  const [values, setValues] = useState({ firstName: "", lastName: "", email: "", password: "", confirm: "" });
  const [touched, setTouched] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const submittingRef = useRef(false);

  const isRegister = mode === "register";

  const errors = {
    firstName: isRegister ? validateName(values.firstName, "Le prénom") : "",
    lastName: isRegister ? validateName(values.lastName, "Le nom") : "",
    email: validateEmail(values.email),
    password: isRegister
      ? validatePassword(values.password)
      : values.password ? "" : "Le mot de passe est obligatoire.",
    confirm: isRegister
      ? !values.confirm
        ? "Confirmez votre mot de passe."
        : values.confirm !== values.password
          ? "Les mots de passe ne correspondent pas."
          : ""
      : "",
  };
  const visibleError = (field) => (touched[field] ? errors[field] : "");
  const hasErrors = Object.values(errors).some(Boolean);

  const update = (field) => (event) => {
    setValues((prev) => ({ ...prev, [field]: event.target.value }));
    if (formError) setFormError("");
  };
  const blur = (field) => () => setTouched((prev) => ({ ...prev, [field]: true }));

  const switchMode = (next) => {
    setMode(next);
    setTouched({});
    setFormError("");
    setShowPassword(false);
    setShowConfirm(false);
    setValues((prev) => ({ ...prev, password: "", confirm: "" }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submittingRef.current) return;
    setTouched({ firstName: true, lastName: true, email: true, password: true, confirm: true });
    if (hasErrors) return;

    submittingRef.current = true;
    setSubmitting(true);
    setFormError("");
    try {
      const email = values.email.trim();
      if (isRegister) {
        const result = await registerCustomer({
          firstName: values.firstName.trim(),
          lastName: values.lastName.trim(),
          email,
          password: values.password,
        });
        if (result?.verificationRequired) {
          setVerifyInfo({ email, devCode: result.devCode || "" });
          setValues((prev) => ({ ...prev, password: "", confirm: "" }));
          setMode("verify");
          return;
        }
        toast.success("Compte créé. Bienvenue !");
      } else {
        await loginCustomerLocal({ email, password: values.password });
      }
      onSuccess?.();
    } catch (error) {
      if (!isRegister && error?.response?.status === 403 && error?.response?.data?.errorMessage === EMAIL_NOT_VERIFIED) {
        setVerifyInfo({ email: values.email.trim(), devCode: "" });
        setValues((prev) => ({ ...prev, password: "", confirm: "" }));
        setMode("verify");
        return;
      }
      setFormError(authErrorMessage(error, mode));
      // Le mot de passe n'est jamais conservé après un échec de connexion.
      setValues((prev) => ({ ...prev, password: "", confirm: "" }));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (mode === "verify") {
    return <VerifyEmailStep email={verifyInfo.email} devCode={verifyInfo.devCode} onVerified={onSuccess} onBack={() => switchMode("login")} />;
  }

  if (mode === "reset") {
    return <ResetPasswordForm initialEmail={values.email} onBack={() => switchMode("login")} />;
  }

  const strength = passwordStrength(values.password);
  const ids = {
    firstName: `${uid}-firstName`,
    lastName: `${uid}-lastName`,
    email: `${uid}-email`,
    password: `${uid}-password`,
    confirm: `${uid}-confirm`,
  };

  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="Connexion ou inscription" className="grid grid-cols-2 rounded-xl bg-neutral-900 p-1 text-sm">
        {[["login", "Connexion"], ["register", "Créer un compte"]].map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={mode === key}
            onClick={() => switchMode(key)}
            className={`rounded-lg py-2 font-medium transition-colors ${
              mode === key ? "bg-[#E3B576] text-black" : "text-neutral-400 hover:text-white"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <AnimatePresence initial={false}>
          {isRegister && (
            <motion.div
              key="names"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="grid grid-cols-1 sm:grid-cols-2 gap-4 overflow-hidden px-0.5"
            >
              <Field id={ids.firstName} label="Prénom" icon={User} error={visibleError("firstName")}>
                <input
                  id={ids.firstName} type="text" autoComplete="given-name" maxLength={100}
                  value={values.firstName} onChange={update("firstName")} onBlur={blur("firstName")}
                  aria-invalid={Boolean(visibleError("firstName"))}
                  aria-describedby={visibleError("firstName") ? `${ids.firstName}-error` : undefined}
                  className={inputClass(visibleError("firstName"))} placeholder="Awa"
                />
              </Field>
              <Field id={ids.lastName} label="Nom" icon={User} error={visibleError("lastName")}>
                <input
                  id={ids.lastName} type="text" autoComplete="family-name" maxLength={100}
                  value={values.lastName} onChange={update("lastName")} onBlur={blur("lastName")}
                  aria-invalid={Boolean(visibleError("lastName"))}
                  aria-describedby={visibleError("lastName") ? `${ids.lastName}-error` : undefined}
                  className={inputClass(visibleError("lastName"))} placeholder="Koné"
                />
              </Field>
            </motion.div>
          )}
        </AnimatePresence>

        <Field id={ids.email} label="Adresse e-mail" icon={Mail} error={visibleError("email")}>
          <input
            id={ids.email} type="email" inputMode="email" autoComplete="email" maxLength={254}
            value={values.email} onChange={update("email")} onBlur={blur("email")}
            aria-invalid={Boolean(visibleError("email"))}
            aria-describedby={visibleError("email") ? `${ids.email}-error` : undefined}
            className={inputClass(visibleError("email"))} placeholder="ex. awa.kone@gmail.com"
          />
        </Field>

        <Field
          id={ids.password} label="Mot de passe" icon={Lock} error={visibleError("password")}
          trailing={<PasswordToggle shown={showPassword} onToggle={() => setShowPassword((v) => !v)} />}
        >
          <input
            id={ids.password} type={showPassword ? "text" : "password"}
            autoComplete={isRegister ? "new-password" : "current-password"} maxLength={72}
            value={values.password} onChange={update("password")} onBlur={blur("password")}
            aria-invalid={Boolean(visibleError("password"))}
            aria-describedby={visibleError("password") ? `${ids.password}-error` : undefined}
            className={`${inputClass(visibleError("password"))} pr-12`}
            placeholder={isRegister ? "8 caractères minimum" : "Votre mot de passe"}
          />
        </Field>

        {isRegister && (
          <div className="space-y-2" aria-live="polite">
            <div className="flex gap-1" aria-hidden="true">
              {[1, 2, 3, 4].map((i) => (
                <span key={i} className={`h-1 flex-1 rounded-full ${i <= strength.score ? STRENGTH_COLORS[strength.score] : "bg-neutral-800"}`} />
              ))}
            </div>
            {values.password && <p className="text-xs text-neutral-400">Robustesse : {strength.label}</p>}
            <ul className="grid gap-1 text-xs">
              {passwordChecks(values.password).map((check) => (
                <li key={check.id} className={`flex items-center gap-1.5 ${check.ok ? "text-emerald-400" : "text-neutral-500"}`}>
                  {check.ok ? <Check size={12} /> : <X size={12} />}
                  {check.label}
                </li>
              ))}
            </ul>
          </div>
        )}

        {isRegister && (
          <Field
            id={ids.confirm} label="Confirmer le mot de passe" icon={Lock} error={visibleError("confirm")}
            trailing={<PasswordToggle shown={showConfirm} onToggle={() => setShowConfirm((v) => !v)} />}
          >
            <input
              id={ids.confirm} type={showConfirm ? "text" : "password"} autoComplete="new-password" maxLength={72}
              value={values.confirm} onChange={update("confirm")} onBlur={blur("confirm")}
              aria-invalid={Boolean(visibleError("confirm"))}
              aria-describedby={visibleError("confirm") ? `${ids.confirm}-error` : undefined}
              className={`${inputClass(visibleError("confirm"))} pr-12`} placeholder="Répétez le mot de passe"
            />
          </Field>
        )}

        {formError && (
          <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {formError}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full bg-[#E3B576] text-black font-bold rounded-xl py-3.5 hover:shadow-lg hover:shadow-orange-500/20 transition-all flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
        >
          {submitting ? (
            <>
              <span className="w-5 h-5 border-2 border-black border-t-transparent rounded-full animate-spin" aria-hidden="true" />
              <span>{isRegister ? "Création du compte..." : "Connexion..."}</span>
            </>
          ) : isRegister ? "Créer mon compte" : "Se connecter"}
        </button>

        {!isRegister && (
          <p className="text-center text-sm">
            <button type="button" onClick={() => switchMode("reset")} className="text-neutral-400 hover:text-[#E3B576] hover:underline">
              Mot de passe oublié ?
            </button>
          </p>
        )}
        {isRegister && (
          <p className="text-xs text-neutral-500 text-center">
            Déjà un compte Google avec cette adresse ? Connectez-vous avec Google, ou utilisez « Mot de passe oublié » pour y associer un mot de passe.
          </p>
        )}
      </form>
    </div>
  );
}
