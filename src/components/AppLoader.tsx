import React, { useEffect, useRef, useState } from "react";
import Logo from "./Logo";

export interface AppLoaderProps {
  visible: boolean;
  message?: string;
  minDisplayMs?: number;
  fadeOutMs?: number;
  onAfterFadeOut?: () => void;
}

/**
 * Reusable full-screen ALEXFITNESSHUB AppLoader.
 * - Full-screen #050505 near-black backdrop with subtle crimson radial glow and centered 72px gold Logo emblem.
 * - 2.4s pure CSS GPU-compositor animation loop, >=800ms minimum hold, smooth 300ms opacity fade-out.
 * - Locks body scroll while active and respects prefers-reduced-motion.
 */
export const AppLoader: React.FC<AppLoaderProps> = ({
  visible,
  message = "Preparing your workout workspace...",
  minDisplayMs = 800,
  fadeOutMs = 300,
  onAfterFadeOut,
}) => {
  const [shouldRender, setShouldRender] = useState(visible);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const shownAtRef = useRef<number>(visible ? Date.now() : 0);

  useEffect(() => {
    let minHoldTimer: number | undefined;
    let unmountTimer: number | undefined;

    if (visible) {
      shownAtRef.current = Date.now();
      setIsFadingOut(false);
      setShouldRender(true);
    } else if (shouldRender) {
      const elapsed = Date.now() - shownAtRef.current;
      const remainingHold = Math.max(0, minDisplayMs - elapsed);

      minHoldTimer = window.setTimeout(() => {
        setIsFadingOut(true);
        unmountTimer = window.setTimeout(() => {
          setShouldRender(false);
          setIsFadingOut(false);
          onAfterFadeOut?.();
        }, fadeOutMs);
      }, remainingHold);
    }

    return () => {
      if (minHoldTimer !== undefined) window.clearTimeout(minHoldTimer);
      if (unmountTimer !== undefined) window.clearTimeout(unmountTimer);
    };
  }, [visible, shouldRender, minDisplayMs, fadeOutMs, onAfterFadeOut]);

  useEffect(() => {
    if (!shouldRender || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [shouldRender]);

  if (!shouldRender) {
    return null;
  }

  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label="Loading AlexFitnessHub"
      data-testid="afh-app-loader"
      className={`fixed inset-0 z-[200] flex flex-col items-center justify-center bg-[#050505] bg-[radial-gradient(circle_at_center,rgba(229,57,53,0.16)_0%,#050505_60%)] text-white select-none transition-opacity ease-out ${
        isFadingOut ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
      style={{
        transitionDuration: `${fadeOutMs}ms`,
        paddingTop: "env(safe-area-inset-top, 0px)",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
    >
      <span className="sr-only">Loading AlexFitnessHub...</span>

      {/* Centered 72px Gold Emblem + Animated Red Orbit Ring */}
      <div className="relative flex items-center justify-center w-[132px] h-[132px]">
        <div
          aria-hidden="true"
          className="afh-loader-glow-pulse absolute inset-3 rounded-full bg-[radial-gradient(circle,rgba(229,57,53,0.42)_0%,rgba(229,57,53,0.08)_55%,transparent_75%)] pointer-events-none"
        />

        <svg
          viewBox="0 0 140 140"
          className="afh-loader-ring-spin absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="afhRingComet" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#E53935" stopOpacity="0.18" />
              <stop offset="65%" stopColor="#E53935" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#FF5247" stopOpacity="1" />
            </linearGradient>
          </defs>
          <circle
            cx="70"
            cy="70"
            r="62"
            fill="none"
            stroke="rgba(229, 57, 53, 0.16)"
            strokeWidth="3"
          />
          <circle
            cx="70"
            cy="70"
            r="62"
            fill="none"
            stroke="url(#afhRingComet)"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray="310"
            strokeDashoffset="120"
            className="afh-loader-ring-stroke"
          />
        </svg>

        <div className="afh-loader-logo-bounce relative z-10 flex items-center justify-center">
          <Logo variant="gold" size="lg" showFullEmblemOnly showText={false} />
        </div>
      </div>

      {/* Wordmark with Left-to-Right Light Sweep */}
      <div className="relative mt-5 overflow-hidden px-4 py-1 rounded-lg">
        <div className="text-lg sm:text-xl font-black uppercase tracking-[0.14em] text-white flex items-center justify-center">
          <span>ALEX</span>
          <span className="text-[#E53935]">FITNESSHUB</span>
        </div>
        <div
          aria-hidden="true"
          className="afh-loader-wordmark-sweep absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/30 to-transparent skew-x-[-20deg] pointer-events-none"
        />
      </div>

      {message && (
        <p className="mt-2 text-xs font-mono font-bold uppercase tracking-[0.16em] text-[#A3A3A3]">
          {message}
        </p>
      )}
    </div>
  );
};

export default AppLoader;
