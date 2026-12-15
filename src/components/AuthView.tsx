import React, { useState, useEffect } from "react";
import { useApp } from "../context/AppContext";
import {
  Mail, Lock, User, CheckCircle, AlertCircle, Eye, EyeOff,
  ArrowRight, ChevronLeft, ShieldCheck, Dumbbell, Sparkles, KeyRound, HelpCircle, Check, X
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import Logo from "./Logo";
import LoginVideoBackground from "./auth/LoginVideoBackground";
import { registerOverlayBackHandler, triggerAppBack } from "../utils/backNavigation";
import { sanitizeUsernameInput, validateUsername } from "../utils/username";

interface AuthViewProps {
  initialMode?: "signin" | "signup" | "forgot";
  onSuccess?: () => void;
}

export default function AuthView({ initialMode = "signin", onSuccess }: AuthViewProps) {
  const { 
    user, 
    loginEmail, 
    signUpEmail, 
    loginWithGoogle, 
    loginWithApple, 
    sendPasswordReset, 
    setView,
    replaceView,
    currentView,
    authError,
    clearAuthError
  } = useApp();

  const [isSignUp, setIsSignUp] = useState<boolean>(
    initialMode === "signup" || currentView === "signup" || currentView === "register"
  );
  const [isForgot, setIsForgot] = useState<boolean>(initialMode === "forgot");
  const [isSheetOpen, setIsSheetOpen] = useState<boolean>(
    initialMode === "signup" ||
      initialMode === "forgot" ||
      currentView === "signup" ||
      currentView === "register"
  );
  const [sheetMaxHeight, setSheetMaxHeight] = useState<string>("90dvh");

  const [email, setEmail] = useState<string>(() => {
    try {
      return localStorage.getItem("fit_saved_email") || "";
    } catch (e) {
      return "";
    }
  });
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [fitnessExperienceLevel, setFitnessExperienceLevel] = useState<string>("Beginner");

  // Field-specific touched state for natural progressive validation
  const [touched, setTouched] = useState<{
    email?: boolean;
    password?: boolean;
    name?: boolean;
    username?: boolean;
  }>({});

  // Adjust slide-up sheet max-height dynamically when mobile soft keyboard resizes visualViewport
  useEffect(() => {
    if (typeof window === "undefined" || !window.visualViewport) return;
    const vv = window.visualViewport;
    const updateHeight = () => {
      const maxPx = Math.max(320, Math.floor(vv.height * 0.9));
      setSheetMaxHeight(`${maxPx}px`);
    };
    updateHeight();
    vv.addEventListener("resize", updateHeight);
    vv.addEventListener("scroll", updateHeight);
    return () => {
      vv.removeEventListener("resize", updateHeight);
      vv.removeEventListener("scroll", updateHeight);
    };
  }, []);

  // Close sheet on Escape or Back button when not submitting
  useEffect(() => {
    if (!isSheetOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) {
        setIsSheetOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    const unregisterBack = registerOverlayBackHandler("auth-sheet", () => {
      if (!submitting) {
        setIsSheetOpen(false);
      }
      return true;
    });
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      unregisterBack();
    };
  }, [isSheetOpen, submitting]);

  // Sync mode if currentView changes externally
  useEffect(() => {
    if (currentView === "signup" || currentView === "register") {
      setIsSignUp(true);
      setIsForgot(false);
      setIsSheetOpen(true);
    } else if (currentView === "login" || currentView === "signin") {
      setIsSignUp(false);
      setIsForgot(false);
    }
  }, [currentView]);

  // Surface why a Google/Apple sign-in failed. This is the page the browser lands
  // back on after an OAuth redirect, so this is the primary place a redirect-flow
  // failure becomes visible to the user instead of silently reverting to sign-up.
  useEffect(() => {
    if (authError) {
      setError(authError.message);
      setErrorCode(authError.code);
      if (authError.provider === "google" || authError.provider === "apple") {
        setIsSignUp(false);
        setIsForgot(false);
      }
      setIsSheetOpen(true);
      clearAuthError();
    }
  }, [authError, clearAuthError]);

  // If user is already authenticated, replace-redirect so Back never returns to login
  useEffect(() => {
    if (user) {
      if (user.onboarded === false && user.role !== "admin") {
        replaceView("onboarding");
        return;
      }
      const attempted = localStorage.getItem("fit_attempted_view");
      if (attempted && attempted !== "home" && attempted !== "login" && attempted !== "signin" && attempted !== "signup" && attempted !== "register") {
        localStorage.removeItem("fit_attempted_view");
        replaceView(attempted);
      } else {
        replaceView("progress-tracker");
      }
    }
  }, [user, replaceView]);

  const [validation, setValidation] = useState<{
    email?: string;
    password?: string;
    name?: string;
    username?: string;
  }>({});

  const validateEmail = (val: string): string => {
    const clean = (val || "").trim();
    if (!clean) {
      return "Email address is required.";
    }
    if (!clean.includes("@")) {
      return "Email must include an '@' sign (e.g. athlete@example.com).";
    }
    const parts = clean.split("@");
    if (!parts[0] || parts[0].length === 0) {
      return "Please enter a username before the '@' sign.";
    }
    if (!parts[1] || !parts[1].includes(".")) {
      return "Please enter a valid domain with an extension (e.g. gmail.com).";
    }
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!emailRegex.test(clean)) {
      return "Please enter a valid email address (e.g. athlete@example.com).";
    }
    return "";
  };

  const validatePassword = (val: string): string => {
    if (!val) {
      return "Password is required.";
    }
    if (val.length < 6) {
      return `Password does not meet requirements: must be at least 6 characters (${val.length}/6 entered).`;
    }
    return "";
  };

  const validateName = (val: string): string => {
    const clean = (val || "").trim();
    if (!clean) {
      return "Athlete name is required.";
    }
    if (clean.length < 2) {
      return "Athlete name must be at least 2 characters.";
    }
    return "";
  };

  // Live password requirements evaluation for sign-up guidance
  const passHasMinLength = password.length >= 6;
  const passHasLetter = /[a-zA-Z]/.test(password);
  const passHasNumberOrSpecial = /[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password);

  const getPasswordStrength = () => {
    if (!password) return { label: "None", color: "bg-neutral-300 dark:bg-neutral-700", percent: 0, textColor: "text-[#555555] dark:text-neutral-400" };
    let score = 0;
    if (passHasMinLength) score += 1;
    if (passHasLetter) score += 1;
    if (passHasNumberOrSpecial) score += 1;
    if (password.length >= 10) score += 1;

    if (score <= 1) return { label: "Weak (6+ chars required)", color: "bg-rose-500", percent: 30, textColor: "text-rose-600 dark:text-rose-400" };
    if (score === 2 || score === 3) return { label: "Good", color: "bg-amber-500", percent: 70, textColor: "text-amber-700 dark:text-amber-400" };
    return { label: "Strong", color: "bg-emerald-500", percent: 100, textColor: "text-emerald-700 dark:text-emerald-400" };
  };

  const strength = getPasswordStrength();

  const handleEmailChange = (val: string) => {
    setEmail(val);
    setError("");
    setErrorCode(null);
    if (touched.email || val.length > 3) {
      setValidation(prev => ({ ...prev, email: validateEmail(val) }));
    }
  };

  const handlePasswordChange = (val: string) => {
    setPassword(val);
    setError("");
    setErrorCode(null);
    if (touched.password || val.length > 0) {
      setValidation(prev => ({ ...prev, password: validatePassword(val) }));
    }
  };

  const handleNameChange = (val: string) => {
    setName(val);
    setError("");
    setErrorCode(null);
    if (touched.name || val.length > 1) {
      setValidation(prev => ({ ...prev, name: validateName(val) }));
    }
  };

  const handleUsernameChange = (val: string) => {
    const clean = sanitizeUsernameInput(val);
    setUsername(clean);
    setError("");
    setErrorCode(null);
    if (touched.username || clean.length > 0) {
      setValidation(prev => ({ ...prev, username: validateUsername(clean) }));
    }
  };

  const handleSuccessfulAuth = (isNewUser: boolean = false) => {
    if (onSuccess) {
      onSuccess();
    }
    if (isNewUser) {
      replaceView("onboarding");
      return;
    }
    const attempted = localStorage.getItem("fit_attempted_view");
    if (attempted && attempted !== "home" && attempted !== "login" && attempted !== "signin" && attempted !== "signup" && attempted !== "register") {
      localStorage.removeItem("fit_attempted_view");
      replaceView(attempted);
    } else {
      replaceView("progress-tracker");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setErrorCode(null);
    setMessage("");

    setTouched({ email: true, password: true, name: true, username: true });

    const cleanEmail = email.trim();
    const cleanPass = password;
    const cleanName = name.trim();
    const cleanUsername = sanitizeUsernameInput(username).trim();

    const emailErr = validateEmail(cleanEmail);
    const passwordErr = !isForgot ? validatePassword(cleanPass) : "";
    const nameErr = (isSignUp && !isForgot) ? validateName(cleanName) : "";
    const usernameErr = (isSignUp && !isForgot) ? validateUsername(cleanUsername) : "";

    setValidation({
      email: emailErr,
      password: passwordErr,
      name: nameErr,
      username: usernameErr
    });

    if (emailErr || passwordErr || nameErr || usernameErr) {
      setError(emailErr || passwordErr || nameErr || usernameErr || "Please verify your input before submitting.");
      return;
    }

    setSubmitting(true);

    try {
      if (isForgot) {
        await sendPasswordReset(cleanEmail);
        setMessage(`A password reset link has been dispatched to ${cleanEmail}. Please check your inbox and spam folder.`);
      } else if (isSignUp) {
        try {
          localStorage.setItem("fit_athlete_fitness_level", fitnessExperienceLevel.toLowerCase());
          localStorage.setItem("fit_user_fitness_level", fitnessExperienceLevel.toLowerCase());
        } catch (e) {}
        await signUpEmail(cleanEmail, cleanPass, cleanName, rememberMe, cleanUsername);
        handleSuccessfulAuth(true);
      } else {
        await loginEmail(cleanEmail, cleanPass, rememberMe);
        handleSuccessfulAuth(false);
      }
    } catch (err: any) {
      const code = err?.code || "";
      setErrorCode(code);
      
      if (code === "auth/wrong-password" || code === "auth/invalid-credential") {
        setError("Incorrect credentials. The password you entered is incorrect, or no account exists with this email address.");
      } else if (code === "auth/user-not-found") {
        setError("No athlete account was found with this email address. Please double-check your spelling or create a new account.");
      } else if (code === "auth/invalid-email") {
        setError("The email address you entered is invalid. Please check your spelling.");
      } else if (code === "auth/email-already-in-use") {
        setError("An account with this email address is already registered. Please sign in with your password instead.");
      } else if (code === "auth/weak-password") {
        setError("Password does not meet security requirements. It must be at least 6 characters long.");
      } else {
        setError(err?.message || "An authentication error occurred. Please verify your credentials and try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleOAuth = async (provider: "google" | "apple") => {
    setError("");
    setErrorCode(null);
    clearAuthError();
    setSubmitting(true);
    try {
      if (provider === "google") {
        await loginWithGoogle();
      } else {
        await loginWithApple();
      }
    } catch (err: any) {
      setError(err?.message || `${provider === "google" ? "Google" : "Apple"} sign-in failed to start.`);
      setSubmitting(false);
    }
  };

  const openSheetInMode = (mode: "signin" | "signup") => {
    setIsSignUp(mode === "signup");
    setIsForgot(false);
    setError("");
    setErrorCode(null);
    setMessage("");
    setValidation({});
    setIsSheetOpen(true);
  };

  return (
    <div className="relative min-h-[100dvh] w-full flex flex-col justify-between px-4 sm:px-6 pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] text-white overflow-x-hidden">
      <LoginVideoBackground />

      {/* Top Header: Round 40px Back Button + Gold Logo */}
      <header className="relative z-10 w-full max-w-md mx-auto flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => triggerAppBack()}
          aria-label="Go back"
          className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-black/55 hover:bg-black/80 border border-white/15 backdrop-blur-md flex items-center justify-center text-white transition active:scale-95 cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <Logo variant="gold" size="sm" showText={true} showSubtext={false} />
        <div className="w-10 shrink-0" aria-hidden="true" />
      </header>

      {/* Center breathing space so the looping video athlete remains the focal point */}
      <div className="flex-1 min-h-[120px]" />

      {/* Bottom Glass Welcome Card */}
      <section className="relative z-10 w-full max-w-md mx-auto">
        <div className="afh-glass-card rounded-3xl p-5 sm:p-6 bg-black/65 backdrop-blur-xl border border-white/15 shadow-2xl space-y-4">
          <div className="space-y-1.5 text-left">
            <span className="text-[10px] font-mono font-bold uppercase tracking-[0.2em] text-[#D4AF37]">
              Train • Transform • Thrive
            </span>
            <h1 className="text-2xl sm:text-[26px] font-black font-sans tracking-tight text-white leading-tight">
              Welcome to ALEXFITNESSHUB
            </h1>
            <p className="text-xs sm:text-sm text-neutral-300 font-medium leading-relaxed">
              Structured workouts, live GPS cardio, and real daily progress in one athlete hub.
            </p>
          </div>

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => openSheetInMode("signin")}
              className="afh-btn-red-glow w-full min-h-[48px] py-3.5 px-5 rounded-full text-xs font-black uppercase tracking-widest text-white flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>LOG IN</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => openSheetInMode("signup")}
              className="w-full min-h-[48px] py-3.5 px-5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/25 text-white text-xs font-black uppercase tracking-widest transition flex items-center justify-center cursor-pointer"
            >
              CREATE ACCOUNT
            </button>
          </div>
        </div>
      </section>

      {/* Slide-up Auth Form Sheet */}
      <AnimatePresence>
        {isSheetOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => {
              if (!submitting) setIsSheetOpen(false);
            }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          >
            <motion.div
              initial={{ y: 48, opacity: 0.9 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 48, opacity: 0 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              onClick={(e) => e.stopPropagation()}
              style={{ maxHeight: sheetMaxHeight }}
              className="w-full max-w-md bg-white dark:bg-[#121216] text-[#171717] dark:text-white rounded-t-3xl sm:rounded-3xl border border-[#E5E5E5] dark:border-white/12 shadow-2xl overflow-y-auto pb-[env(safe-area-inset-bottom,0px)]"
            >
              {/* Drag Handle & Close Row */}
              <div className="sticky top-0 z-20 flex items-center justify-between px-5 pt-3 pb-2 bg-white/95 dark:bg-[#121216]/95 backdrop-blur-md border-b border-[#E5E5E5] dark:border-white/10">
                <div className="w-10" aria-hidden="true" />
                <div className="w-10 h-1.5 rounded-full bg-neutral-300 dark:bg-white/20" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => {
                    if (!submitting) setIsSheetOpen(false);
                  }}
                  aria-label="Close sign in sheet"
                  className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-[#F7F7F7] dark:bg-white/10 hover:bg-[#EFEFEF] dark:hover:bg-white/15 flex items-center justify-center text-[#171717] dark:text-white transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Card Container */}
              <div className="overflow-hidden">
                {/* Top Brand Banner (Intentional Dark Showcase Header) */}
                <div className="bg-gradient-to-b from-[#18181D] via-[#121216] to-[#121216] p-5 sm:p-6 text-white text-center relative overflow-hidden border-b border-neutral-800">
                  <div className="absolute -right-6 -bottom-6 opacity-10 pointer-events-none">
                    <Dumbbell className="w-36 h-36 text-[#D4AF37]" />
                  </div>
            
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#D4AF37]/10 border border-[#D4AF37]/30 text-[#D4AF37] text-xs font-mono font-bold tracking-wider uppercase mb-3">
              <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
              AlexFitnessHub
            </div>

            <h1 className="text-2xl sm:text-3xl font-black font-sans tracking-tight text-white uppercase">
              {isForgot 
                ? "Reset Password" 
                : isSignUp 
                ? "Create Account" 
                : "Sign In"}
            </h1>
            <p className="text-xs sm:text-sm text-neutral-300 mt-1 font-medium">
              {isForgot 
                ? "Enter your email to receive recovery instructions" 
                : isSignUp 
                ? "Join the elite training ecosystem today" 
                : "Welcome back! Enter your credentials to continue"}
            </p>

            {/* Toggle Tabs between Sign In and Create Account */}
            {!isForgot && (
              <div className="mt-6 grid grid-cols-2 p-1 bg-[#0B0B0F] rounded-xl border border-neutral-800">
                <button
                  type="button"
                  onClick={() => {
                    setIsSignUp(false);
                    setError("");
                    setErrorCode(null);
                    setMessage("");
                    setValidation({});
                  }}
                  className={`min-h-[40px] py-2 text-xs font-bold font-sans uppercase rounded-lg transition-all cursor-pointer ${
                    !isSignUp 
                      ? "bg-[#E53935] text-white shadow-md" 
                      : "text-neutral-300 hover:text-white"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsSignUp(true);
                    setError("");
                    setErrorCode(null);
                    setMessage("");
                    setValidation({});
                  }}
                  className={`min-h-[40px] py-2 text-xs font-bold font-sans uppercase rounded-lg transition-all cursor-pointer ${
                    isSignUp 
                      ? "bg-[#E53935] text-white shadow-md" 
                      : "text-neutral-300 hover:text-white"
                  }`}
                >
                  Create Account
                </button>
              </div>
            )}
          </div>

          {/* Form Content */}
          <div className="p-6 sm:p-8 space-y-6">
            
            {/* Notification Messages with Contextual Help */}
            <AnimatePresence>
              {error && (
                <motion.div 
                  initial={{ opacity: 0, y: -8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/50 border border-[#E53935]/40 dark:border-[#E53935]/50 text-xs text-red-700 dark:text-red-200 space-y-3 font-bold shadow-xs"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-[#E53935] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-extrabold text-[#C62828] dark:text-red-300 uppercase tracking-wide text-[11px]">Authentication Error</p>
                      <p className="leading-relaxed text-red-700 dark:text-red-200 font-semibold text-xs">{error}</p>
                    </div>
                  </div>

                  {/* Contextual Action: Email already exists -> Quick switch to Sign In */}
                  {(errorCode === "auth/email-already-in-use" || error.toLowerCase().includes("already in use") || error.toLowerCase().includes("already registered")) && (
                    <div className="pt-1 pl-6">
                      <button
                        type="button"
                        onClick={() => {
                          setIsSignUp(false);
                          setError("");
                          setErrorCode(null);
                          setValidation({});
                        }}
                        className="inline-flex items-center gap-1.5 px-3 min-h-[36px] py-1.5 rounded-lg bg-[#E53935] text-white text-[11px] font-bold uppercase tracking-wider hover:bg-[#D32F2F] transition shadow-xs cursor-pointer border-0"
                      >
                        <span>Sign In with this Email</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  {/* Contextual Action: Wrong Password / Credential -> Direct Forgot Password / Create Account CTA */}
                  {(errorCode === "auth/wrong-password" || errorCode === "auth/invalid-credential" || error.toLowerCase().includes("incorrect credentials") || error.toLowerCase().includes("incorrect password")) && !isSignUp && (
                    <div className="pt-1 pl-6 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsForgot(true);
                          setError("");
                          setErrorCode(null);
                          setValidation({});
                        }}
                        className="inline-flex items-center gap-1 px-3 min-h-[36px] py-1.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-neutral-200 hover:bg-[#F7F7F7] dark:hover:bg-neutral-800 text-[11px] font-bold uppercase tracking-wider transition cursor-pointer"
                      >
                        <KeyRound className="w-3 h-3 text-[#E53935]" />
                        <span>Forgot Password?</span>
                      </button>
                      
                      <button
                        type="button"
                        onClick={() => {
                          setIsSignUp(true);
                          setError("");
                          setErrorCode(null);
                          setValidation({});
                        }}
                        className="inline-flex items-center gap-1 px-3 min-h-[36px] py-1.5 rounded-lg bg-[#E53935] text-white text-[11px] font-bold uppercase tracking-wider hover:bg-[#D32F2F] transition cursor-pointer border-0"
                      >
                        <span>Create Account</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  {/* Contextual Action: User not found -> Direct Create Account CTA */}
                  {(errorCode === "auth/user-not-found" || error.toLowerCase().includes("no athlete account") || error.toLowerCase().includes("no account found")) && !isSignUp && (
                    <div className="pt-1 pl-6">
                      <button
                        type="button"
                        onClick={() => {
                          setIsSignUp(true);
                          setError("");
                          setErrorCode(null);
                          setValidation({});
                        }}
                        className="inline-flex items-center gap-1.5 px-3 min-h-[36px] py-1.5 rounded-lg bg-[#E53935] text-white text-[11px] font-bold uppercase tracking-wider hover:bg-[#D32F2F] transition shadow-xs cursor-pointer border-0"
                      >
                        <span>Create Account with {email || "this email"}</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </motion.div>
              )}

              {message && (
                <motion.div 
                  initial={{ opacity: 0, y: -8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-500/40 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2.5 font-semibold shadow-xs"
                >
                  <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold text-emerald-800 dark:text-emerald-300">Email Dispatched</p>
                    <p className="leading-relaxed text-emerald-700 dark:text-emerald-200">{message}</p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Social OAuth Providers */}
            {!isForgot && (
              <div className="space-y-3">
                {/* Google Button */}
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleOAuth("google")}
                  className="w-full min-h-[44px] flex items-center justify-center gap-3 py-3 px-4 rounded-xl border border-[#D4D4D4] dark:border-neutral-700 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#EAEAEA] dark:hover:bg-neutral-800 text-[#171717] dark:text-white font-sans font-bold text-xs uppercase tracking-wider transition-all duration-200 shadow-sm cursor-pointer disabled:opacity-60"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                  <span>Continue with Google</span>
                </button>

                {/* Apple Button */}
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleOAuth("apple")}
                  className="w-full min-h-[44px] flex items-center justify-center gap-3 py-3 px-4 rounded-xl border border-neutral-800 dark:border-neutral-700 bg-black hover:bg-[#18181D] text-white font-sans font-bold text-xs uppercase tracking-wider transition-all duration-200 shadow-sm cursor-pointer disabled:opacity-60"
                >
                  <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24">
                    <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.85c.65-.8 1.1-1.92.98-3.04-1 .04-2.16.67-2.84 1.47-.58.67-1.1 1.77-.96 2.87 1.11.08 2.19-.57 2.82-1.3" />
                  </svg>
                  <span>Continue with Apple</span>
                </button>

                <div className="relative flex py-2 items-center">
                  <div className="flex-grow border-t border-[#E5E5E5] dark:border-neutral-800"></div>
                  <span className="flex-shrink mx-3 text-[10px] font-mono uppercase tracking-widest text-[#737373] dark:text-neutral-500 font-bold">
                    OR USE EMAIL
                  </span>
                  <div className="flex-grow border-t border-[#E5E5E5] dark:border-neutral-800"></div>
                </div>
              </div>
            )}

            {/* Email Form */}
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              
              {/* Full Name (Sign Up only) */}
              {isSignUp && !isForgot && (
                <div>
                  <label htmlFor="auth-view-name" className="block text-[10px] font-mono font-black text-[#555555] dark:text-neutral-400 mb-1 uppercase">
                    ATHLETE FULL NAME <span className="text-[#E53935]">*</span>
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-[#737373] dark:text-neutral-500">
                      <User className="w-4 h-4" />
                    </span>
                    <input
                      id="auth-view-name"
                      type="text"
                      required
                      placeholder="e.g. Alex Mercer"
                      value={name}
                      onChange={(e) => handleNameChange(e.target.value)}
                      onBlur={() => {
                        setTouched(prev => ({ ...prev, name: true }));
                        setValidation(prev => ({ ...prev, name: validateName(name) }));
                      }}
                      className={`w-full min-h-[44px] pl-10 pr-10 py-2.5 text-sm rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border text-[#171717] dark:text-white placeholder:text-[#737373] dark:placeholder:text-neutral-500 focus:outline-none font-semibold transition ${
                        touched.name && !validation.name && name.trim().length >= 2
                          ? "border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                          : touched.name && validation.name
                          ? "border-[#E53935] focus:ring-2 focus:ring-[#E53935]/20"
                          : "border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:ring-2 focus:ring-[#E53935]/20"
                      }`}
                    />
                    <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                      {touched.name && !validation.name && name.trim().length >= 2 && (
                        <CheckCircle className="w-4 h-4 text-emerald-500" />
                      )}
                      {touched.name && validation.name && (
                        <AlertCircle className="w-4 h-4 text-[#E53935]" />
                      )}
                    </div>
                  </div>
                  {touched.name && validation.name && (
                    <p className="mt-1.5 text-xs text-red-600 dark:text-red-400 font-bold flex items-center gap-1.5 animate-fade-in">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#E53935]" />
                      <span>{validation.name}</span>
                    </p>
                  )}

                  {/* Required Username */}
                  <div className="mt-4">
                    <label htmlFor="auth-view-username" className="block text-[10px] font-mono font-black text-[#555555] dark:text-neutral-400 mb-1 uppercase">
                      ATHLETE USERNAME <span className="text-[#E53935]">*</span>
                    </label>
                    <div className="relative">
                      <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-[#E53935] font-mono font-black text-sm">
                        @
                      </span>
                      <input
                        id="auth-view-username"
                        type="text"
                        required
                        minLength={3}
                        maxLength={20}
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        placeholder="alex.athlete"
                        value={username}
                        onChange={(e) => handleUsernameChange(e.target.value)}
                        onBlur={() => {
                          setTouched(prev => ({ ...prev, username: true }));
                          setValidation(prev => ({ ...prev, username: validateUsername(username) }));
                        }}
                        className={`w-full min-h-[44px] pl-8 pr-10 py-2.5 text-sm rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border text-[#171717] dark:text-white placeholder:text-[#737373] dark:placeholder:text-neutral-500 focus:outline-none font-semibold transition ${
                          touched.username && !validation.username && username.trim().length >= 3
                            ? "border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                            : touched.username && validation.username
                            ? "border-[#E53935] focus:ring-2 focus:ring-[#E53935]/20"
                            : "border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:ring-2 focus:ring-[#E53935]/20"
                        }`}
                      />
                      <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                        {touched.username && !validation.username && username.trim().length >= 3 && (
                          <CheckCircle className="w-4 h-4 text-emerald-500" />
                        )}
                        {touched.username && validation.username && (
                          <AlertCircle className="w-4 h-4 text-[#E53935]" />
                        )}
                      </div>
                    </div>
                    {touched.username && validation.username ? (
                      <p className="mt-1.5 text-xs text-red-600 dark:text-red-400 font-bold flex items-center gap-1.5 animate-fade-in">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#E53935]" />
                        <span>{validation.username}</span>
                      </p>
                    ) : (
                      <p className="mt-1 text-[10px] text-[#666666] dark:text-neutral-400">
                        3–20 characters: letters, numbers, underscores (_), or dots (.)
                      </p>
                    )}
                  </div>

                  {/* Starting Fitness Level */}
                  <div className="mt-4">
                    <label htmlFor="auth-view-fitness-level" className="block text-[10px] font-mono font-black text-[#555555] dark:text-neutral-400 mb-1 uppercase">
                      STARTING FITNESS LEVEL <span className="text-[#E53935]">*</span>
                    </label>
                    <div className="relative">
                      <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-[#737373] dark:text-neutral-500">
                        <Dumbbell className="w-4 h-4" />
                      </span>
                      <select
                        id="auth-view-fitness-level"
                        value={fitnessExperienceLevel}
                        onChange={(e) => setFitnessExperienceLevel(e.target.value)}
                        className="w-full min-h-[44px] pl-10 pr-4 py-2.5 text-sm rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white font-semibold focus:outline-none focus:border-[#E53935] focus:ring-2 focus:ring-[#E53935]/20"
                      >
                        <option value="Beginner">Beginner (Starting Fresh / Tailored Routine)</option>
                        <option value="Intermediate">Intermediate (Consistent Experience)</option>
                        <option value="Advanced">Advanced (High Intensity & Strength)</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* Email Address */}
              <div>
                <label htmlFor="auth-view-email" className="block text-[10px] font-mono font-black text-[#555555] dark:text-neutral-400 mb-1 uppercase">
                  EMAIL ADDRESS <span className="text-[#E53935]">*</span>
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-[#737373] dark:text-neutral-500">
                    <Mail className="w-4 h-4" />
                  </span>
                  <input
                    id="auth-view-email"
                    type="email"
                    required
                    placeholder="athlete@domain.com"
                    value={email}
                    onChange={(e) => handleEmailChange(e.target.value)}
                    onBlur={() => {
                      setTouched(prev => ({ ...prev, email: true }));
                      setValidation(prev => ({ ...prev, email: validateEmail(email) }));
                    }}
                    className={`w-full min-h-[44px] pl-10 pr-10 py-2.5 text-sm rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border text-[#171717] dark:text-white placeholder:text-[#737373] dark:placeholder:text-neutral-500 focus:outline-none font-semibold transition ${
                      touched.email && !validation.email && email.trim()
                        ? "border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                        : (touched.email && validation.email) || (errorCode === "auth/invalid-email" || errorCode === "auth/user-not-found")
                        ? "border-[#E53935] focus:ring-2 focus:ring-[#E53935]/20"
                        : "border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:ring-2 focus:ring-[#E53935]/20"
                    }`}
                  />
                  <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                    {touched.email && !validation.email && email.trim() && (
                      <CheckCircle className="w-4 h-4 text-emerald-500" />
                    )}
                    {((touched.email && validation.email) || errorCode === "auth/invalid-email") && (
                      <AlertCircle className="w-4 h-4 text-[#E53935]" />
                    )}
                  </div>
                </div>
                {touched.email && validation.email && (
                  <p className="mt-1.5 text-xs text-red-600 dark:text-red-400 font-bold flex items-center gap-1.5 animate-fade-in">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#E53935]" />
                    <span>{validation.email}</span>
                  </p>
                )}
              </div>

              {/* Password */}
              {!isForgot && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="auth-view-password" className="block text-[10px] font-mono font-black text-[#555555] dark:text-neutral-400 uppercase">
                      PASSWORD <span className="text-[#E53935]">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setIsForgot(true);
                        setError("");
                        setErrorCode(null);
                        setMessage("");
                        setValidation({});
                      }}
                      className="text-[10px] text-[#E53935] hover:underline font-bold bg-transparent border-0 cursor-pointer py-1"
                    >
                      Forgot Password?
                    </button>
                  </div>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-[#737373] dark:text-neutral-500">
                      <Lock className="w-4 h-4" />
                    </span>
                    <input
                      id="auth-view-password"
                      type={showPassword ? "text" : "password"}
                      required
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => handlePasswordChange(e.target.value)}
                      onBlur={() => {
                        setTouched(prev => ({ ...prev, password: true }));
                        setValidation(prev => ({ ...prev, password: validatePassword(password) }));
                      }}
                      className={`w-full min-h-[44px] pl-10 pr-11 py-2.5 text-sm rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border text-[#171717] dark:text-white placeholder:text-[#737373] dark:placeholder:text-neutral-500 focus:outline-none font-semibold transition ${
                        touched.password && !validation.password && password.length >= 6
                          ? "border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                          : (touched.password && validation.password) || (errorCode === "auth/wrong-password" || errorCode === "auth/invalid-credential")
                          ? "border-[#E53935] focus:ring-2 focus:ring-[#E53935]/20"
                          : "border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:ring-2 focus:ring-[#E53935]/20"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 right-0 flex items-center pr-3 min-w-[40px] justify-center text-[#737373] dark:text-neutral-500 hover:text-[#171717] dark:hover:text-white cursor-pointer bg-transparent border-0"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {/* Inline Error Message for Password */}
                  {touched.password && validation.password && (
                    <p className="mt-1.5 text-xs text-red-600 dark:text-red-400 font-bold flex items-center gap-1.5 animate-fade-in">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#E53935]" />
                      <span>{validation.password}</span>
                    </p>
                  )}

                  {/* Live Password Requirement Checklist & Strength (On Sign Up) */}
                  {isSignUp && password.length > 0 && (
                    <div className="mt-3 p-3 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl space-y-2">
                      <div className="flex items-center justify-between text-[10px] font-mono font-bold text-[#333333] dark:text-neutral-300">
                        <span>PASSWORD STRENGTH</span>
                        <span className={strength.textColor}>{strength.label}</span>
                      </div>
                      
                      {/* Strength Progress Bar */}
                      <div className="w-full bg-neutral-200 dark:bg-neutral-800 h-1.5 rounded-full overflow-hidden">
                        <div 
                          className={`h-full transition-all duration-300 ${strength.color}`} 
                          style={{ width: `${strength.percent}%` }}
                        />
                      </div>

                      {/* Requirement Indicators */}
                      <div className="pt-1 grid grid-cols-1 gap-1 text-[11px]">
                        <div className={`flex items-center gap-1.5 ${passHasMinLength ? "text-emerald-700 dark:text-emerald-400 font-bold" : "text-[#555555] dark:text-neutral-400"}`}>
                          {passHasMinLength ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <X className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                          )}
                          <span>At least 6 characters (current: {password.length})</span>
                        </div>
                        <div className={`flex items-center gap-1.5 ${passHasLetter ? "text-emerald-700 dark:text-emerald-400 font-bold" : "text-[#555555] dark:text-neutral-400"}`}>
                          {passHasLetter ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <X className="w-3.5 h-3.5 text-[#737373] dark:text-neutral-500 shrink-0" />
                          )}
                          <span>Contains at least one letter</span>
                        </div>
                        <div className={`flex items-center gap-1.5 ${passHasNumberOrSpecial ? "text-emerald-700 dark:text-emerald-400 font-bold" : "text-[#555555] dark:text-neutral-400"}`}>
                          {passHasNumberOrSpecial ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <X className="w-3.5 h-3.5 text-[#737373] dark:text-neutral-500 shrink-0" />
                          )}
                          <span>Contains a number or special character (recommended)</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Sign In Minimum Length Helper */}
                  {!isSignUp && password.length > 0 && password.length < 6 && (
                    <p className="mt-1 text-[10px] text-amber-700 dark:text-amber-400 font-medium flex items-center gap-1">
                      <HelpCircle className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>Passwords are at least 6 characters long</span>
                    </p>
                  )}
                </div>
              )}

              {/* Remember Me Checkbox */}
              {!isForgot && (
                <div className="flex items-center justify-between pt-1">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 text-[#E53935] border-[#D4D4D4] dark:border-neutral-700 bg-[#F7F7F7] dark:bg-[#0B0B0F] rounded focus:ring-[#E53935] accent-[#E53935] cursor-pointer"
                    />
                    <span className="text-xs text-[#333333] dark:text-neutral-300 font-medium">Keep me signed in</span>
                  </label>
                  <span className="text-[10px] text-[#555555] dark:text-neutral-400 font-mono flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    Encrypted
                  </span>
                </div>
              )}

              {/* Submit Button */}
              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] mt-2 py-3.5 px-4 bg-[#E53935] hover:bg-[#D32F2F] text-white font-sans font-black text-xs uppercase tracking-widest rounded-xl transition duration-200 shadow-lg flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 border-0"
              >
                {submitting ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                    <span>VERIFYING CREDENTIALS...</span>
                  </span>
                ) : (
                  <>
                    <span>{isForgot ? "SEND RECOVERY LINK" : isSignUp ? "CREATE ATHLETE ACCOUNT" : "SIGN IN TO DASHBOARD"}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            {/* Bottom Navigation Links */}
            <div className="pt-4 border-t border-[#E5E5E5] dark:border-neutral-800 text-center text-xs text-[#555555] dark:text-neutral-400 font-medium space-y-2">
              {isForgot ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsForgot(false);
                    setError("");
                    setErrorCode(null);
                    setMessage("");
                    setValidation({});
                  }}
                  className="text-xs text-[#E53935] hover:underline font-bold bg-transparent border-0 cursor-pointer py-1"
                >
                  ← Back to Sign In
                </button>
              ) : (
                <p>
                  {isSignUp ? "Already have an athlete account?" : "New to AlexFitnessHub?"}{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setIsSignUp(!isSignUp);
                      setError("");
                      setErrorCode(null);
                      setMessage("");
                      setValidation({});
                    }}
                    className="font-bold text-[#E53935] hover:underline cursor-pointer bg-transparent border-0 ml-1"
                  >
                    {isSignUp ? "Sign In Instead" : "Create Account Now"}
                  </button>
                </p>
              )}

              <div>
                <button
                  type="button"
                  onClick={() => setView("home")}
                  className="text-[11px] text-[#737373] dark:text-neutral-500 hover:text-[#171717] dark:hover:text-white underline cursor-pointer bg-transparent border-0 py-1"
                >
                  Return to Home
                </button>
              </div>
            </div>

          </div>
        </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
