/**
 * Canonical Application Routes and Navigation Mapping
 * Single Source of Truth for AlexFitnessHub URL routing across all devices.
 */

export type AppView =
  | "home"
  | "education"
  | "library"
  | "workout-generator"
  | "workout-videos"
  | "saved-exercises"
  | "coach"
  | "nutrition"
  | "daily-plan"
  | "challenges"
  | "training-hub"
  | "immortal-90"
  | "custom-program"
  | "community"
  | "weekly-reports"
  | "daily-habit-tracker"
  | "daily-calibration-desk"
  | "handbook"
  | "weight-trajectory"
  | "dashboard"
  | "progress-tracker"
  | "tracker"
  | "activity-tracker"
  | "belly-fat-shred"
  | "women-confidence"
  | "home-workout-challenge"
  | "180-day-challenge"
  | "home-challenge"
  | "posture-vitality"
  | "posture-challenge"
  | "lifestyle-academy"
  | "hybrid-warrior-180"
  | "hybrid-warrior"
  | "challenge-engine"
  | "workout-engine"
  | "admin-challenge-engine"
  | "pricing"
  | "store"
  | "product-detail"
  | "printable-pdfs"
  | "printable-pdf-detail"
  | "printable-pdf-success"
  | "my-digital-products"
  | "onboarding"
  | "start"
  | "login"
  | "signin"
  | "signup"
  | "register"
  | "auth"
  | "admin"
  | "payment-success"
  | "bmiCalculator"
  | "calculator"
  | "success-stories"
  | "settings"
  | "preferences"
  | "cardio"
  | "strength"
  | "profile"
  | "account"
  | "free-workout"
  | "install"
  | "not-found";

/**
 * 1:1 Canonical View -> Path mapping
 * Every view resolves to its ONE true official URL path.
 */
export const VIEW_TO_PATH_MAP: Record<string, string> = {
  home: "/",
  education: "/education",
  library: "/library",
  "workout-generator": "/workout-generator",
  "workout-videos": "/workout-videos",
  "saved-exercises": "/saved-exercises",
  coach: "/coach",
  nutrition: "/nutrition",
  "daily-plan": "/daily-plan",
  challenges: "/challenges",
  "training-hub": "/training-hub",
  "immortal-90": "/immortal-90",
  "immortal_90": "/immortal-90",
  "90-day-immortal": "/immortal-90",
  "90_day_immortal": "/immortal-90",
  "immortal-challenge": "/immortal-90",
  "flagship-90": "/immortal-90",
  immortal: "/immortal-90",
  "challenge-engine": "/challenge-engine",
  "workout-engine": "/workout-engine",
  "admin-challenge-engine": "/admin-challenge-engine",
  "custom-program": "/program-detail",
  "free-workout": "/free-workout",
  community: "/community",
  "weekly-reports": "/weekly-reports",
  "daily-habit-tracker": "/daily-habit-tracker",
  "daily-calibration-desk": "/daily-calibration-desk",
  handbook: "/handbook",
  "weight-trajectory": "/weight-trajectory",
  dashboard: "/dashboard",
  "progress-tracker": "/progress-tracker",
  tracker: "/progress-tracker",
  "activity-tracker": "/progress-tracker",
  "belly-fat-shred": "/belly-fat-shred",
  "women-confidence": "/women-confidence",
  "home-workout-challenge": "/home-workout-challenge",
  "180-day-challenge": "/home-workout-challenge",
  "home-challenge": "/home-workout-challenge",
  "posture-vitality": "/posture-vitality",
  "posture_vitality": "/posture-vitality",
  "posture-challenge": "/posture-vitality",
  "posture-correction": "/posture-vitality",
  posture: "/posture-vitality",
  "lifestyle-academy": "/lifestyle-academy",
  "hybrid-warrior-180": "/hybrid-warrior-180",
  "hybrid_warrior_180": "/hybrid-warrior-180",
  "hybrid-warrior": "/hybrid-warrior-180",
  pricing: "/pricing",
  store: "/store",
  "product-detail": "/product-detail",
  "printable-pdfs": "/printable-pdfs",
  printable: "/printable-pdfs",
  printables: "/printable-pdfs",
  pdf: "/printable-pdfs",
  pdfs: "/printable-pdfs",
  journals: "/printable-pdfs",
  "printable-pdf-detail": "/printable-pdf-detail",
  "printable-pdf-success": "/printable-pdfs/success",
  "printable-pdfs/success": "/printable-pdfs/success",
  "my-digital-products": "/my-digital-products",
  "digital-products": "/my-digital-products",
  "my-pdfs": "/my-digital-products",
  onboarding: "/onboarding",
  start: "/start/1",
  login: "/login",
  signin: "/login",
  signup: "/login",
  register: "/login",
  auth: "/login",
  admin: "/admin",
  "payment-success": "/payment/success",
  bmiCalculator: "/body-stats-calculator",
  calculator: "/body-stats-calculator",
  "body-calculator": "/body-stats-calculator",
  "macro-calculator": "/body-stats-calculator",
  "body-stats": "/body-stats-calculator",
  "body-stats-calculator": "/body-stats-calculator",
  "bmi-calculator": "/body-stats-calculator",
  assessment: "/body-stats-calculator",
  "physique-assessment": "/body-stats-calculator",
  "success-stories": "/success-stories",
  settings: "/settings",
  preferences: "/settings",
  cardio: "/cardio",
  strength: "/strength",
  profile: "/profile",
  account: "/profile",
  install: "/install",
  "not-found": "/404"
};

