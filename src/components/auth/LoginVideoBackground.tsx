import React, { useEffect, useRef, useState } from "react";

const VIDEO_SRC = "/assets/aistudio/Fitness_promotional_video_creation_cbaf68d6_3ba9cc27.mp4";
const POSTER_SRC = "/videos/login-bg-poster.jpg";
const CROSSFADE_WINDOW_SEC = 0.4;

export default function LoginVideoBackground() {
  const videoARef = useRef<HTMLVideoElement | null>(null);
  const videoBRef = useRef<HTMLVideoElement | null>(null);
  const activeIdxRef = useRef<0 | 1>(0);
  const isCrossfadingRef = useRef<boolean>(false);
  const rafIdRef = useRef<number | null>(null);

  const [opacityA, setOpacityA] = useState(1);
  const [opacityB, setOpacityB] = useState(0);
  const [usePosterFallback, setUsePosterFallback] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    const prefersReducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const navConn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
    const saveData = Boolean(navConn?.saveData);
    return prefersReducedMotion || saveData;
  });

  useEffect(() => {
    if (typeof window === "undefined") return;

    const motionQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;

    const evaluatePreferences = () => {
      const navConn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
      if (motionQuery?.matches || Boolean(navConn?.saveData)) {
        setUsePosterFallback(true);
      }
    };

    evaluatePreferences();
    if (motionQuery) {
      if (typeof motionQuery.addEventListener === "function") {
        motionQuery.addEventListener("change", evaluatePreferences);
      } else if (typeof motionQuery.addListener === "function") {
        motionQuery.addListener(evaluatePreferences);
      }
    }

    return () => {
      if (motionQuery) {
        if (typeof motionQuery.removeEventListener === "function") {
          motionQuery.removeEventListener("change", evaluatePreferences);
        } else if (typeof motionQuery.removeListener === "function") {
          motionQuery.removeListener(evaluatePreferences);
        }
      }
    };
  }, []);

  useEffect(() => {
    if (usePosterFallback) return;

    const vA = videoARef.current;
    const vB = videoBRef.current;
    if (!vA || !vB) return;

    let cancelled = false;
    activeIdxRef.current = 0;
    isCrossfadingRef.current = false;

    const setOpacityForIdx = (idx: 0 | 1, val: number) => {
      if (idx === 0) setOpacityA(val);
      else setOpacityB(val);
    };

    const startPlayback = async () => {
      try {
        vA.muted = true;
        vB.muted = true;
        vA.currentTime = 0;
        vB.pause();
        vB.currentTime = 0;
        setOpacityA(1);
        setOpacityB(0);
        await vA.play();
      } catch {
        if (!cancelled) {
          setUsePosterFallback(true);
        }
      }
    };

    startPlayback();

    const tick = () => {
      if (cancelled) return;
      const activeIdx = activeIdxRef.current;
      const standbyIdx: 0 | 1 = activeIdx === 0 ? 1 : 0;
      const active = activeIdx === 0 ? vA : vB;
      const standby = standbyIdx === 0 ? vA : vB;

      const dur = active.duration;
      if (Number.isFinite(dur) && dur > CROSSFADE_WINDOW_SEC * 1.5 && !active.paused) {
        const remaining = dur - active.currentTime;

        if (remaining <= CROSSFADE_WINDOW_SEC && !isCrossfadingRef.current) {
          isCrossfadingRef.current = true;
          standby.muted = true;
          standby.currentTime = 0;
          standby.play().catch(() => {
            if (!cancelled) setUsePosterFallback(true);
          });
        }

        if (isCrossfadingRef.current) {
          const progress = Math.min(
            1,
            Math.max(0, (CROSSFADE_WINDOW_SEC - Math.max(0, remaining)) / CROSSFADE_WINDOW_SEC)
          );
          setOpacityForIdx(activeIdx, 1 - progress);
          setOpacityForIdx(standbyIdx, progress);

          if (remaining <= 0.04 || active.ended || progress >= 0.99) {
            setOpacityForIdx(activeIdx, 0);
            setOpacityForIdx(standbyIdx, 1);
            active.pause();
            active.currentTime = 0;
            activeIdxRef.current = standbyIdx;
            isCrossfadingRef.current = false;
          }
        }
      }

      rafIdRef.current = window.requestAnimationFrame(tick);
    };

    rafIdRef.current = window.requestAnimationFrame(tick);

    const handleVisibilityChange = () => {
      if (cancelled) return;
      const active = activeIdxRef.current === 0 ? vA : vB;
      const standby = activeIdxRef.current === 0 ? vB : vA;
      if (document.hidden) {
        active.pause();
        standby.pause();
      } else {
        active.muted = true;
        active.play().catch(() => {
          if (!cancelled) setUsePosterFallback(true);
        });
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      vA.pause();
      vB.pause();
    };
  }, [usePosterFallback]);

  const handleVideoError = () => {
    setUsePosterFallback(true);
  };

  return (
    <div
      className="fixed inset-0 z-0 overflow-hidden bg-[var(--background)] dark:bg-[#050505] pointer-events-none select-none"
      aria-hidden="true"
    >
      {/* Always-present poster underlayer for zero blank frames */}
      <img
        src={POSTER_SRC}
        alt=""
        className="absolute inset-0 w-full h-full object-cover"
        style={{ objectPosition: "center 25%" }}
        aria-hidden="true"
      />

      {!usePosterFallback && (
        <>
          <video
            ref={videoARef}
            src={VIDEO_SRC}
            poster={POSTER_SRC}
            muted
            playsInline
            autoPlay
            preload="auto"
            aria-hidden="true"
            tabIndex={-1}
            disablePictureInPicture
            onError={handleVideoError}
            className="absolute inset-0 w-full h-full object-cover"
            style={{
              objectPosition: "center 25%",
              opacity: opacityA,
              willChange: "opacity",
            }}
          />
          <video
            ref={videoBRef}
            src={VIDEO_SRC}
            poster={POSTER_SRC}
            muted
            playsInline
            preload="auto"
            aria-hidden="true"
            tabIndex={-1}
            disablePictureInPicture
            onError={handleVideoError}
            className="absolute inset-0 w-full h-full object-cover"
            style={{
              objectPosition: "center 25%",
              opacity: opacityB,
              willChange: "opacity",
            }}
          />
        </>
      )}

      {/* Contrast & readability gradient scrim */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/35 to-black/90" />

      {/* Subtle crimson radial glow behind bottom card */}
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
