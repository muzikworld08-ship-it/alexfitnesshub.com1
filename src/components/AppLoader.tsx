import React, { useEffect, useRef, useState } from "react";
import { OFFICIAL_LOGO_URL } from "../constants/branding";

export interface AppLoaderProps {
  visible: boolean;
  message?: string;
  minDisplayMs?: number;
  fadeOutMs?: number;
  onAfterFadeOut?: () => void;
}

/**
 * Reusable full-screen ALEXFITNESSHUB AppLoader.
 * - Full-screen #0A0A0A obsidian backdrop with centered official logo (max-w-[120px]).
 * - 2.4s pure CSS GPU-compositor animation loop (clockwise crimson ring draw + comet edge,
 *   0.92 -> 1 logo pulse, 1s soft red glow pulse, and wordmark light sweep).
 * - Enforces >=800ms minimum visible hold and smooth 300ms opacity fade-out.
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
  const [imgError, setImgError] = useState(false);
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
      className={`fixed inset-0 z-[200] flex flex-col items-center justify-center bg-[#0A0A0A] text-white select-none transition-opacity ease-out ${
        isFadingOut ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
      style={{
        transitionDuration: `${fadeOutMs}ms`,
        paddingTop: "env(safe-area-inset-top, 0px)",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
    >
      <span className="sr-only">Loading AlexFitnessHub...</span>

      {/* Centered Emblem + Animated Red Orbit Ring */}
      <div className="relative flex items-center justify-center w-[164px] h-[164px]">
        {/* Soft 1s ambient crimson glow pulse behind logo */}
        <div
          aria-hidden="true"
          className="afh-loader-glow-pulse absolute inset-4 rounded-full bg-[radial-gradient(circle,rgba(225,6,0,0.42)_0%,rgba(225,6,0,0.08)_55%,transparent_75%)] pointer-events-none"
        />

        {/* Rotating SVG progress ring with brighter crimson comet leading edge */}
        <svg
          viewBox="0 0 160 160"
          className="afh-loader-ring-spin absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="afhRingComet" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#E10600" stopOpacity="0.18" />
              <stop offset="65%" stopColor="#E10600" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#FF4B3E" stopOpacity="1" />
            </linearGradient>
          </defs>
          <circle
            cx="80"
            cy="80"
            r="72"
            fill="none"
            stroke="rgba(225, 6, 0, 0.16)"
            strokeWidth="3"
          />
          <circle
            cx="80"
            cy="80"
            r="72"
            fill="none"
            stroke="url(#afhRingComet)"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray="360"
            strokeDashoffset="140"
            className="afh-loader-ring-stroke"
          />
        </svg>

        {/* Official ALEXFITNESSHUB Logo (max-width 120px, aspect preserved, subtle 0.92 -> 1 bounce) */}
        <div className="afh-loader-logo-bounce relative z-10 w-[120px] max-w-[120px] h-[120px] rounded-full bg-[#0A0A0A] border border-[#303030]/80 flex items-center justify-center p-1.5 overflow-hidden shadow-[0_0_32px_rgba(225,6,0,0.28)]">
          {imgError ? (
            <svg viewBox="0 0 64 64" className="w-20 h-20 rounded-full" aria-label="ALEXFITNESSHUB">
              <rect width="64" height="64" rx="32" fill="#0A0A0A" />
              <path d="M14 48L26 16H33L45 48H38.5L35.8 40.5H23.2L20.5 48H14ZM25.2 35H33.8L29.5 22.8L25.2 35Z" fill="#FFFFFF" />
              <path d="M40 16H51V21.5H45.5V29.5H50.5V35H45.5V48H40V16Z" fill="#E10600" />
            </svg>
          ) : (
            <img
              src={OFFICIAL_LOGO_URL}
              alt="ALEXFITNESSHUB"
              loading="eager"
              decoding="async"
              onError={() => setImgError(true)}
              className="w-full h-full max-w-[120px] object-contain block rounded-full"
            />
          )}
        </div>
      </div>

      {/* Wordmark with Left-to-Right Light Sweep */}
      <div className="relative mt-5 overflow-hidden px-4 py-1 rounded-lg">
        <div className="text-lg sm:text-xl font-black uppercase tracking-[0.14em] text-white flex items-center justify-center">
          <span>ALEX</span>
          <span className="text-[#E10600]">FITNESSHUB</span>
        </div>
        <div
          aria-hidden="true"
          className="afh-loader-wordmark-sweep absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/30 to-transparent skew-x-[-20deg] pointer-events-none"
        />
      </div>

      {message && (
        <p className="mt-2 text-xs font-mono font-bold uppercase tracking-[0.16em] text-[#BDBDBD]">
          {message}
        </p>
      )}
    </div>
  );
};

export default AppLoader;
