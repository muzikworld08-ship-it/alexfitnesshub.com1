import React, { useEffect, useRef, useState } from "react";
import { useDataSaver } from "../../utils/dataSaver";

const VIDEO_SRC = "/assets/media/login-bg-v2.mp4";
const POSTER_SRC = "/videos/login-bg-poster.jpg";

export default function LoginVideoBackground() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const { isDataSaver } = useDataSaver();

  const [usePosterFallback, setUsePosterFallback] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    const prefersReducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    return prefersReducedMotion || isDataSaver;
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const motionQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;

    const evaluatePreferences = () => {
      setUsePosterFallback(Boolean(motionQuery?.matches || isDataSaver));
    };

    evaluatePreferences();
    motionQuery?.addEventListener?.("change", evaluatePreferences);
    return () => {
      motionQuery?.removeEventListener?.("change", evaluatePreferences);
    };
  }, [isDataSaver]);

  useEffect(() => {
    if (usePosterFallback) return;
    const vid = videoRef.current;
    if (!vid) return;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        vid.pause();
      } else {
        vid.muted = true;
        vid.play().catch(() => setUsePosterFallback(true));
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      vid.pause();
    };
  }, [usePosterFallback]);

  return (
    <div
      className="fixed inset-0 z-0 overflow-hidden bg-[var(--background)] dark:bg-[#050505] pointer-events-none select-none"
      aria-hidden="true"
    >
      <img
        src={POSTER_SRC}
        alt=""
        className="absolute inset-0 w-full h-full object-cover"
        style={{ objectPosition: "center 25%" }}
        aria-hidden="true"
      />

      {!usePosterFallback && (
        <video
          ref={videoRef}
          src={VIDEO_SRC}
          poster={POSTER_SRC}
          muted
          loop
          playsInline
          autoPlay
          preload="metadata"
          aria-hidden="true"
          tabIndex={-1}
          disablePictureInPicture
          onError={() => setUsePosterFallback(true)}
          className="absolute inset-0 w-full h-full object-cover"
          style={{ objectPosition: "center 25%" }}
        />
      )}

      <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/35 to-black/90" />
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 75% 45% at 50% 95%, rgba(229,57,53,0.18) 0%, rgba(229,57,53,0) 72%)",
        }}
      />
    </div>
  );
}
