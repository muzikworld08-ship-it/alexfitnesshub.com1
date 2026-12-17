import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Star, X, Check } from "lucide-react";
import { useApp } from "../context/AppContext";
import { PopupMessageType, PopupTestimonial } from "../types";
import { samplePopupTestimonials } from "../data/sampleTestimonials";
import {
  CAMERA_ACTIVE_EVENT,
  CARDIO_LIVE_EVENT,
  WORKOUT_FOCUS_EVENT,
  isCameraActive,
  isCardioLiveActive,
  isWorkoutFocusActive
} from "../utils/workoutFocusSignal";

const MIN_POPUP_POOL_SIZE = 8;
const RANDOM_MINUTES_AGO_OPTIONS = [
  "2 minutes ago",
  "4 minutes ago",
  "6 minutes ago",
  "9 minutes ago",
  "12 minutes ago",
  "15 minutes ago",
  "18 minutes ago",
  "23 minutes ago"
];

const SUPPRESSED_VIEWS = new Set([
  "admin",
  "login",
  "signin",
  "signup",
  "register",
  "auth",
  "onboarding",
  "forgot-password",
  "cardio",
  "form-check",
  "camera"
]);

const getInitials = (name: string) => {
  return (name || "AF").trim().substring(0, 2).toUpperCase();
};

const getRandomBgColor = (name: string) => {
  const colors = [
    "bg-emerald-600 text-white",
    "bg-sky-600 text-white",
    "bg-indigo-600 text-white",
    "bg-purple-600 text-white",
    "bg-amber-600 text-white",
    "bg-rose-600 text-white",
    "bg-teal-600 text-white"
  ];
  let sum = 0;
  for (let i = 0; i < name.length; i++) {
    sum += name.charCodeAt(i);
  }
  return colors[sum % colors.length];
};

function inferMessageType(item: PopupTestimonial): PopupMessageType {
  if (item.messageType) return item.messageType;
  const hay = `${item.action || ""} ${item.review || ""}`.toLowerCase();
  if (hay.includes("upgraded") || hay.includes("unlocked") || hay.includes("premium")) {
    return "upgrade";
  }
  if (hay.includes("badge") || hay.includes("streak") || hay.includes("personal best") || hay.includes("milestone")) {
    return "milestone";
  }
  if (hay.includes("completed") || hay.includes("finished") || hay.includes("workout") || hay.includes("run")) {
    return "workout_completed";
  }
  if (hay.includes("joined") || hay.includes("started") || hay.includes("signed up") || hay.includes("enrolled")) {
    return "joined";
  }
  return "review";
}

function getMessageTypeLabel(type: PopupMessageType): string {
  switch (type) {
    case "joined":
      return "Member Joined";
    case "workout_completed":
      return "Workout Done";
    case "milestone":
      return "Milestone";
    case "upgrade":
      return "Pro Upgrade";
    default:
      return "Verified";
  }
}

function shuffleWithoutConsecutiveRepeat(
  items: PopupTestimonial[],
  lastShownId: string | null
): PopupTestimonial[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  if (copy.length > 1 && lastShownId && copy[0].id === lastShownId) {
    const swapIdx = 1 + Math.floor(Math.random() * (copy.length - 1));
    [copy[0], copy[swapIdx]] = [copy[swapIdx], copy[0]];
  }
  return copy;
}

function pickRandomizedTimeLabel(item: PopupTestimonial): string {
  const raw = (item.timeText || "").trim().toLowerCase();
  if (raw && /\d+\s*min/i.test(raw)) {
    return item.timeText as string;
  }
  return RANDOM_MINUTES_AGO_OPTIONS[
    Math.floor(Math.random() * RANDOM_MINUTES_AGO_OPTIONS.length)
  ];
}

type PositionType = "below-header-left" | "below-header-right" | "bottom-left";

const getPositionClasses = (pos: PositionType): string => {
  switch (pos) {
    case "below-header-left":
      return "top-[calc(var(--afh-header-h,3.5rem)+0.85rem)] left-3 sm:top-[calc(var(--afh-header-h,5rem)+1rem)] sm:left-6";
    case "below-header-right":
      return "top-[calc(var(--afh-header-h,3.5rem)+0.85rem)] right-3 sm:top-[calc(var(--afh-header-h,5rem)+1rem)] sm:right-6";
    case "bottom-left":
    default:
      return "bottom-24 left-3 md:bottom-6 md:left-6";
  }
};

interface TestimonialPopupProps {
  isAuthOpen?: boolean;
}

