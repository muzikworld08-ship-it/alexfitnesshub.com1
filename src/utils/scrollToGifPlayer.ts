/**
 * Smoothly scrolls the active viewport directly to the SequentialWorkoutPlayer GIF container,
 * waiting a few animation frames if the target tab/panel just mounted.
 */
export function scrollToGifPlayer(targetId: string, maxAttempts = 15): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  let attempts = 0;
  const tryScroll = () => {
    const el = document.getElementById(targetId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    attempts += 1;
    if (attempts < maxAttempts) {
      window.setTimeout(() => {
        window.requestAnimationFrame(tryScroll);
      }, 45);
    }
  };

  window.requestAnimationFrame(tryScroll);
}
