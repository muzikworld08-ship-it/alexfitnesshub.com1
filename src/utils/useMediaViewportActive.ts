import { useEffect, useRef, useState } from "react";

export function useMediaViewportActive(rootMargin = "140px") {
  const targetRef = useRef<HTMLDivElement | null>(null);
  const [isInViewport, setIsInViewport] = useState<boolean>(false);
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document === "undefined" ? true : document.visibilityState !== "hidden"
  );

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onVisibility = () => {
      setIsTabVisible(document.visibilityState !== "hidden");
    };
    const onPageHide = () => setIsTabVisible(false);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, []);

  useEffect(() => {
    const el = targetRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setIsInViewport(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.target === el) {
            setIsInViewport(entry.isIntersecting);
          }
        }
      },
      { rootMargin, threshold: 0.01 }
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, [rootMargin]);

  return {
    ref: targetRef,
    isInViewport,
    isTabVisible,
    shouldLoadMedia: isInViewport && isTabVisible,
  };
}
