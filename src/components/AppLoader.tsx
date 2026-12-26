import React, { useEffect, useRef, useState } from "react";

export interface AppLoaderProps {
  visible: boolean;
  message?: string;
  minDisplayMs?: number;
  fadeOutMs?: number;
  onAfterFadeOut?: () => void;
}

/**
 * Reusable quick full-screen ALEXFITNESSHUB AppLoader.
 * - Renders an instant inline AF monogram SVG (zero network fetch or missing-image delay).
 * - Fast 0.85s GPU-compositor orbit animation, brief minimum hold (120ms), quick 180ms fade-out.
 * - Locks body scroll while active and respects prefers-reduced-motion.
 */
export const AppLoader: React.FC<AppLoaderProps> = ({
  visible,
  message = "Ready",
  minDisplayMs = 120,
  fadeOutMs = 180,
  onAfterFadeOut,
}) => {
  const [shouldRender, setShouldRender] = useState(visible);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const shownAtRef = useRef<number>(visible ? Date.now() : 0);
  const onAfterFadeOutRef = useRef(onAfterFadeOut);
  onAfterFadeOutRef.current = onAfterFadeOut;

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
          onAfterFadeOutRef.current?.();
        }, fadeOutMs);
      }, remainingHold);
    }

    return () => {
      if (minHoldTimer !== undefined) window.clearTimeout(minHoldTimer);
      if (unmountTimer !== undefined) window.clearTimeout(unmountTimer);
    };
  }, [visible, shouldRender, minDisplayMs, fadeOutMs]);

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
      className={`fixed inset-0 z-[200] flex flex-col items-center justify-center bg-[#050505] bg-[radial-gradient(circle_at_center,rgba(229,57,53,0.18)_0%,#050505_58%)] text-white select-none transition-opacity ease-out ${
        isFadingOut ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
      style={{
        transitionDuration: `${fadeOutMs}ms`,
        paddingTop: "env(safe-area-inset-top, 0px)",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
    >
      <span className="sr-only">Loading AlexFitnessHub...</span>

      {/* Centered AF Monogram + Fast Crimson Orbit Ring */}
      <div className="relative flex items-center justify-center w-[108px] h-[108px]">
        <div
          aria-hidden="true"
          className="afh-loader-glow-pulse absolute inset-2 rounded-full bg-[radial-gradient(circle,rgba(229,57,53,0.40)_0%,rgba(229,57,53,0.08)_55%,transparent_75%)] pointer-events-none"
        />

        <svg
          viewBox="0 0 120 120"
          className="afh-loader-ring-spin absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="afhRingComet" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#E53935" stopOpacity="0.18" />
              <stop offset="65%" stopColor="#E53935" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#FF5247" stopOpacity="1" />
            </linearGradient>
          </defs>
          <circle
            cx="60"
            cy="60"
            r="54"
            fill="none"
            stroke="rgba(229, 57, 53, 0.2)"
            strokeWidth="3.5"
          />
          <circle
            cx="60"
            cy="60"
            r="54"
            fill="none"
            stroke="url(#afhRingComet)"
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray="105 245"
          />
        </svg>

        <div className="afh-loader-logo-bounce relative z-10 w-[68px] h-[68px] rounded-2xl bg-[#0A0A0A] border border-[#D4AF37]/55 shadow-[0_0_24px_rgba(229,57,53,0.22)] flex items-center justify-center">
          <svg viewBox="0 0 64 64" className="w-12 h-12" role="img" aria-label="AF">
            <path
              d="M9 48L21.5 16H29.5L42 48H35L32.2 40.5H18.8L16 48H9ZM20.8 35H30.2L25.5 22.8L20.8 35Z"
              fill="#D4AF37"
            />
            <path
              d="M39 16H56V22H45.5V29.5H54V35.5H45.5V48H39V16Z"
              fill="#E53935"
            />
          </svg>
        </div>
      </div>

      {/* Compact Wordmark */}
      <div className="relative mt-4 overflow-hidden px-3 py-0.5 rounded-lg">
        <div className="text-base sm:text-lg font-black uppercase tracking-[0.12em] text-white flex items-center justify-center">
          <span>ALEX</span>
          <span className="text-[#E53935]">FITNESSHUB</span>
        </div>
        <div
          aria-hidden="true"
          className="afh-loader-wordmark-sweep absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/30 to-transparent skew-x-[-20deg] pointer-events-none"
        />
      </div>

      {message && (
        <p className="mt-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-[#A3A3A3]">
          {message}
        </p>
      )}
    </div>
  );
};

export default AppLoader;