/**
 * Path -> View resolution mapping
 * Includes canonical paths and any legacy aliases to ensure old links work seamlessly.
 */
export const PATH_TO_VIEW_MAP: Record<string, string> = {
  "/": "home",
  "/home": "home",
  "/index.html": "home",
  "/404": "not-found",
  "/not-found": "not-found",
  "/education": "education",
  "/payment/success": "payment-success",
  "/payment-success": "payment-success",
  "/library": "library",
  "/premium/library": "library",
  "/workout-generator": "workout-generator",
  "/premium/workout-generator": "workout-generator",
  "/workout-videos": "workout-videos",
  "/premium/workout-videos": "workout-videos",
  "/saved-exercises": "saved-exercises",
  "/premium/saved-exercises": "saved-exercises",
  "/coach": "coach",
  "/premium/coach": "coach",
  "/nutrition": "nutrition",
  "/premium/nutrition": "nutrition",
  "/daily-plan": "daily-plan",
  "/premium/daily-plan": "daily-plan",
  "/challenges": "challenges",
  "/premium/challenges": "challenges",
  "/training-hub": "training-hub",
  "/training": "training-hub",
  "/immortal": "immortal-90",
  "/immortal-90": "immortal-90",
  "/immortal_90": "immortal-90",
  "/90-day-immortal": "immortal-90",
  "/90_day_immortal": "immortal-90",
  "/immortal-challenge": "immortal-90",
  "/flagship-90": "immortal-90",
  "/premium/immortal": "immortal-90",
  "/premium/immortal-90": "immortal-90",
  "/program-detail": "custom-program",
  "/free-workout": "free-workout",
  "/challenge-engine": "challenge-engine",
  "/premium/challenge-engine": "challenge-engine",
  "/workout-engine": "workout-engine",
  "/admin-challenge-engine": "admin-challenge-engine",
  "/community": "community",
  "/premium/community": "community",
  "/weekly-reports": "weekly-reports",
  "/premium/weekly-reports": "weekly-reports",
  "/daily-habit-tracker": "daily-habit-tracker",
  "/premium/daily-habit-tracker": "daily-habit-tracker",
  "/daily-calibration-desk": "daily-calibration-desk",
  "/premium/daily-calibration-desk": "daily-calibration-desk",
  "/handbook": "handbook",
  "/premium/handbook": "handbook",
  "/weight-trajectory": "weight-trajectory",
  "/premium/weight-trajectory": "weight-trajectory",
  "/dashboard": "dashboard",
  "/premium/dashboard": "dashboard",
  "/progress-tracker": "progress-tracker",
  "/tracker": "progress-tracker",
  "/activity-tracker": "progress-tracker",
  "/premium/progress-tracker": "progress-tracker",
  "/belly-fat-shred": "belly-fat-shred",
  "/premium/belly-fat-shred": "belly-fat-shred",
  "/women-confidence": "women-confidence",
  "/premium/women-confidence": "women-confidence",
  "/home-workout-challenge": "home-workout-challenge",
  "/180-day-challenge": "home-workout-challenge",
  "/home-challenge": "home-workout-challenge",
  "/premium/home-workout-challenge": "home-workout-challenge",
  "/lifestyle-academy": "lifestyle-academy",
  "/hybrid-warrior-180": "hybrid-warrior-180",
  "/hybrid_warrior_180": "hybrid-warrior-180",
  "/hybrid-warrior": "hybrid-warrior-180",
  "/posture-vitality": "posture-vitality",
  "/posture_vitality": "posture-vitality",
  "/posture-challenge": "posture-vitality",
  "/posture-correction": "posture-vitality",
  "/posture": "posture-vitality",
  "/reclaim-posture": "posture-vitality",
  "/pricing": "pricing",
  "/premium/pricing": "pricing",
  "/store": "store",
  "/shop": "store",
  "/apparel": "store",
  "/merch": "store",
  "/product": "product-detail",
  "/product-detail": "product-detail",
  "/item": "product-detail",
  "/printable-pdfs": "printable-pdfs",
  "/printable": "printable-pdfs",
  "/printables": "printable-pdfs",
  "/pdf": "printable-pdfs",
  "/pdfs": "printable-pdfs",
  "/journals": "printable-pdfs",
  "/printable-pdf-detail": "printable-pdf-detail",
  "/printable-pdfs/success": "printable-pdf-success",
  "/printable-pdf-success": "printable-pdf-success",
  "/my-digital-products": "my-digital-products",
  "/digital-products": "my-digital-products",
  "/my-pdfs": "my-digital-products",
  "/onboarding": "onboarding",
  "/start": "start",
  "/login": "login",
  "/signin": "login",
  "/signup": "login",
  "/register": "login",
  "/auth": "login",
  "/admin": "admin",
  "/premium/admin": "admin",
  "/bmi-calculator": "bmiCalculator",
  "/bmiCalculator": "bmiCalculator",
  "/calculator": "bmiCalculator",
  "/body-calculator": "bmiCalculator",
  "/body-stats": "bmiCalculator",
  "/body-stats-calculator": "bmiCalculator",
  "/macro-calculator": "bmiCalculator",
  "/assessment": "bmiCalculator",
  "/physique-assessment": "bmiCalculator",
  "/success-stories": "success-stories",
  "/settings": "settings",
  "/preferences": "settings",
  "/cardio": "cardio",
  "/strength": "strength",
  "/strength-rankings": "strength",
  "/profile": "profile",
  "/account": "profile",
  "/install": "install"
};