export const TestimonialPopup: React.FC<TestimonialPopupProps> = ({ isAuthOpen = false }) => {
  const { popupTestimonials, user, currentView } = useApp();
  const [currentReview, setCurrentReview] = useState<PopupTestimonial | null>(null);
  const [displayTimeLabel, setDisplayTimeLabel] = useState<string>("4 minutes ago");
  const [isVisible, setIsVisible] = useState(false);
  const [status, setStatus] = useState<"idle" | "showing" | "waiting">("idle");
  const [currentPosition, setCurrentPosition] = useState<PositionType>("bottom-left");
  const [signalSuppressed, setSignalSuppressed] = useState<boolean>(
    () => isWorkoutFocusActive() || isCardioLiveActive() || isCameraActive()
  );

  const queueRef = useRef<PopupTestimonial[]>([]);
  const indexRef = useRef<number>(0);
  const lastShownIdRef = useRef<string | null>(null);

  useEffect(() => {
    const syncSuppression = () => {
      const path = typeof window !== "undefined" ? window.location.pathname.toLowerCase() : "";
      const isRestrictedPath =
        path.includes("/admin") || path.includes("/login") || path.includes("/cardio");
      setSignalSuppressed(
        isWorkoutFocusActive() ||
          isCardioLiveActive() ||
          isCameraActive() ||
          isRestrictedPath
      );
    };
    syncSuppression();
    window.addEventListener(WORKOUT_FOCUS_EVENT, syncSuppression as EventListener);
    window.addEventListener(CARDIO_LIVE_EVENT, syncSuppression as EventListener);
    window.addEventListener(CAMERA_ACTIVE_EVENT, syncSuppression as EventListener);
    window.addEventListener("popstate", syncSuppression);
    return () => {
      window.removeEventListener(WORKOUT_FOCUS_EVENT, syncSuppression as EventListener);
      window.removeEventListener(CARDIO_LIVE_EVENT, syncSuppression as EventListener);
      window.removeEventListener(CAMERA_ACTIVE_EVENT, syncSuppression as EventListener);
      window.removeEventListener("popstate", syncSuppression);
    };
  }, []);

  const isGetStartedView = !user && (!currentView || currentView === "home" || currentView === "welcome");
  const isRouteSuppressed = SUPPRESSED_VIEWS.has(currentView || "") || isAuthOpen || isGetStartedView;
  const isSuppressed = signalSuppressed || isRouteSuppressed;

  // Build shuffled pool of >= 8 active published popup messages
  const activePool = useMemo(() => {
    const nowMs = Date.now();
    const dbEnabled = (popupTestimonials || []).filter((r) => {
      if (r.status !== "enabled") return false;
      const t = new Date(r.created_at).getTime();
      return Number.isNaN(t) || t <= nowMs;
    });

    if (dbEnabled.length >= MIN_POPUP_POOL_SIZE) {
      return dbEnabled;
    }

    const existingIds = new Set(dbEnabled.map((r) => r.id));
    const supplements = samplePopupTestimonials.filter(
      (s) => s.status === "enabled" && !existingIds.has(s.id)
    );
    return [...dbEnabled, ...supplements.slice(0, Math.max(0, MIN_POPUP_POOL_SIZE - dbEnabled.length))];
  }, [popupTestimonials]);

  // Immediately hide visible toast if user enters a restricted context (cardio, camera, player, auth, Get Started)
  useEffect(() => {
    if (isSuppressed && isVisible) {
      setIsVisible(false);
      setStatus("waiting");
    }
  }, [isSuppressed, isVisible]);

  const showNextPopup = () => {
    if (activePool.length === 0 || isSuppressed) return;

    if (queueRef.current.length === 0 || indexRef.current >= queueRef.current.length) {
      queueRef.current = shuffleWithoutConsecutiveRepeat(
        activePool,
        lastShownIdRef.current
      );
      indexRef.current = 0;
    }

    let nextReview = queueRef.current[indexRef.current];
    indexRef.current += 1;
    if (
      queueRef.current.length > 1 &&
      nextReview.id === lastShownIdRef.current &&
      indexRef.current < queueRef.current.length
    ) {
      nextReview = queueRef.current[indexRef.current];
      indexRef.current += 1;
    }
    lastShownIdRef.current = nextReview.id;

    const isNarrowMobile = typeof window !== "undefined" && window.innerWidth < 768;
    const positions: PositionType[] = isNarrowMobile
      ? ["bottom-left"]
      : ["bottom-left", "below-header-right", "below-header-left"];
    setCurrentPosition(positions[Math.floor(Math.random() * positions.length)]);
    setDisplayTimeLabel(pickRandomizedTimeLabel(nextReview));
    setCurrentReview(nextReview);
    setIsVisible(true);
  };

  // State-machine timing controller: 4s initial, 8s visible, 30-60s waiting interval
  useEffect(() => {
    if (activePool.length === 0 || isSuppressed) return;

    let timer: ReturnType<typeof setTimeout> | null = null;

    if (status === "idle") {
      timer = setTimeout(() => {
        showNextPopup();
        setStatus("showing");
      }, 4000);
    } else if (status === "showing") {
      timer = setTimeout(() => {
        setIsVisible(false);
        setStatus("waiting");
      }, 8000);
    } else if (status === "waiting") {
      const delayMs = 30000 + Math.floor(Math.random() * 30001); // 30s - 60s
      timer = setTimeout(() => {
        showNextPopup();
        setStatus("showing");
      }, delayMs);
    }

    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [status, activePool.length, isSuppressed]);

  const handleClose = () => {
    setIsVisible(false);
    setStatus("waiting");
  };

  if (activePool.length === 0 || !currentReview || isSuppressed) return null;

  const msgType = inferMessageType(currentReview);
  const badgeLabel = getMessageTypeLabel(msgType);

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          id="social-proof-toast"
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.9 }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          className={`fixed z-30 w-[235px] max-w-[calc(100vw-1.5rem)] bg-white/95 dark:bg-[#191919]/95 rounded-xl shadow-[0_8px_28px_rgba(0,0,0,0.16)] dark:shadow-[0_8px_28px_rgba(0,0,0,0.65)] border border-[#E5E5E5] dark:border-[#303030] p-2.5 select-none pointer-events-auto overflow-hidden ${getPositionClasses(currentPosition)}`}
        >
          <button
            onClick={handleClose}
            className="absolute top-2 right-2 text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white transition-colors cursor-pointer p-0.5"
            id="close-social-proof"
            aria-label="Close popup notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>

          <div className="flex items-start gap-2.5 pb-0.5">
            <div className="relative shrink-0">
              {currentReview.avatar ? (
                <img
                  src={currentReview.avatar}
                  alt={currentReview.name}
                  loading="lazy"
                  decoding="async"
                  className="w-8 h-8 rounded-full object-cover border border-white/15"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center font-black text-[9px] shadow-sm uppercase ${getRandomBgColor(
                    currentReview.name
                  )}`}
                >
                  {getInitials(currentReview.name)}
                </div>
              )}
              <span className="absolute bottom-0 right-0 w-2 h-2 bg-emerald-500 rounded-full border border-white dark:border-[#191919]" />
            </div>

            <div className="flex-1 min-w-0 pr-4">
              <div className="flex items-center justify-between gap-1 mb-0.5">
                <div className="flex items-center gap-[1px] text-[#D4AF37]">
                  {[...Array(Math.max(1, Math.min(5, currentReview.rating || 5)))].map(
                    (_, i) => (
                      <Star
                        key={i}
                        className="w-2.5 h-2.5 fill-current text-[#D4AF37]"
                      />
                    )
                  )}
                </div>
                <span className="inline-flex items-center gap-[2px] text-[7.5px] font-black font-mono tracking-wider text-emerald-700 dark:text-emerald-300 uppercase bg-emerald-500/10 dark:bg-emerald-950/60 border border-emerald-500/30 px-1 py-0.5 rounded">
                  <Check className="w-2 h-2 stroke-[3]" /> {badgeLabel}
                </span>
              </div>

              <p className="text-[10.5px] text-[#171717] dark:text-neutral-200 leading-snug">
                {currentReview.name &&
                  !currentReview.action?.includes(currentReview.name) && (
                    <span className="font-extrabold text-[#171717] dark:text-white mr-1">
                      {currentReview.name}
                    </span>
                  )}
                {currentReview.action || "completed a workout"}
              </p>

              <span className="text-[#666666] dark:text-neutral-400 text-[8.5px] font-bold font-mono block mt-0.5">
                {displayTimeLabel}
              </span>

              {currentReview.review && (
                <p className="text-[9.5px] text-[#666666] dark:text-neutral-300 font-medium italic mt-1 border-l-2 border-[#D4AF37]/50 pl-1.5 leading-relaxed">
                  “{currentReview.review}”
                </p>
              )}
            </div>
          </div>

          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#E5E5E5] dark:bg-[#141414] rounded-b-xl overflow-hidden">
            <motion.div
              key={currentReview.id}
              initial={{ width: "100%" }}
              animate={{ width: "0%" }}
              transition={{ duration: 8, ease: "linear" }}
              className="h-full bg-gradient-to-r from-emerald-500 to-teal-500"
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
