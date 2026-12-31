const prefetchedRoutes = new Set<string>();

const ROUTE_LOADERS: Record<string, () => Promise<unknown>> = {
  home: () => import("../components/HomeView"),
  challenges: () => import("../components/WorkoutsModuleView"),
  "training-hub": () => import("../components/WorkoutsModuleView"),
  library: () => import("../components/WorkoutLibrary"),
  "workout-videos": () => import("../components/WorkoutVideos"),
  nutrition: () => import("../components/NutritionView"),
  cardio: () => import("../components/CardioView"),
  profile: () => import("../components/ProfileView"),
  account: () => import("../components/ProfileView"),
  settings: () => import("../components/SettingsView"),
  preferences: () => import("../components/SettingsView"),
  community: () => import("../components/CommunityView"),
  pricing: () => import("../components/PricingView"),
  coach: () => import("../components/CoachView"),
  "progress-tracker": () => import("../components/ProgressTrackerView"),
  tracker: () => import("../components/ProgressTrackerView"),
  "activity-tracker": () => import("../components/ProgressTrackerView"),
  strength: () => import("../components/strength/StrengthCenterView"),
  education: () => import("../components/EducationView"),
  store: () => import("../components/StoreView"),
  "printable-pdfs": () => import("../components/pdf/PrintablePdfStoreView"),
};

/**
 * Prefetches a route's JS chunk at most once so tab switches and swipes paint instantly.
 */
export function prefetchRoute(routeId?: string | null): void {
  if (!routeId || typeof window === "undefined") return;
  const key = routeId.trim();
  if (!key || prefetchedRoutes.has(key)) return;
  const loader = ROUTE_LOADERS[key];
  if (!loader) return;
  prefetchedRoutes.add(key);
  try {
    void loader().catch(() => {
      prefetchedRoutes.delete(key);
    });
  } catch {
    prefetchedRoutes.delete(key);
  }
}

export function prefetchCoreRoutes(): void {
  ["home", "challenges", "nutrition", "cardio", "profile", "pricing", "community", "progress-tracker"].forEach(
    (id) => prefetchRoute(id)
  );
}
