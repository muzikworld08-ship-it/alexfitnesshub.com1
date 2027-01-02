import React, { useState, useEffect, Suspense } from "react";
import { useApp } from "../context/AppContext";
import { ArrowRight, ShoppingBag, FileText, Download, LogIn } from "lucide-react";
import Logo from "./Logo";
import SocialFeedView from "./social/SocialFeedView";
import { usePWAInstall } from "../hooks/usePWAInstall";
import { isCapacitorNative } from "../platform/apiClient";

const LoginVideoBackground = React.lazy(() => import("./auth/LoginVideoBackground"));
const AuthSlideUpSheet = React.lazy(() => import("./auth/AuthSlideUpSheet"));

interface HomeViewProps {
  setView: (view: string) => void;
  onOpenAuth: () => void;
}

function HomeView({ setView }: HomeViewProps) {
  const { user } = useApp();
  const { isInstalled } = usePWAInstall();
  const hideInstallBtn = isCapacitorNative();

  const [isAuthSheetOpen, setIsAuthSheetOpen] = useState(false);
  const [authSheetMode] = useState<"signin">("signin");

  useEffect(() => {
    if (user) {
      setIsAuthSheetOpen(false);
      return;
    }
    const handleOpenAuthSheet = (e: Event) => {
      const detail = (e as CustomEvent<{ mode?: "signin" | "signup" }>).detail;
      if (detail?.mode === "signup") {
        setView("start");
        return;
      }
      setIsAuthSheetOpen(true);
    };
    window.addEventListener("afh:open-get-started-auth", handleOpenAuthSheet);
    return () => {
      window.removeEventListener("afh:open-get-started-auth", handleOpenAuthSheet);
    };
  }, [user, setView]);

  if (user) {
    return <SocialFeedView setView={setView} />;
  }

  // GET STARTED SCREEN (Logged-Out Visitors Only — 100dvh zero-scroll, looping video + embedded auth sheet)
  return (
    <div
      id="home-view-root"
      className="relative h-[100dvh] w-full overflow-hidden overscroll-none bg-[#050505] text-white flex flex-col justify-between select-none font-sans"
    >
      <Suspense fallback={<div className="absolute inset-0 bg-[#050505]" aria-hidden="true" />}>
        <LoginVideoBackground />
      </Suspense>

      {/* Dark overlay for strong legibility over looping video */}
      <div className="absolute inset-0 z-[1] bg-gradient-to-b from-black/55 via-black/35 to-black/85 pointer-events-none" aria-hidden="true" />

      {/* Top: Brand Logo + Crimson Install Button */}
      <header
        className="relative z-10 w-full px-3.5 sm:px-4 flex items-center justify-between gap-2 shrink-0"
        style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 0.85rem)" }}
      >
        <Logo variant="gold" size="sm" showText={true} showSubtext={false} />
        {!hideInstallBtn && (
          <button
            id="home-install-app-btn"
            type="button"
            onClick={() => {
              window.dispatchEvent(
                new CustomEvent("afh:open-install-sheet", {
                  detail: { showSheetFirst: true, forceShow: true },
                })
              );
            }}
            aria-label={isInstalled ? "App installed" : "Install app"}
            title={isInstalled ? "App installed" : "Install app"}
            className="min-h-[38px] px-3 sm:px-3.5 rounded-full bg-[#E53935] hover:bg-[#c62828] border border-white/25 text-white text-[11px] sm:text-xs font-black uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap shadow-[0_6px_18px_rgba(229,57,53,0.45)] transition active:scale-95 cursor-pointer shrink-0"
          >
            <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>{isInstalled ? "Installed" : "Install"}</span>
          </button>
        )}
      </header>

      {/* Center: Headline + GET STARTED Crimson CTA */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center px-5 max-w-md mx-auto w-full text-center gap-3">
        <div className="space-y-2">
          <h1
            className="font-heading font-extrabold text-[clamp(2rem,8vw,3rem)] leading-[1.02] tracking-[-0.025em] uppercase text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.88)]"
          >
            ALEX<span className="text-[#E53935]">FITNESS</span>HUB
          </h1>
          <p
            className="font-sans text-[clamp(0.95rem,3.6vw,1.2rem)] font-bold uppercase tracking-[0.12em] text-white/95 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]"
          >
            Built for consistency
          </p>
          <p
            className="font-sans text-xs sm:text-sm font-semibold uppercase tracking-[0.22em] text-[#F4D06F] drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]"
          >
            Train smart
          </p>
        </div>

        <button
          id="get-started-cta-btn"
          type="button"
          onClick={() => setView("start")}
          className="w-full max-w-[320px] min-h-[52px] py-3 px-6 rounded-full afh-btn-red-glow flex items-center justify-center gap-3 text-base sm:text-lg font-black italic uppercase tracking-wider text-white cursor-pointer active:scale-[0.98] transition-transform"
        >
          <span>GET STARTED</span>
          <span className="w-7 h-7 rounded-full bg-white text-[#E53935] flex items-center justify-center shadow-sm">
            <ArrowRight className="w-4 h-4 stroke-[3]" />
          </span>
        </button>
      </div>

      {/* Bottom: 3 Large Icon Tiles — Store, PDF Journal, Sign In (>=14px labels) */}
      <div
        className="relative z-10 w-full max-w-md mx-auto px-4 shrink-0"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1.15rem)" }}
      >
        <div className="grid grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => setView("store")}
            title="ALEXFITNESSHUB Store"
            aria-label="ALEXFITNESSHUB Store"
            className="min-h-[96px] p-3 rounded-2xl bg-[#0D0D12]/85 hover:bg-[#15151D] border border-[var(--border)] dark:border-white/15 hover:border-[#E53935]/70 backdrop-blur-md flex flex-col items-center justify-center gap-2 text-center cursor-pointer active:scale-[0.97] transition"
          >
            <span className="w-11 h-11 rounded-xl bg-[#E53935]/15 border border-[#E53935]/40 text-[#E53935] flex items-center justify-center">
              <ShoppingBag className="w-5 h-5" />
            </span>
            <span className="text-[14px] font-bold text-white leading-tight whitespace-nowrap">
              Store
            </span>
          </button>

          <button
            type="button"
            onClick={() => setView("printable-pdfs")}
            title="ALEXFITNESSHUB Printable PDF Journal"
            aria-label="ALEXFITNESSHUB Printable PDF Journal"
            className="min-h-[96px] p-3 rounded-2xl bg-[#0D0D12]/85 hover:bg-[#15151D] border border-[var(--border)] dark:border-white/15 hover:border-[#D4AF37]/70 backdrop-blur-md flex flex-col items-center justify-center gap-2 text-center cursor-pointer active:scale-[0.97] transition"
          >
            <span className="w-11 h-11 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#F4D06F] flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </span>
            <span className="text-[14px] font-bold text-white leading-tight whitespace-nowrap">
              PDF Journal
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsAuthSheetOpen(true);
            }}
            className="min-h-[96px] p-3 rounded-2xl bg-[#0D0D12]/85 hover:bg-[#15151D] border border-[var(--border)] dark:border-white/15 hover:border-[#E53935]/70 backdrop-blur-md flex flex-col items-center justify-center gap-2 text-center cursor-pointer active:scale-[0.97] transition"
          >
            <span className="w-11 h-11 rounded-xl bg-white/10 border border-[var(--border)] dark:border-white/20 text-white flex items-center justify-center">
              <LogIn className="w-5 h-5" />
            </span>
            <span className="text-[14px] font-bold text-white leading-tight whitespace-nowrap">
              Sign In
            </span>
          </button>
        </div>


      </div>

      {/* Embedded Auth Bottom Sheet (LOG IN / CREATE ACCOUNT with looping video behind) */}
      {isAuthSheetOpen && (
        <Suspense fallback={null}>
          <AuthSlideUpSheet
            isOpen={isAuthSheetOpen}
            onClose={() => setIsAuthSheetOpen(false)}
            initialMode={authSheetMode}
          />
        </Suspense>
      )}
    </div>
  );
}

export default React.memo(HomeView);