export const VALID_APP_VIEWS = new Set<string>([
  ...Object.keys(VIEW_TO_PATH_MAP),
  ...Object.values(PATH_TO_VIEW_MAP)
]);

export function isKnownView(view?: string | null): boolean {
  const normalized = String(view || "").trim();
  if (!normalized) return false;
  return VALID_APP_VIEWS.has(normalized);
}

/**
 * Views rendered inside the standalone full-page ModuleShell frame.
 */
export const MODULE_SHELL_VIEWS = new Set<string>(["challenges", "training-hub", "cardio", "nutrition"]);

export function isModuleShellView(view: string): boolean {
  return MODULE_SHELL_VIEWS.has(view);
}

/**
 * Checks whether a pathname belongs to a module sub-route prefix that should be
 * preserved in the browser URL instead of flattened back to a top-level view path.
 */
export function isModuleSubRoutePath(pathname: string): boolean {
  const normalized = pathname.length > 1 && pathname.endsWith("/")
    ? pathname.slice(0, -1)
    : pathname;
  return (
    normalized === "/workouts" ||
    normalized.startsWith("/workouts/") ||
    normalized.startsWith("/cardio/") ||
    normalized.startsWith("/nutrition/") ||
    normalized === "/start" ||
    normalized.startsWith("/start/")
  );
}

/**
 * Deterministic URL Path -> View Resolver
 * Used on initial app mount and browser history events across all devices.
 */
export function resolveViewFromPath(pathname: string): string {
  const raw = String(pathname || "/").trim() || "/";
  const cleanPath = raw.split("?")[0].split("#")[0] || "/";
  const normalized = cleanPath.length > 1 && cleanPath.endsWith("/")
    ? cleanPath.slice(0, -1)
    : cleanPath;

  if (PATH_TO_VIEW_MAP[normalized]) {
    return PATH_TO_VIEW_MAP[normalized];
  }

  // Nested standalone module routes
  if (normalized === "/workouts" || normalized.startsWith("/workouts/")) {
    return "challenges";
  }
  if (normalized.startsWith("/cardio/")) {
    return "cardio";
  }
  if (normalized.startsWith("/nutrition/")) {
    return "nutrition";
  }
  if (normalized === "/start" || normalized.startsWith("/start/")) {
    return "start";
  }

  return "not-found";
}
