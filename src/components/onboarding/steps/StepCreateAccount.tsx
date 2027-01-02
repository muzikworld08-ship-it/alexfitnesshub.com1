import React, { useState } from "react";
import { AlertCircle, Check, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { useApp } from "../../../context/AppContext";

interface StepCreateAccountProps {
  defaultName?: string;
  marketingOptIn: boolean;
  onChangeMarketingOptIn: (checked: boolean) => void;
  onAuthComplete: () => void;
}

function formatAuthError(err: unknown): string {
  const code = String((err as { code?: string })?.code || "");
  if (code.includes("email-already-in-use")) {
    return "This email already has an account. Switch to Log in below.";
  }
  if (code.includes("invalid-email")) {
    return "Please enter a valid email address.";
  }
  if (code.includes("weak-password")) {
    return "Password must be at least 6 characters.";
  }
  if (code.includes("wrong-password") || code.includes("invalid-credential")) {
    return "Email or password is incorrect.";
  }
  if (code.includes("user-not-found")) {
    return "No account found with this email.";
  }
  if (code.includes("popup-closed-by-user")) {
    return "Sign-in window was closed. Please try again.";
  }
  const msg = String((err as { message?: string })?.message || "").trim();
  return msg || "Could not complete sign-in. Please try again.";
}

export default function StepCreateAccount({
  defaultName = "",
  marketingOptIn,
  onChangeMarketingOptIn,
  onAuthComplete,
}: StepCreateAccountProps) {
  const { loginWithGoogle, loginWithApple, signUpEmail, loginEmail } = useApp();

  const [mode, setMode] = useState<"signup" | "login">("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [oauthBusy, setOauthBusy] = useState<"google" | "apple" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleOAuth = async (provider: "google" | "apple") => {
    setError(null);
    setOauthBusy(provider);
    try {
      if (provider === "google") {
        await loginWithGoogle({ allowCreateAccount: true });
      } else {
        await loginWithApple({ allowCreateAccount: true });
      }
      onAuthComplete();
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setOauthBusy(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "signup") {
        await signUpEmail(cleanEmail, password, defaultName.trim() || "Athlete", true);
      } else {
        await loginEmail(cleanEmail, password, true);
      }
      onAuthComplete();
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const busy = submitting || oauthBusy !== null;

  return (
    <div className="flex flex-col gap-3.5">
      {/* Google Sign-Up / Sign-In button */}
      <button
        id="onboarding-google-auth-btn"
        type="button"
        disabled={busy}
        onClick={() => handleOAuth("google")}
        className="w-full min-h-[52px] px-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--fg)] text-sm font-extrabold flex items-center justify-center gap-3 cursor-pointer active:scale-[0.98] transition disabled:opacity-60"
      >
        {oauthBusy === "google" ? (
          <span className="w-5 h-5 rounded-full border-2 border-[var(--fg-muted)]/40 border-t-[var(--fg)] animate-spin" />
        ) : (
          <>
            <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.18v2.73h5.51c-.24 1.28-.96 2.36-2.04 3.09v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.52 0-.6-.05-1.18-.15-1.73z"
                opacity="0.9"
              />
              <path
                fill="currentColor"
                d="M12.17 22c2.75 0 5.06-.91 6.75-2.46l-3.3-2.56c-.91.61-2.08.97-3.45.97-2.65 0-4.9-1.79-5.7-4.2H3.06v2.64A10.17 10.17 0 0 0 12.17 22z"
                opacity="0.7"
              />
              <path
                fill="currentColor"
                d="M6.47 13.75a6.1 6.1 0 0 1 0-3.9V7.21H3.06a10.17 10.17 0 0 0 0 9.18l3.41-2.64z"
                opacity="0.55"
              />
              <path
                fill="currentColor"
                d="M12.17 6.05c1.5 0 2.84.51 3.9 1.52l2.92-2.92C17.22 2.98 14.92 2 12.17 2 8.21 2 4.78 4.27 3.06 7.21l3.41 2.64c.8-2.41 3.05-3.8 5.7-3.8z"
                opacity="0.8"
              />
            </svg>
            <span>Continue with Google</span>
          </>
        )}
      </button>

      {/* Apple Sign-Up / Sign-In button */}
      <button
        id="onboarding-apple-auth-btn"
        type="button"
        disabled={busy}
        onClick={() => handleOAuth("apple")}
        className="w-full min-h-[52px] px-4 rounded-2xl border border-neutral-800 bg-black hover:bg-[#18181D] text-white text-sm font-extrabold flex items-center justify-center gap-3 cursor-pointer active:scale-[0.98] transition disabled:opacity-60"
      >
        {oauthBusy === "apple" ? (
          <span className="w-5 h-5 rounded-full border-2 border-white/40 border-t-white animate-spin" />
        ) : (
          <>
            <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current shrink-0" aria-hidden="true">
              <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.85c.65-.8 1.1-1.92.98-3.04-1 .04-2.16.67-2.84 1.47-.58.67-1.1 1.77-.96 2.87 1.11.08 2.19-.57 2.82-1.3" />
            </svg>
            <span>Continue with Apple</span>
          </>
        )}
      </button>

      <div className="flex items-center gap-3 px-2" aria-hidden="true">
        <div className="h-px flex-1 bg-[var(--line)]" />
        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
          or with email
        </span>
        <div className="h-px flex-1 bg-[var(--line)]" />
      </div>

      {/* Email / Password form */}
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="relative">
          <Mail className="w-5 h-5 text-[var(--fg-muted)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="onboarding-email-input"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email address"
            className="w-full min-h-[52px] pl-12 pr-4 rounded-2xl bg-[var(--surface)] border border-[var(--line)] text-[var(--fg)] placeholder:text-[var(--fg-muted)] text-[15px] font-medium focus:outline-none focus:border-[var(--primary)]"
          />
        </div>

        <div className="relative">
          <Lock className="w-5 h-5 text-[var(--fg-muted)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="onboarding-password-input"
            type={showPass ? "text" : "password"}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === "signup" ? "Create a password (6+ chars)" : "Password"}
            className="w-full min-h-[52px] pl-12 pr-12 rounded-2xl bg-[var(--surface)] border border-[var(--line)] text-[var(--fg)] placeholder:text-[var(--fg-muted)] text-[15px] font-medium focus:outline-none focus:border-[var(--primary)]"
          />
          <button
            type="button"
            onClick={() => setShowPass((s) => !s)}
            aria-label={showPass ? "Hide password" : "Show password"}
            className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-xl flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer"
          >
            {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>

        {mode === "signup" && (
          <button
            type="button"
            role="checkbox"
            aria-checked={marketingOptIn}
            onClick={() => onChangeMarketingOptIn(!marketingOptIn)}
            className="flex items-start gap-2.5 text-left px-1 py-1 text-xs text-[var(--fg-muted)] cursor-pointer"
          >
            <span
              aria-hidden="true"
              className={`w-5 h-5 mt-0.5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors ${
                marketingOptIn
                  ? "bg-[var(--primary)] border-[var(--primary)] text-white"
                  : "border-[var(--line)] bg-transparent"
              }`}
            >
              {marketingOptIn && <Check className="w-3 h-3 stroke-[3]" />}
            </span>
            <span className="leading-snug">
              Optional: email me occasional training tips and app updates.
            </span>
          </button>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-[var(--danger)]/50 bg-[var(--danger)]/10 px-4 py-3 flex items-start gap-2.5 text-xs font-semibold text-[var(--fg)] leading-relaxed"
          >
            <AlertCircle className="w-4 h-4 text-[var(--danger)] shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          id="onboarding-email-submit-btn"
          type="submit"
          disabled={busy}
          className="w-full min-h-[52px] px-6 rounded-2xl bg-[var(--primary)] text-white text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99] transition disabled:opacity-60"
        >
          {submitting ? (
            <span className="w-5 h-5 rounded-full border-2 border-white/40 border-t-white animate-spin" />
          ) : (
            <span>{mode === "signup" ? "Create Account" : "Log In"}</span>
          )}
        </button>
      </form>

      <p className="text-center text-sm text-[var(--fg-muted)]">
        {mode === "signup" ? "Already have an account?" : "New to AlexFitnessHub?"}{" "}
        <button
          type="button"
          onClick={() => {
            setMode((m) => (m === "signup" ? "login" : "signup"));
            setError(null);
          }}
          className="font-bold text-[var(--primary)] underline underline-offset-4 cursor-pointer min-h-[44px] inline-flex items-center px-1"
        >
          {mode === "signup" ? "Log in" : "Create account"}
        </button>
      </p>
    </div>
  );
}
