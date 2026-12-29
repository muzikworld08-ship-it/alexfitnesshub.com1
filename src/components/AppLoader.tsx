import React, { useEffect, useRef, useState } from "react";

export interface AppLoaderProps {
  visible: boolean;
  message?: string;
  minDisplayMs?: number;
  fadeOutMs?: number;
  onAfterFadeOut?: () => void;
}

/**
 * Premium ALEXFITNESSHUB Startup Loader:
 * - Pure black background (#000000).
 * - Red light aura appearance, AF monogram assembly (bold red A, white F).
 * - Glowing red circular ring forming around the logo with a brief pulse, settling into clean AF mark.
 * - Shown only once during initial app launch.
 */
export const AppLoader: React.FC<AppLoaderProps> = ({
  visible,
  message = "Initializing AlexFitnessHub",
  minDisplayMs = 1200,
  fadeOutMs = 300,
  onAfterFadeOut,
}) => {
  const [shouldRender, setShouldRender] = useState(() => {
    if (typeof window === "undefined") return visible;
    const played = sessionStorage.getItem("afh_initial_launch_played");
    if (played === "true") {
      return false; // Show only once per initial app launch
    }
    return visible;
  });
  const [isFadingOut, setIsFadingOut] = useState(false);
  const shownAtRef = useRef<number>(Date.now());
  const onAfterFadeOutRef = useRef(onAfterFadeOut);
  onAfterFadeOutRef.current = onAfterFadeOut;

  useEffect(() => {
    if (!shouldRender) {
      onAfterFadeOutRef.current?.();
      return;
    }
    try {
      sessionStorage.setItem("afh_initial_launch_played", "true");
    } catch {}
  }, [shouldRender]);

  useEffect(() => {
    let minHoldTimer: number | undefined;
    let unmountTimer: number | undefined;

    if (visible && shouldRender) {
      shownAtRef.current = Date.now();
      setIsFadingOut(false);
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
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-[#000000] text-white select-none transition-opacity ease-out ${
        isFadingOut ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
      style={{
        transitionDuration: `${fadeOutMs}ms`,
        paddingTop: "env(safe-area-inset-top, 0px)",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
    >
      <span className="sr-only">Loading AlexFitnessHub...</span>

      {/* Red Light Aura & Assembling Ring Animation */}
      <div className="relative flex items-center justify-center w-[130px] h-[130px] mb-6">
        {/* Pulsing Red Light Aura */}
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-[radial-gradient(circle,rgba(225,6,0,0.45)_0%,rgba(225,6,0,0.1)_55%,transparent_75%)] animate-pulse pointer-events-none"
          style={{ animationDuration: "1.6s" }}
        />

        {/* Glowing Red Circular Ring */}
        <svg
          viewBox="0 0 120 120"
          className="absolute inset-0 w-full h-full pointer-events-none animate-spin"
          style={{ animationDuration: "2.2s" }}
          aria-hidden="true"
        >
          <circle
            cx="60"
            cy="60"
            r="54"
            fill="none"
            stroke="rgba(225, 6, 0, 0.25)"
            strokeWidth="3.5"
          />
          <circle
            cx="60"
            cy="60"
            r="54"
            fill="none"
            stroke="#E10600"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray="95 245"
          />
        </svg>

        {/* Center AF Monogram (Bold Red A, White F) */}
        <div className="relative z-10 w-[74px] h-[74px] rounded-2xl bg-[#080808] border border-[#E10600]/60 shadow-[0_0_32px_rgba(225,6,0,0.4)] flex items-center justify-center animate-bounce" style={{ animationDuration: "2s" }}>
          <svg viewBox="0 0 64 64" className="w-12 h-12" role="img" aria-label="AF">
            {/* Bold Red A */}
            <path
              d="M9 48L21.5 16H29.5L42 48H35L32.2 40.5H18.8L16 48H9ZM20.8 35H30.2L25.5 22.8L20.8 35Z"
              fill="#E10600"
            />
            {/* White F */}
            <path
              d="M39 16H56V22H45.5V29.5H54V35.5H45.5V48H39V16Z"
              fill="#FFFFFF"
            />
          </svg>
        </div>
      </div>

      {/* Wordmark */}
      <div className="relative mt-2 overflow-hidden px-4 py-1 rounded-lg text-center">
        <div className="text-lg sm:text-xl font-extrabold uppercase tracking-[0.12em] text-white flex items-center justify-center">
          <span>ALEX</span>
          <span className="text-[#E10600] ml-1.5">FITNESSHUB</span>
        </div>
      </div>

      {message && (
        <p className="mt-2 text-[11px] font-mono font-semibold uppercase tracking-[0.16em] text-[#8E8E93]">
          {message}
        </p>
      )}
    </div>
  );
};

export default AppLoader;
