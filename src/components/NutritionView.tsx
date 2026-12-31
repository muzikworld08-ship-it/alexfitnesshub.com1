import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Apple,
  BarChart3,
  Bookmark,
  BookOpen,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Droplet,
  Dumbbell,
  Flame,
  Home,
  Image as ImageIcon,
  Leaf,
  Lock,
  Menu,
  MessageCircle,
  Pencil,
  Plus,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Scale,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  UploadCloud,
  Utensils,
  X
} from "lucide-react";
import type { QueryDocumentSnapshot } from "firebase/firestore";
import { useApp } from "../context/AppContext";
import { auth } from "../lib/firebase";
import { isCapacitorNative } from "../platform/apiClient";
import { captureNativePhoto } from "../platform/nativeMedia";
import type { NutritionGoalKey, NutritionProfile } from "../types";
import { recalculateNutritionProfileForUser } from "../utils/nutritionCalculator";
import {
  ACTIVITY_OPTIONS,
  calculateNutritionTargets,
  kgToLbs,
  lbsToKg,
  resolveActivityKey,
  type ActivityLevelKey,
  type NutritionPaceKey
} from "../utils/nutritionTargets";
import { setCameraActive } from "../utils/workoutFocusSignal";
import { hasPaidAccess, redirectToUpgradePricing } from "../utils/accessControl";
import { registerOverlayBackHandler, triggerAppBack } from "../utils/backNavigation";
import { FoodPhotoThumb } from "../utils/foodPhotos";
import { dispatchDailyProgressUpdated, getUnifiedDailySnapshot } from "../utils/dailyProgressSourceOfTruth";
import { LOCAL_NAIRA_MEALS, formatNaira, type LocalNairaMeal } from "../data/localNairaMeals";
import ModuleShell, { syncModuleRouteUrl, type ModuleNavItem } from "./ModuleShell";
import { SectionErrorBoundary } from "./ErrorBoundary";
import { lazyWithRetry } from "../utils/lazyWithRetry";
import PremiumPaywall from "./PremiumPaywall";
const TodayMealPlanSection = lazyWithRetry(() => import("./nutrition/TodayMealPlanSection"), "TodayMealPlanSection");
const LifestyleHabitsCard = lazyWithRetry(() => import("./nutrition/LifestyleHabitsCard"), "LifestyleHabitsCard");
const NutritionGuideTab = lazyWithRetry(() => import("./nutrition/NutritionGuideTab"), "NutritionGuideTab");
const SugarTrackerTab = lazyWithRetry(() => import("./nutrition/SugarTrackerTab"), "SugarTrackerTab");
const AiCoachChatPanel = lazyWithRetry(() => import("./nutrition/AiCoachChatPanel"), "AiCoachChatPanel");
const HealthyMealsPanel = lazyWithRetry(() => import("./nutrition/HealthyMealsPanel"), "HealthyMealsPanel");
const RecipesPanel = lazyWithRetry(() => import("./nutrition/RecipesPanel"), "RecipesPanel");
const MacrosEducationPanel = lazyWithRetry(() => import("./nutrition/MacrosEducationPanel"), "MacrosEducationPanel");
const BarcodeScannerModal = lazyWithRetry(() => import("./nutrition/BarcodeScannerModal"), "BarcodeScannerModal");
const VoiceMealLogger = lazyWithRetry(() => import("./nutrition/VoiceMealLogger"), "VoiceMealLogger");
const MacroMealSwapSheet = lazyWithRetry(() => import("./nutrition/MacroMealSwapSheet"), "MacroMealSwapSheet");
import EditableEstimatedIngredients, {
  sumMealIngredients,
  type EditableMealIngredient,
} from "./nutrition/EditableEstimatedIngredients";
import { Barcode } from "lucide-react";
const CameraCaptureModal = lazyWithRetry(
  () => import("./CameraCaptureModal").then((m) => ({ default: m.CameraCaptureModal })),
  "CameraCaptureModal"
);
import {
  addDaysToDateKey,
  analyzeMealPhotoWithServer,
  computeLoggingStreak,
  deleteNutritionEntry,
  enrichPlanWithLiveNextMeal,
  getLocalDateKey,
  getWeekStartMonday,
  loadNutritionDiaryPage,
  loadNutritionEntriesRange,
  MEAL_PLAN_UPDATED_EVENT,
  pickBestMacroFitMeal,
  readCachedMealPlanLocal,
  resizeImageToJpegBase64,
  saveNutritionEntry,
  updateNutritionEntry,
  type MealSlot,
  type NutritionEntry,
  type PlannedMealItem
} from "../services/nutritionService";
import {
  deleteSavedDish,
  fetchSavedDishesRemote,
  loadLocalSavedDishes,
  saveDishRecord,
  type SavedDishRecord,
} from "../services/savedDishesService";
import { buildAiCoachUserContext } from "../utils/aiCoachContextBuilder";
import {
  buildClientTimeContextPayload,
  extractLocalDateKey,
  formatLocalDate,
  getNowTimeContext,
  resolveUserTimeZone,
  useLocalDateKey
} from "../services/dateTimeService";

interface SeedMeal {
  name: string;
  type: "Breakfast" | "Lunch" | "Dinner" | "Snack";
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  serving: string;
  ingredients: string[];
}

type NutritionSubTab =
  | "home"
  | "diary"
  | "charts"
  | "more"
  | "weight"
  | "guide"
  | "sugar"
  | "coach"
  | "meals"
  | "recipes"
  | "macros";

const NUTRITION_NAV_ITEMS: ModuleNavItem[] = [
  { id: "home", label: "Today", icon: Utensils, route: "/nutrition/home" },
  { id: "diary", label: "Diary", icon: BookOpen, route: "/nutrition/diary" },
  { id: "charts", label: "Charts", icon: BarChart3, route: "/nutrition/charts" },
  { id: "more", label: "More", icon: Menu, route: "/nutrition/more" }
];

const NUTRITION_TAB_ORDER: Record<string, number> = {
  home: 0,
  diary: 1,
  charts: 2,
  more: 3,
  recipes: 4,
  weight: 4,
  meals: 4,
  macros: 4,
  guide: 4,
  sugar: 4,
  coach: 4
};

function resolveNutritionTabFromPath(pathname: string, paid: boolean): NutritionSubTab {
  const normalized =
    pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  if (normalized === "/nutrition/diary") return "diary";
  if (normalized === "/nutrition/charts") return "charts";
  if (normalized === "/nutrition/more") return "more";
  if (normalized === "/nutrition/recipes") return "recipes";
  if (normalized === "/nutrition/weight") return "weight";
  if (normalized === "/nutrition/daily-meals" || normalized === "/nutrition/meals") return "meals";
  if (normalized === "/nutrition/macros") return "macros";
  if (normalized === "/nutrition/guide") return "guide";
  if (normalized === "/nutrition/sugar") return "sugar";
  if (normalized === "/nutrition/coach") return "coach";
  if (normalized === "/nutrition/home") return "home";
  return paid ? "home" : "guide";
}

function getNutritionRouteForTab(tab: NutritionSubTab): string {
  switch (tab) {
    case "diary":
      return "/nutrition/diary";
    case "charts":
      return "/nutrition/charts";
    case "more":
      return "/nutrition/more";
    case "recipes":
      return "/nutrition/recipes";
    case "weight":
      return "/nutrition/weight";
    case "meals":
      return "/nutrition/daily-meals";
    case "macros":
      return "/nutrition/macros";
    case "guide":
      return "/nutrition/guide";
    case "sugar":
      return "/nutrition/sugar";
    case "coach":
      return "/nutrition/coach";
    default:
      return "/nutrition/home";
  }
}

const MEAL_SLOTS: MealSlot[] = ["Breakfast", "Lunch", "Dinner", "Snack"];
const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function formatShortDayHeader(dateKey: string, timeZone?: string | null): string {
  const tz = resolveUserTimeZone(timeZone);
  const today = getLocalDateKey(new Date(), tz);
  if (dateKey === today) return "Today";
  if (dateKey === addDaysToDateKey(today, -1)) return "Yesterday";
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return dateKey;
  const noonUtc = Date.UTC(y, m - 1, d, 12, 0, 0);
  return formatLocalDate(noonUtc, tz, { weekday: "short", month: "short", day: "numeric" });
}

function SemicircleGauge({
  value,
  max,
  color = "#E10600",
  centerLabel,
  centerValue,
  subLabel
}: {
  value: number;
  max: number;
  color?: string;
  centerLabel: string;
  centerValue: string;
  subLabel: string;
}) {
  const safeMax = Math.max(1, max);
  const ratio = Math.max(0, Math.min(1, value / safeMax));
  const r = 74;
  const cx = 96;
  const cy = 92;
  const startX = cx - r;
  const endX = cx + r;
  const arcLen = Math.PI * r;
  const dashOffset = arcLen * (1 - ratio);

  return (
    <div className="relative flex flex-col items-center justify-center w-full max-w-[260px] mx-auto">
      <div className="relative w-full aspect-[192/118] flex items-center justify-center">
        <svg viewBox="0 0 192 114" className="w-full h-full overflow-visible" aria-hidden="true">
          <path
            d={`M ${startX} ${cy} A ${r} ${r} 0 0 1 ${endX} ${cy}`}
            fill="none"
            stroke="var(--line)"
            strokeWidth="13"
            strokeLinecap="round"
          />
          <path
            d={`M ${startX} ${cy} A ${r} ${r} 0 0 1 ${endX} ${cy}`}
            fill="none"
            stroke={color}
            strokeWidth="13"
            strokeLinecap="round"
            strokeDasharray={arcLen}
            strokeDashoffset={dashOffset}
            style={{ transition: "stroke-dashoffset 320ms ease" }}
          />
        </svg>
        <div className="absolute inset-x-0 bottom-1.5 flex flex-col items-center justify-end text-center pointer-events-none px-4">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--fg-muted)] leading-none">
            {centerLabel}
          </div>
          <div className="text-3xl sm:text-4xl font-black text-[var(--fg)] tracking-tight leading-none mt-1 tabular-nums">
            {centerValue}
          </div>
          <div className="text-[11px] font-medium text-[var(--fg-muted)] leading-tight mt-1">
            {subLabel}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function NutritionView({ setView: propSetView }: { setView?: (view: string) => void } = {}) {
  const {
    user,
    setView: ctxSetView,
    updateProfileDetails,
    addWeightLogAction,
    activityLogs,
    weightLogs,
    vitalsLogs,
    programProgress,
    activeProgramId,
    updateWaterIntake
  } = useApp();
  const setView = propSetView || ctxSetView;
  const uid = user?.uid || auth?.currentUser?.uid || "guest";
  const userTimeZone = resolveUserTimeZone(user?.timeZone);
  const todayKey = useLocalDateKey(userTimeZone);
  const prevTodayKeyRef = useRef<string>(todayKey);

  // Primary navigation within nutrition hub (URL-synced via ModuleShell)
  const [subTab, setSubTab] = useState<NutritionSubTab>(() => {
    const paid = hasPaidAccess(user);
    if (typeof window === "undefined") return paid ? "home" : "guide";
    const norm = window.location.pathname.replace(/\/+$/, "");
    if (norm.startsWith("/nutrition/")) return resolveNutritionTabFromPath(norm, paid);
    try {
      const saved = window.sessionStorage.getItem("afh_subtab_nutrition") as NutritionSubTab | null;
      if (saved && saved in NUTRITION_TAB_ORDER) return saved;
    } catch {}
    return resolveNutritionTabFromPath(window.location.pathname, paid);
  });
  const [slideDir, setSlideDir] = useState<number>(1);
  const [showBarcodeModal, setShowBarcodeModal] = useState(false);

  const navigateNutritionTab = useCallback(
    (next: NutritionSubTab) => {
      if (next === subTab) {
        if (typeof window !== "undefined") {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
        return;
      }
      if (typeof window !== "undefined") {
        try {
          window.sessionStorage.setItem(`afh_scroll_nutrition_${subTab}`, String(Math.round(window.scrollY)));
          window.sessionStorage.setItem("afh_subtab_nutrition", next);
        } catch {}
      }
      setSlideDir(
        (NUTRITION_TAB_ORDER[next] ?? 0) >= (NUTRITION_TAB_ORDER[subTab] ?? 0) ? 1 : -1
      );
      setSubTab(next);
      syncModuleRouteUrl(getNutritionRouteForTab(next), { view: "nutrition", nutritionTab: next }, true);
    },
    [subTab]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const savedY = Number(window.sessionStorage.getItem(`afh_scroll_nutrition_${subTab}`));
      if (Number.isFinite(savedY) && savedY > 0) {
        const t = window.setTimeout(() => window.scrollTo({ top: savedY, behavior: "auto" }), 90);
        return () => window.clearTimeout(t);
      }
    } catch {}
    return undefined;
  }, [subTab]);

  useEffect(() => {
    const onPopState = () => {
      const next = resolveNutritionTabFromPath(window.location.pathname, hasPaidAccess(user));
      setSubTab((prev) => {
        if (prev !== next) {
          setSlideDir(
            (NUTRITION_TAB_ORDER[next] ?? 0) >= (NUTRITION_TAB_ORDER[prev] ?? 0) ? 1 : -1
          );
        }
        return next;
      });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [user]);
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [gaugeSlide, setGaugeSlide] = useState<0 | 1 | 2>(0);
  const [deductActive, setDeductActive] = useState<boolean>(true);
  const touchStartXRef = useRef<number | null>(null);

  // Sync & Entries state
  const [rangeEntries, setRangeEntries] = useState<NutritionEntry[]>([]);
  const [isLoadingEntries, setIsLoadingEntries] = useState(false);
  const [syncWarning, setSyncWarning] = useState<string>("");
  const [toastMsg, setToastMsg] = useState<string>("");

  // Diary pagination
  const [diaryEntries, setDiaryEntries] = useState<NutritionEntry[]>([]);
  const [diaryCursor, setDiaryCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [diaryHasMore, setDiaryHasMore] = useState(false);
  const [isLoadingDiary, setIsLoadingDiary] = useState(false);

  // Charts week navigation
  const [chartsWeekStart, setChartsWeekStart] = useState<string>(() => getWeekStartMonday(todayKey));

  useEffect(() => {
    const prevToday = prevTodayKeyRef.current;
    if (prevToday !== todayKey) {
      prevTodayKeyRef.current = todayKey;
      setSelectedDate((curr) => (curr === prevToday ? todayKey : curr));
      setChartsWeekStart((curr) =>
        curr === getWeekStartMonday(prevToday)
          ? getWeekStartMonday(todayKey)
          : curr
      );
    }
  }, [todayKey]);

  // `+` Quick Action Sheet & Modals
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showFoodCameraFlow, setShowFoodCameraFlow] = useState(false);
  const [cameraDefaultSlot, setCameraDefaultSlot] = useState<MealSlot>("Lunch");
  const [showExerciseModal, setShowExerciseModal] = useState(false);
  const [showWeightModal, setShowWeightModal] = useState(false);
  const [showTargetsModal, setShowTargetsModal] = useState(false);
  const [editingEntry, setEditingEntry] = useState<NutritionEntry | null>(null);
  const [showLegacySuite, setShowLegacySuite] = useState(false);
  const [swapSheetTarget, setSwapSheetTarget] = useState<{ slot: MealSlot; currentDishName?: string } | null>(null);
  const [swappedNextMeal, setSwappedNextMeal] = useState<PlannedMealItem | null>(null);
  const [mealPlanTick, setMealPlanTick] = useState(0);

  useEffect(() => {
    const handlePlanUpdate = () => setMealPlanTick((t) => t + 1);
    window.addEventListener(MEAL_PLAN_UPDATED_EVENT, handlePlanUpdate);
    return () => window.removeEventListener(MEAL_PLAN_UPDATED_EVENT, handlePlanUpdate);
  }, []);

  // Food Camera & Analysis State
  const mealVideoRef = useRef<HTMLVideoElement | null>(null);
  const mealStreamRef = useRef<MediaStream | null>(null);
  const mealFileInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraStreamError, setCameraStreamError] = useState<string>("");
  const [isStartingMealCam, setIsStartingMealCam] = useState(false);
  const [capturedPhoto, setCapturedPhoto] = useState<{
    dataUrl: string;
    base64: string;
    byteLength: number;
  } | null>(null);
  const [mealSlotInput, setMealSlotInput] = useState<MealSlot>("Lunch");
  const [mealNotesInput, setMealNotesInput] = useState("");
  const [isAnalyzingMeal, setIsAnalyzingMeal] = useState(false);
  const [mealAnalyzeNotice, setMealAnalyzeNotice] = useState("");
  const [mealDraft, setMealDraft] = useState<{
    mealName: string;
    ingredientsText: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fiberG: number;
    confidence?: number;
  } | null>(null);
  const [isSavingEntry, setIsSavingEntry] = useState(false);
  const [savedDishes, setSavedDishes] = useState<SavedDishRecord[]>(() =>
    loadLocalSavedDishes(uid)
  );

  useEffect(() => {
    let active = true;
    setSavedDishes(loadLocalSavedDishes(uid));
    void fetchSavedDishesRemote(uid).then((list) => {
      if (active) setSavedDishes(list);
    });
    return () => {
      active = false;
    };
  }, [uid]);

  // Exercise & Weight & Targets form state
  const [exerciseNameInput, setExerciseNameInput] = useState("");
  const [exerciseCaloriesInput, setExerciseCaloriesInput] = useState("250");
  const [exerciseDurationInput, setExerciseDurationInput] = useState("30");
  const [exerciseNotesInput, setExerciseNotesInput] = useState("");
  const [weightUnit, setWeightUnit] = useState<"kg" | "lb">(() => {
    if (typeof window === "undefined") return "kg";
    return window.localStorage.getItem("afh_weight_unit") === "lb" ? "lb" : "kg";
  });
  const [weightKgInput, setWeightKgInput] = useState(() => (user?.weight ? String(user.weight) : ""));
  const [weightNotesInput, setWeightNotesInput] = useState("");
  const [isEditingGoalWeight, setIsEditingGoalWeight] = useState(false);
  const [goalWeightInput, setGoalWeightInput] = useState(() =>
    user?.targetWeight ? String(user.targetWeight) : ""
  );
  const [isSavingGoalWeight, setIsSavingGoalWeight] = useState(false);

  const [targetsModalMode, setTargetsModalMode] = useState<"manual" | "guided">("manual");
  const [guidedStep, setGuidedStep] = useState<1 | 2 | 3>(1);
  const [guidedForm, setGuidedForm] = useState<{
    goal: NutritionGoalKey;
    pace: NutritionPaceKey;
    weightInput: string;
    heightCm: string;
    age: string;
    gender: string;
    activityLevel: ActivityLevelKey;
  }>(() => ({
    goal: user?.nutritionProfile?.goal || "maintain",
    pace: (user?.goalPace as NutritionPaceKey) || "steady",
    weightInput: user?.weight ? String(user.weight) : "",
    heightCm: user?.height ? String(user.height) : "",
    age: user?.age ? String(user.age) : "",
    gender: user?.gender || "Male",
    activityLevel: resolveActivityKey(user?.activityLevel) || "moderate"
  }));

  const formatWeightValue = useCallback(
    (kg: number | undefined | null): string => {
      if (typeof kg !== "number" || !Number.isFinite(kg) || kg <= 0) return "—";
      const val = weightUnit === "lb" ? kgToLbs(kg) : Math.round(kg * 10) / 10;
      return `${val} ${weightUnit}`;
    },
    [weightUnit]
  );

  const switchWeightUnit = useCallback(
    (nextUnit: "kg" | "lb") => {
      if (nextUnit === weightUnit) return;
      const convert = (raw: string) => {
        const n = Number(raw);
        if (!raw.trim() || !Number.isFinite(n) || n <= 0) return raw;
        return String(nextUnit === "lb" ? kgToLbs(n) : lbsToKg(n));
      };
      setWeightKgInput((prev) => convert(prev));
      setGoalWeightInput((prev) => convert(prev));
      setGuidedForm((prev) => ({ ...prev, weightInput: convert(prev.weightInput) }));
      setWeightUnit(nextUnit);
      if (typeof window !== "undefined") {
        window.localStorage.setItem("afh_weight_unit", nextUnit);
      }
    },
    [weightUnit]
  );

  const openTargetsModal = useCallback(
    (preferredMode?: "manual" | "guided") => {
      const currentWeightVal = user?.weight
        ? String(weightUnit === "lb" ? kgToLbs(user.weight) : user.weight)
        : "";
      setGuidedForm({
        goal: user?.nutritionProfile?.goal || "maintain",
        pace: (user?.goalPace as NutritionPaceKey) || "steady",
        weightInput: currentWeightVal,
        heightCm: user?.height ? String(user.height) : "",
        age: user?.age ? String(user.age) : "",
        gender: user?.gender || "Male",
        activityLevel: resolveActivityKey(user?.activityLevel) || "moderate"
      });
      setGuidedStep(1);
      setTargetsModalMode(
        preferredMode || (user?.weight && user?.height && user?.age ? "manual" : "guided")
      );
      setShowTargetsModal(true);
    },
    [user, weightUnit]
  );

  // Derived strict targets: never fabricate placeholder targets when user biometric profile is incomplete
  const strictTargets = useMemo(() => calculateNutritionTargets(user), [user]);
  const hasCompleteProfile =
    strictTargets !== null || Boolean(user?.nutritionProfile && user.nutritionProfile.calorieTarget > 0);

  const activeProfile: NutritionProfile = useMemo(() => {
    if (user?.nutritionProfile && user.nutritionProfile.calorieTarget > 0) {
      return user.nutritionProfile;
    }
    if (strictTargets) {
      return strictTargets;
    }
    return recalculateNutritionProfileForUser(user || {});
  }, [user, strictTargets]);

  const [targetForm, setTargetForm] = useState<{
    goal: NutritionGoalKey;
    calorieTarget: string;
    proteinTargetG: string;
    carbsTargetG: string;
    fatTargetG: string;
    waterTargetGlasses: string;
  }>(() => ({
    goal: activeProfile.goal,
    calorieTarget: String(activeProfile.calorieTarget),
    proteinTargetG: String(activeProfile.proteinTargetG),
    carbsTargetG: String(activeProfile.carbsTargetG),
    fatTargetG: String(activeProfile.fatTargetG),
    waterTargetGlasses: String(activeProfile.waterTargetGlasses)
  }));

  useEffect(() => {
    setTargetForm({
      goal: activeProfile.goal,
      calorieTarget: String(activeProfile.calorieTarget),
      proteinTargetG: String(activeProfile.proteinTargetG),
      carbsTargetG: String(activeProfile.carbsTargetG),
      fatTargetG: String(activeProfile.fatTargetG),
      waterTargetGlasses: String(activeProfile.waterTargetGlasses)
    });
  }, [activeProfile]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 3500);
  }, []);

  // Load 45 days of entries so Home, Streak, and Charts stay fast & warm
  const refreshRangeEntries = useCallback(async () => {
    setIsLoadingEntries(true);
    const start = addDaysToDateKey(chartsWeekStart, -28);
    const end = addDaysToDateKey(todayKey, 7);
    const res = await loadNutritionEntriesRange(uid, start, end, 250);
    setRangeEntries(res.entries);
    if (res.syncWarning) setSyncWarning(res.syncWarning);
    setIsLoadingEntries(false);
  }, [uid, chartsWeekStart, todayKey]);

  useEffect(() => {
    void refreshRangeEntries();
  }, [refreshRangeEntries]);

  const loadDiaryFirstPage = useCallback(async () => {
    setIsLoadingDiary(true);
    const res = await loadNutritionDiaryPage(uid, 10, null);
    setDiaryEntries(res.entries);
    setDiaryCursor(res.lastDoc);
    setDiaryHasMore(res.hasMore);
    if (res.syncWarning) setSyncWarning(res.syncWarning);
    setIsLoadingDiary(false);
  }, [uid]);

  useEffect(() => {
    if (subTab === "diary") {
      void loadDiaryFirstPage();
    }
  }, [subTab, loadDiaryFirstPage]);

  const handleLoadMoreDiary = async () => {
    if (!diaryHasMore || isLoadingDiary) return;
    setIsLoadingDiary(true);
    const res = await loadNutritionDiaryPage(uid, 10, diaryCursor);
    setDiaryEntries((prev) => {
      const map = new Map(prev.map((e) => [e.id, e]));
      res.entries.forEach((e) => map.set(e.id, e));
      return Array.from(map.values());
    });
    setDiaryCursor(res.lastDoc);
    setDiaryHasMore(res.hasMore);
    setIsLoadingDiary(false);
  };

  // Day entries & aggregates
  const dayEntries = useMemo(
    () => rangeEntries.filter((e) => e.date === selectedDate),
    [rangeEntries, selectedDate]
  );

  const dayTotals = useMemo(() => {
    let foodCalories = 0;
    let proteinG = 0;
    let carbsG = 0;
    let fatG = 0;
    let activeCalories = 0;
    let waterGlasses = 0;
    let latestWeight: NutritionEntry | null = null;
    const foodsBySlot: Record<MealSlot, NutritionEntry[]> = {
      Breakfast: [],
      Lunch: [],
      Dinner: [],
      Snack: []
    };
    const exercises: NutritionEntry[] = [];

    for (const e of dayEntries) {
      if (e.type === "food") {
        foodCalories += Number(e.calories) || 0;
        proteinG += Number(e.proteinG) || 0;
        carbsG += Number(e.carbsG) || 0;
        fatG += Number(e.fatG) || 0;
        const slot = MEAL_SLOTS.includes(e.mealSlot as MealSlot)
          ? (e.mealSlot as MealSlot)
          : "Snack";
        foodsBySlot[slot].push(e);
      } else if (e.type === "exercise") {
        activeCalories += Number(e.calories) || 0;
        exercises.push(e);
      } else if (e.type === "water") {
        waterGlasses += Number(e.waterGlasses) || 0;
      } else if (e.type === "weight") {
        if (!latestWeight || (e.createdAt || "") > (latestWeight.createdAt || "")) {
          latestWeight = e;
        }
      }
    }

    const netCalories = deductActive ? Math.max(0, foodCalories - activeCalories) : foodCalories;
    const effectiveGoal = deductActive
      ? activeProfile.calorieTarget + activeCalories
      : activeProfile.calorieTarget;
    const remainingCalories = Math.max(0, activeProfile.calorieTarget - netCalories);

    return {
      foodCalories,
      proteinG,
      carbsG,
      fatG,
      activeCalories,
      waterGlasses: Math.max(0, waterGlasses),
      latestWeight,
      foodsBySlot,
      exercises,
      netCalories,
      effectiveGoal,
      remainingCalories
    };
  }, [dayEntries, deductActive, activeProfile.calorieTarget]);

  const { isWorkoutDayToday, todayWorkoutTitle } = useMemo(() => {
    const activeProg = activeProgramId ? programProgress?.[activeProgramId] : undefined;
    const trainedToday = (activityLogs || []).some(
      (log) => extractLocalDateKey(log?.date, userTimeZone) === todayKey
    ) || dayTotals.exercises.length > 0;
    const activeProgName = activeProg?.programTitle || "";
    const weekdayName = getNowTimeContext(userTimeZone).dayName.toLowerCase();
    const restDayNames = Array.isArray((user as any)?.restDays)
      ? (user as any).restDays.map((d: any) => String(d).toLowerCase())
      : [];
    const scheduledRest = restDayNames.some((d: string) => weekdayName.startsWith(d.slice(0, 3)));
    const isRest = scheduledRest && !trainedToday;
    return {
      isWorkoutDayToday: !isRest,
      todayWorkoutTitle: isRest
        ? "Rest & Recovery Day"
        : activeProgName || (dayTotals.exercises[0]?.exerciseName || "Scheduled Training Day"),
    };
  }, [activityLogs, activeProgramId, programProgress, dayTotals.exercises, user, userTimeZone, todayKey]);

  const streakDays = useMemo(
    () =>
      getUnifiedDailySnapshot({
        user,
        activityLogs: activityLogs || [],
        weightLogs: weightLogs || [],
        nutritionEntries: rangeEntries
      }).streakDays,
    [user, activityLogs, weightLogs, rangeEntries]
  );

  // 7-Day Week strip for Home
  const homeWeekDates = useMemo(() => {
    const mon = getWeekStartMonday(selectedDate);
    return Array.from({ length: 7 }, (_, i) => addDaysToDateKey(mon, i));
  }, [selectedDate]);

  const loggedDateSet = useMemo(() => {
    const s = new Set<string>();
    rangeEntries.forEach((e) => {
      if (e.type === "food" || e.type === "water" || e.type === "exercise") s.add(e.date);
    });
    return s;
  }, [rangeEntries]);

  // Rear Camera Management (strictly hides floating chat edge tab via setCameraActive)
  const stopMealCameraStream = useCallback(() => {
    if (mealStreamRef.current) {
      mealStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      mealStreamRef.current = null;
    }
    if (mealVideoRef.current) {
      mealVideoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    setCameraActive(showFoodCameraFlow);
    if (!showFoodCameraFlow) {
      stopMealCameraStream();
      return () => setCameraActive(false);
    }
    if (capturedPhoto || mealDraft) {
      stopMealCameraStream();
      return () => setCameraActive(false);
    }

    let cancelled = false;
    const startRearCam = async () => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setCameraStreamError("Live camera unavailable here. Choose or snap a photo below.");
        return;
      }
      setIsStartingMealCam(true);
      setCameraStreamError("");
      stopMealCameraStream();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        mealStreamRef.current = stream;
        if (mealVideoRef.current) {
          mealVideoRef.current.srcObject = stream;
          await mealVideoRef.current.play().catch(() => {});
        }
      } catch (err: any) {
        if (!cancelled) {
          setCameraStreamError(
            "Camera unavailable. Tap Choose Photo to continue."
          );
        }
      } finally {
        if (!cancelled) setIsStartingMealCam(false);
      }
    };

    void startRearCam();
    return () => {
      cancelled = true;
      stopMealCameraStream();
      setCameraActive(false);
    };
  }, [showFoodCameraFlow, capturedPhoto, mealDraft, stopMealCameraStream]);

  const openFoodCamera = (slot: MealSlot = "Lunch") => {
    setShowAddMenu(false);
    setCameraDefaultSlot(slot);
    setMealSlotInput(slot);
    setCapturedPhoto(null);
    setMealDraft(null);
    setMealNotesInput("");
    setMealAnalyzeNotice("");
    setCameraStreamError("");
    setShowFoodCameraFlow(true);
  };

  const handleCaptureVideoMeal = async () => {
    const vid = mealVideoRef.current;
    if (!vid || vid.videoWidth <= 0) return;
    try {
      const resized = await resizeImageToJpegBase64(vid, 720, 150 * 1024);
      stopMealCameraStream();
      setCapturedPhoto({
        dataUrl: resized.dataUrl,
        base64: resized.base64,
        byteLength: resized.byteLength
      });
    } catch (err: any) {
      setCameraStreamError(err?.message || "Could not capture meal photo.");
    }
  };

  const handleMealFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const resized = await resizeImageToJpegBase64(file, 720, 150 * 1024);
      stopMealCameraStream();
      setCameraStreamError("");
      setCapturedPhoto({
        dataUrl: resized.dataUrl,
        base64: resized.base64,
        byteLength: resized.byteLength
      });
    } catch (err: any) {
      setCameraStreamError(err?.message || "Failed to process selected meal image.");
    }
  };

  const handleAnalyzeAndPrepareSave = async () => {
    setIsAnalyzingMeal(true);
    setMealAnalyzeNotice("");

    const res = await analyzeMealPhotoWithServer({
      imageBase64: capturedPhoto?.base64 || "",
      notes: mealNotesInput.trim()
    });

    if (res.ok && res.result) {
      setMealDraft({
        mealName: res.result.mealName || "Logged Meal",
        ingredientsText: (res.result.ingredients || []).join(", "),
        calories: res.result.calories || 0,
        proteinG: res.result.proteinG || 0,
        carbsG: res.result.carbsG || 0,
        fatG: res.result.fatG || 0,
        fiberG: res.result.fiberG || 0,
        confidence: res.result.confidence
      });
    } else {
      setMealAnalyzeNotice(
        res.error || "Manual mode: verify meal name and enter calories & macros below."
      );
      setMealDraft({
        mealName: mealNotesInput.trim().slice(0, 60) || `${mealSlotInput} Meal`,
        ingredientsText: "",
        calories: 450,
        proteinG: 28,
        carbsG: 45,
        fatG: 14,
        fiberG: 6
      });
    }
    setIsAnalyzingMeal(false);
  };

  const handleConfirmSaveMeal = async () => {
    if (!mealDraft) return;
    setIsSavingEntry(true);
    const ingredients = mealDraft.ingredientsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 15);

    const saved = await saveNutritionEntry(uid, {
      type: "food",
      date: selectedDate,
      mealSlot: mealSlotInput,
      mealName: mealDraft.mealName.trim() || `${mealSlotInput} Meal`,
      ingredients,
      calories: Math.max(0, Math.round(Number(mealDraft.calories) || 0)),
      proteinG: Math.max(0, Math.round(Number(mealDraft.proteinG) || 0)),
      carbsG: Math.max(0, Math.round(Number(mealDraft.carbsG) || 0)),
      fatG: Math.max(0, Math.round(Number(mealDraft.fatG) || 0)),
      fiberG: Math.max(0, Math.round(Number(mealDraft.fiberG) || 0)),
      photoDataUrl: capturedPhoto?.dataUrl,
      confidence: mealDraft.confidence,
      notes: mealNotesInput.trim() || undefined
    });

    setRangeEntries((prev) => [saved.entry, ...prev]);
    if (subTab === "diary") {
      setDiaryEntries((prev) => [saved.entry, ...prev]);
    }
    dispatchDailyProgressUpdated();
    setIsSavingEntry(false);
    setShowFoodCameraFlow(false);
    setCapturedPhoto(null);
    setMealDraft(null);
    showToast(`Saved "${saved.entry.mealName}" (${saved.entry.calories} kcal)`);
  };

  const handleAdjustWater = async (deltaGlasses: number) => {
    if (deltaGlasses < 0 && dayTotals.waterGlasses <= 0) return;
    const saved = await saveNutritionEntry(uid, {
      type: "water",
      date: selectedDate,
      waterGlasses: deltaGlasses,
      waterMl: deltaGlasses * 250
    });
    setRangeEntries((prev) => [saved.entry, ...prev]);
    if (selectedDate === todayKey && updateWaterIntake) {
      await updateWaterIntake(deltaGlasses * 250).catch(() => {});
    }
    dispatchDailyProgressUpdated();
    showToast(deltaGlasses > 0 ? `+${deltaGlasses * 250} ml water logged` : "Removed 250 ml glass");
  };

  const handleSaveExercise = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingEntry(true);
    const cal = Math.max(0, Math.round(Number(exerciseCaloriesInput) || 0));
    const dur = Math.max(0, Math.round(Number(exerciseDurationInput) || 0));
    const saved = await saveNutritionEntry(uid, {
      type: "exercise",
      date: selectedDate,
      exerciseName: exerciseNameInput.trim() || "Training Session",
      calories: cal,
      durationMin: dur,
      notes: exerciseNotesInput.trim() || undefined
    });
    setRangeEntries((prev) => [saved.entry, ...prev]);
    dispatchDailyProgressUpdated();
    setIsSavingEntry(false);
    setShowExerciseModal(false);
    setExerciseNameInput("");
    setExerciseNotesInput("");
    showToast(`Logged ${cal} kcal active burn`);
  };

  const handleSaveWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawNum = Number(weightKgInput) || 0;
    const w = weightUnit === "lb" ? lbsToKg(rawNum) : Math.round(rawNum * 10) / 10;
    if (w < 30 || w > 250) {
      showToast(
        weightUnit === "lb"
          ? "Enter a valid weight between 66 and 551 lb"
          : "Enter a valid weight between 30 and 250 kg"
      );
      return;
    }
    setIsSavingEntry(true);
    const saved = await saveNutritionEntry(uid, {
      type: "weight",
      date: selectedDate,
      weightKg: w,
      notes: weightNotesInput.trim() || undefined
    });
    setRangeEntries((prev) => [saved.entry, ...prev]);
    if (updateProfileDetails && user) {
      await updateProfileDetails({ weight: w }).catch(() => {});
    }
    if (addWeightLogAction && user) {
      await addWeightLogAction(w).catch(() => {});
    }
    dispatchDailyProgressUpdated();
    setIsSavingEntry(false);
    setShowWeightModal(false);
    setWeightNotesInput("");
    showToast(`Weight updated to ${formatWeightValue(w)} & targets recalibrated`);
  };

  const handleSaveGoalWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawNum = Number(goalWeightInput) || 0;
    const targetKg = weightUnit === "lb" ? lbsToKg(rawNum) : Math.round(rawNum * 10) / 10;
    if (targetKg < 30 || targetKg > 250) {
      showToast(
        weightUnit === "lb"
          ? "Enter a goal weight between 66 and 551 lb"
          : "Enter a goal weight between 30 and 250 kg"
      );
      return;
    }
    setIsSavingGoalWeight(true);
    if (updateProfileDetails && user) {
      await updateProfileDetails({ targetWeight: targetKg }).catch(() => {});
    }
    setIsSavingGoalWeight(false);
    setIsEditingGoalWeight(false);
    showToast(`Goal weight set to ${formatWeightValue(targetKg)}`);
  };

  const guidedPreviewTargets = useMemo(() => {
    const rawW = Number(guidedForm.weightInput);
    const weightKg = Number.isFinite(rawW) && rawW > 0 ? (weightUnit === "lb" ? lbsToKg(rawW) : rawW) : NaN;
    const heightCm = Number(guidedForm.heightCm);
    const age = Number(guidedForm.age);
    return calculateNutritionTargets({
      weightKg,
      heightCm,
      age,
      gender: guidedForm.gender,
      activityLevel: guidedForm.activityLevel,
      goal: guidedForm.goal,
      pace: guidedForm.pace,
      stapleFoods: activeProfile.stapleFoods,
      mealsPerDay: activeProfile.mealsPerDay
    });
  }, [guidedForm, weightUnit, activeProfile.stapleFoods, activeProfile.mealsPerDay]);

  const handleSaveGuidedTargets = async () => {
    if (!guidedPreviewTargets) {
      showToast("Please complete weight, height, and age to calculate your targets.");
      return;
    }
    const rawW = Number(guidedForm.weightInput);
    const weightKg = Math.round((weightUnit === "lb" ? lbsToKg(rawW) : rawW) * 10) / 10;
    const heightCm = Math.round(Number(guidedForm.heightCm));
    const age = Math.floor(Number(guidedForm.age));

    const nextProfile: NutritionProfile = {
      goal: guidedPreviewTargets.goal,
      calorieTarget: guidedPreviewTargets.calorieTarget,
      proteinTargetG: guidedPreviewTargets.proteinTargetG,
      carbsTargetG: guidedPreviewTargets.carbsTargetG,
      fatTargetG: guidedPreviewTargets.fatTargetG,
      waterTargetMl: guidedPreviewTargets.waterTargetMl,
      waterTargetGlasses: guidedPreviewTargets.waterTargetGlasses,
      stapleFoods: activeProfile.stapleFoods || [],
      mealsPerDay: activeProfile.mealsPerDay || 3,
      bmr: guidedPreviewTargets.bmr,
      tdee: guidedPreviewTargets.tdee,
      pace: guidedForm.pace,
      updatedAt: new Date().toISOString()
    };

    let profileSyncFailed = false;
    if (user && updateProfileDetails) {
      await updateProfileDetails({
        weight: weightKg,
        height: heightCm,
        age,
        gender: guidedForm.gender,
        activityLevel: guidedForm.activityLevel,
        goalPace: guidedForm.pace,
        nutritionProfile: nextProfile
      }).catch(() => {
        profileSyncFailed = true;
      });
    }
    const saveRes = await saveNutritionEntry(uid, {
      type: "targets",
      date: todayKey,
      goal: nextProfile.goal,
      calorieTarget: nextProfile.calorieTarget,
      proteinTargetG: nextProfile.proteinTargetG,
      carbsTargetG: nextProfile.carbsTargetG,
      fatTargetG: nextProfile.fatTargetG,
      waterTargetGlasses: nextProfile.waterTargetGlasses
    });
    setShowTargetsModal(false);
    if (!saveRes.synced && saveRes.error) {
      showToast(saveRes.error);
    } else if (profileSyncFailed) {
      showToast("Targets saved locally; profile sync will retry when online.");
    } else {
      showToast("Guided nutrition targets saved");
    }
  };

  const handleExportNutritionCsv = () => {
    if (rangeEntries.length === 0) {
      showToast("No nutrition data to export yet");
      return;
    }
    const csvEscape = (v: unknown) => {
      const s = String(v ?? "");
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = [
      "date",
      "type",
      "meal_slot",
      "name",
      "calories",
      "protein_g",
      "carbs_g",
      "fat_g",
      "water_ml",
      "weight_kg",
      "notes"
    ];
    const sorted = [...rangeEntries].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const rows = sorted.map((e) =>
      [
        e.date,
        e.type,
        e.mealSlot || "",
        e.mealName || e.exerciseName || "",
        e.calories ?? "",
        e.proteinG ?? "",
        e.carbsG ?? "",
        e.fatG ?? "",
        e.waterMl ?? "",
        e.weightKg ?? "",
        e.notes || ""
      ]
        .map(csvEscape)
        .join(",")
    );
    const csv = [header.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `alexfitnesshub-nutrition-${chartsWeekStart}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(`Exported ${sorted.length} nutrition entries (CSV)`);
  };

  const handleSaveTargets = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextProfile: NutritionProfile = {
      ...activeProfile,
      goal: targetForm.goal,
      calorieTarget: Math.max(1000, Math.min(8000, Math.round(Number(targetForm.calorieTarget) || 2000))),
      proteinTargetG: Math.max(30, Math.min(500, Math.round(Number(targetForm.proteinTargetG) || 120))),
      carbsTargetG: Math.max(30, Math.min(800, Math.round(Number(targetForm.carbsTargetG) || 200))),
      fatTargetG: Math.max(20, Math.min(300, Math.round(Number(targetForm.fatTargetG) || 60))),
      waterTargetGlasses: Math.max(4, Math.min(24, Math.round(Number(targetForm.waterTargetGlasses) || 8))),
      waterTargetMl: Math.max(4, Math.min(24, Math.round(Number(targetForm.waterTargetGlasses) || 8))) * 250,
      updatedAt: new Date().toISOString()
    };

    let profileSyncFailed = false;
    if (user && updateProfileDetails) {
      await updateProfileDetails({ nutritionProfile: nextProfile }).catch(() => {
        profileSyncFailed = true;
      });
    }
    const saveRes = await saveNutritionEntry(uid, {
      type: "targets",
      date: todayKey,
      goal: nextProfile.goal,
      calorieTarget: nextProfile.calorieTarget,
      proteinTargetG: nextProfile.proteinTargetG,
      carbsTargetG: nextProfile.carbsTargetG,
      fatTargetG: nextProfile.fatTargetG,
      waterTargetGlasses: nextProfile.waterTargetGlasses
    });
    setShowTargetsModal(false);
    if (!saveRes.synced && saveRes.error) {
      showToast(saveRes.error);
    } else if (profileSyncFailed) {
      showToast("Targets saved locally; profile sync will retry when online.");
    } else {
      showToast("Daily nutrition targets updated");
    }
  };

  const handleUpdateEditedEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry) return;
    setIsSavingEntry(true);
    const res = await updateNutritionEntry(uid, editingEntry);
    setRangeEntries((prev) => prev.map((item) => (item.id === res.entry.id ? res.entry : item)));
    setDiaryEntries((prev) => prev.map((item) => (item.id === res.entry.id ? res.entry : item)));
    dispatchDailyProgressUpdated();
    setIsSavingEntry(false);
    setEditingEntry(null);
    showToast("Entry updated");
  };

  const handleDeleteEntry = async (entryId: string) => {
    await deleteNutritionEntry(uid, entryId);
    setRangeEntries((prev) => prev.filter((item) => item.id !== entryId));
    setDiaryEntries((prev) => prev.filter((item) => item.id !== entryId));
    dispatchDailyProgressUpdated();
    if (editingEntry?.id === entryId) setEditingEntry(null);
    showToast("Entry removed");
  };

  const handleAddMealAgain = async (entry: NutritionEntry) => {
    const targetSlot = (entry.mealSlot as MealSlot) || "Lunch";
    const saved = await saveNutritionEntry(uid, {
      type: "food",
      date: todayKey,
      mealSlot: targetSlot,
      mealName: entry.mealName || `${targetSlot} Meal`,
      ingredients: entry.ingredients,
      calories: Math.max(0, Math.round(Number(entry.calories) || 0)),
      proteinG: Math.max(0, Math.round(Number(entry.proteinG) || 0)),
      carbsG: Math.max(0, Math.round(Number(entry.carbsG) || 0)),
      fatG: Math.max(0, Math.round(Number(entry.fatG) || 0)),
      fiberG: Math.max(0, Math.round(Number(entry.fiberG) || 0)),
      notes: entry.notes,
    });
    setRangeEntries((prev) => [saved.entry, ...prev]);
    if (subTab === "diary") {
      setDiaryEntries((prev) => [saved.entry, ...prev]);
    }
    dispatchDailyProgressUpdated();
    showToast(`Added "${saved.entry.mealName}" again to today`);
  };

  const handleSaveDishFromEntry = async (entry: NutritionEntry) => {
    const saved = await saveDishRecord(uid, {
      name: entry.mealName || `${entry.mealSlot || "Saved"} Meal`,
      mealSlot: (entry.mealSlot as MealSlot) || "Lunch",
      calories: entry.calories || 0,
      proteinG: entry.proteinG || 0,
      carbsG: entry.carbsG || 0,
      fatG: entry.fatG || 0,
    });
    setSavedDishes((prev) => [saved, ...prev.filter((d) => d.id !== saved.id)]);
    showToast(`Saved "${saved.name}" to your dishes`);
  };

  const handleLogSavedDish = async (dish: SavedDishRecord) => {
    const saved = await saveNutritionEntry(uid, {
      type: "food",
      date: selectedDate || todayKey,
      mealSlot: dish.mealSlot || "Lunch",
      mealName: dish.name,
      calories: dish.calories,
      proteinG: dish.proteinG,
      carbsG: dish.carbsG,
      fatG: dish.fatG,
    });
    setRangeEntries((prev) => [saved.entry, ...prev]);
    if (subTab === "diary") {
      setDiaryEntries((prev) => [saved.entry, ...prev]);
    }
    dispatchDailyProgressUpdated();
    showToast(`Logged "${dish.name}"`);
  };

  const handleLogLocalNairaMeal = async (meal: LocalNairaMeal) => {
    const priceLabel = formatNaira(meal.priceNaira);
    const saved = await saveNutritionEntry(uid, {
      type: "food",
      date: selectedDate || todayKey,
      mealSlot: meal.defaultSlot,
      mealName: `${meal.name} (${priceLabel})`,
      calories: meal.calories,
      proteinG: meal.proteinG,
      carbsG: meal.carbsG,
      fatG: meal.fatG,
      notes: `Local food · ${meal.serving} · ${priceLabel}`,
    });
    setRangeEntries((prev) => [saved.entry, ...prev]);
    if (subTab === "diary") {
      setDiaryEntries((prev) => [saved.entry, ...prev]);
    }
    dispatchDailyProgressUpdated();
    showToast(`Logged ${meal.name} · ${priceLabel}`);
  };

  const handleDeleteSavedDish = async (dishId: string) => {
    await deleteSavedDish(uid, dishId);
    setSavedDishes((prev) => prev.filter((d) => d.id !== dishId));
    showToast("Saved dish removed");
  };

  // Charts weekly summary computation
  const weeklyChartData = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => {
      const dateKey = addDaysToDateKey(chartsWeekStart, i);
      const entries = rangeEntries.filter((e) => e.date === dateKey);
      let proteinG = 0;
      let carbsG = 0;
      let fatG = 0;
      let foodCalories = 0;
      let activeCalories = 0;
      entries.forEach((e) => {
        if (e.type === "food") {
          proteinG += Number(e.proteinG) || 0;
          carbsG += Number(e.carbsG) || 0;
          fatG += Number(e.fatG) || 0;
          foodCalories += Number(e.calories) || 0;
        } else if (e.type === "exercise") {
          activeCalories += Number(e.calories) || 0;
        }
      });

      const netFoodKcal = deductActive ? Math.max(0, foodCalories - activeCalories) : foodCalories;
      const pKcal = proteinG * 4;
      const cKcal = carbsG * 4;
      const fKcal = fatG * 9;
      const macroSum = pKcal + cKcal + fKcal;
      const totalDisplayKcal = macroSum > 0 ? (deductActive ? netFoodKcal : Math.max(foodCalories, macroSum)) : netFoodKcal;

      // Scale segments proportionally if calorie total differs slightly from 4/4/9 sum
      const ratio = macroSum > 0 ? totalDisplayKcal / macroSum : 0;
      return {
        label: WEEKDAY_LABELS[i],
        dateKey,
        hasData: foodCalories > 0,
        totalKcal: Math.round(totalDisplayKcal),
        pKcal: Math.round(pKcal * ratio),
        cKcal: Math.round(cKcal * ratio),
        fKcal: Math.round(fKcal * ratio)
      };
    });

    const loggedDays = days.filter((d) => d.hasData);
    const daysLoggedCount = loggedDays.length;
    const avgKcal =
      daysLoggedCount > 0
        ? Math.round(loggedDays.reduce((acc, d) => acc + d.totalKcal, 0) / daysLoggedCount)
        : 0;
    const avgPKcal =
      daysLoggedCount > 0
        ? Math.round(loggedDays.reduce((acc, d) => acc + d.pKcal, 0) / daysLoggedCount)
        : 0;
    const avgCKcal =
      daysLoggedCount > 0
        ? Math.round(loggedDays.reduce((acc, d) => acc + d.cKcal, 0) / daysLoggedCount)
        : 0;
    const avgFKcal =
      daysLoggedCount > 0
        ? Math.round(loggedDays.reduce((acc, d) => acc + d.fKcal, 0) / daysLoggedCount)
        : 0;

    const maxScale = Math.max(
      activeProfile.calorieTarget * 1.15,
      ...days.map((d) => d.totalKcal),
      avgKcal,
      1500
    );

    const weekEnd = addDaysToDateKey(chartsWeekStart, 6);
    const startLabel = new Date(chartsWeekStart + "T12:00:00").toLocaleDateString(undefined, {
      month: "short",
      day: "numeric"
    });
    const endLabel = new Date(weekEnd + "T12:00:00").toLocaleDateString(undefined, {
      month: "short",
      day: "numeric"
    });

    return {
      days,
      daysLoggedCount,
      avgKcal,
      avgPKcal,
      avgCKcal,
      avgFKcal,
      maxScale,
      rangeLabel: `${startLabel} – ${endLabel}`
    };
  }, [chartsWeekStart, rangeEntries, deductActive, activeProfile.calorieTarget]);

  // Grouped diary entries by date (water stays counted in water total, hidden from diary list)
  const groupedDiary = useMemo(() => {
    const map = new Map<string, NutritionEntry[]>();
    diaryEntries
      .filter((e) => e.type !== "targets" && e.type !== "water")
      .forEach((e) => {
        const list = map.get(e.date) || [];
        list.push(e);
        map.set(e.date, list);
      });
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [diaryEntries]);

  // =========================================================================
  // PRESERVED LEGACY NUTRITION CALCULATORS & AFRICAN/INTL MEAL PLANNER SUITE
  // =========================================================================
  const [activeCategory, setActiveCategory] = useState<"Breakfast" | "Lunch" | "Dinner" | "Snack">("Breakfast");
  const [selectedMeals, setSelectedMeals] = useState<Record<string, SeedMeal>>({});
  const [analyzerText, setAnalyzerText] = useState("");
  const [analyzerImage, setAnalyzerImage] = useState<{ data: string; mimeType: string } | null>(null);
  const [analyzerImageName, setAnalyzerImageName] = useState("");
  const [isAnalyzingLegacy, setIsAnalyzingLegacy] = useState(false);
  const [analyzerResult, setAnalyzerResult] = useState<any | null>(null);
  const [analyzerError, setAnalyzerError] = useState("");
  const [showLegacyCameraModal, setShowLegacyCameraModal] = useState(false);
  const [selectedGoal, setSelectedGoal] = useState<"loss fat" | "gain muscles" | "build muscles">("loss fat");
  const [isGeneratingPlan, setIsGeneratingPlan] = useState(false);
  const [generatedPlanText, setGeneratedPlanText] = useState<string | null>(null);
  const [plannerError, setPlannerError] = useState("");

  const mealDatabase: SeedMeal[] = useMemo(
    () => [
      {
        name: "High-Protein Oatmeal & Sliced Banana",
        type: "Breakfast",
        calories: 390,
        protein: 24,
        carbs: 58,
        fat: 6,
        fiber: 9,
        sugar: 12,
        serving: "1 Bowl",
        ingredients: ["1 cup Rolled Oats", "1 scoop Whey Isolate or Pea Protein", "1/2 medium Banana", "1 tbsp Chia seeds"]
      },
      {
        name: "Akara (Bean Cakes) & Egg White Scramble",
        type: "Breakfast",
        calories: 420,
        protein: 28,
        carbs: 40,
        fat: 12,
        fiber: 8,
        sugar: 3,
        serving: "3 pieces of Akara + 3 scrambled whites",
        ingredients: ["Ewa Oloyin (Honey beans) pureed", "3 large Egg whites + 1 whole egg", "Minced habaneros & onions", "1 tsp Light vegetable oil"]
      },
      {
        name: "Steamed Moi Moi & Custard Fit",
        type: "Breakfast",
        calories: 360,
        protein: 20,
        carbs: 48,
        fat: 7,
        fiber: 6,
        sugar: 4,
        serving: "1 large Leaf wrap of Moi Moi + light custard cup",
        ingredients: ["Beans hull removed", "Ground bell peppers", "1 boiled egg inside wrap", "Steamed leaves anchor"]
      },
      {
        name: "Jollof Rice with Charbroiled Chicken Breast",
        type: "Lunch",
        calories: 630,
        protein: 48,
        carbs: 72,
        fat: 14,
        fiber: 4,
        sugar: 5,
        serving: "250g Jollof Rice + 180g skinless Chicken Breast",
        ingredients: ["Basmati Parboiled Rice", "Blended Tomatoes, Red Tatashe, and onions", "Grilled chicken breast with garlic rub", "Baked sweet plantain slices (2 pcs)"]
      },
      {
        name: "Masan Gida Brown Rice & Grilled Tilapia",
        type: "Lunch",
        calories: 540,
        protein: 42,
        carbs: 64,
        fat: 10,
        fiber: 7,
        sugar: 2,
        serving: "200g Brown rice + 150g Fresh Tilapia fillet",
        ingredients: ["Whole grain brown local rice", "Lime-infused Tilapia fish baked", "Steamed spinach leaves with red onions"]
      },
      {
        name: "Honey Sweet Potatoes & Ground Turkey",
        type: "Lunch",
        calories: 580,
        protein: 40,
        carbs: 68,
        fat: 12,
        fiber: 8,
        sugar: 9,
        serving: "250g Roasted Sweet Potato cuboids + 150g Turkey",
        ingredients: ["Organic local sweet potatoes", "93% Lean ground Turkey stir-fry", "Bell pepper garnishing"]
      },
      {
        name: "Egusi Soup with Oat swallow & Grilled Catfish",
        type: "Dinner",
        calories: 680,
        protein: 45,
        carbs: 55,
        fat: 22,
        fiber: 9,
        sugar: 3,
        serving: "1 cup Egusi + 1 medium ball Oat swallow + catfish slice",
        ingredients: ["Melon seeds grounded", "Fresh fluted pumpkin greens", "Finely blended oat grain wrap", "Oven baked wild catfish"]
      },
      {
        name: "Efo Riro (Rich Spinach Salad) & Baked Salmon",
        type: "Dinner",
        calories: 510,
        protein: 44,
        carbs: 22,
        fat: 24,
        fiber: 5,
        sugar: 2,
        serving: "1.5 cups Efo Riro + 150g Pink Salmon flake",
        ingredients: ["Shoko or Tete wild spinach", "Iru (locust beans) aromatic", "Wild pink salmon baked under thyme and lemon", "Crayfish stock infusion"]
      },
      {
        name: "Yam Porridge with Peppered Meat cubes",
        type: "Dinner",
        calories: 610,
        protein: 38,
        carbs: 78,
        fat: 13,
        fiber: 7,
        sugar: 4,
        serving: "200g Yam porridge + 3 Peppered Beef chunks",
        ingredients: ["Puna white yam", "Palm oil seasoning reduction (1 tsp)", "Lean beef cubes pressure-cooked", "Green leaves garnish"]
      },
      {
        name: "Garden Eggs & Peanut Butter Paste",
        type: "Snack",
        calories: 220,
        protein: 8,
        carbs: 18,
        fat: 14,
        fiber: 5,
        sugar: 6,
        serving: "2 native white garden eggs + 1.5 tbsp peanut spread",
        ingredients: ["Raw garden eggs", "Salt-free organic peanut butter paste"]
      },
      {
        name: "Plantain Chips & Roasted Cashews",
        type: "Snack",
        calories: 290,
        protein: 6,
        carbs: 32,
        fat: 16,
        fiber: 3,
        sugar: 8,
        serving: "1 Cup",
        ingredients: ["Air-baked unripe green plantain chips", "Unsalted roasted cashew cores"]
      },
      {
        name: "Whey Shake & Handful of Pawpaw (Papaya) cubes",
        type: "Snack",
        calories: 240,
        protein: 26,
        carbs: 28,
        fat: 2,
        fiber: 4,
        sugar: 15,
        serving: "1 Shaker",
        ingredients: ["1 scoop Vanilla whey isolate", "Water or unsweetened almond milk", "100g Fresh Pawpaw wedges"]
      }
    ],
    []
  );

  const filteredLegacyMeals = useMemo(
    () => mealDatabase.filter((m) => m.type === activeCategory),
    [mealDatabase, activeCategory]
  );

  const legacyTotals = useMemo(() => {
    const vals = Object.values(selectedMeals) as SeedMeal[];
    return {
      calories: vals.reduce((a, m) => a + m.calories, 0),
      protein: vals.reduce((a, m) => a + m.protein, 0),
      carbs: vals.reduce((a, m) => a + m.carbs, 0),
      fat: vals.reduce((a, m) => a + m.fat, 0)
    };
  }, [selectedMeals]);

  const handleLegacyImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 35_000_000) {
      setAnalyzerError("Selected food photo exceeds 35MB limit.");
      return;
    }
    setAnalyzerImageName(file.name);
    setAnalyzerError("");
    try {
      const { compressImageFile } = await import("./CameraCaptureModal");
      const processed = await compressImageFile(file);
      setAnalyzerImage({ data: processed.base64, mimeType: processed.mimeType });
    } catch {
      setAnalyzerError("Failed to prepare the selected food image.");
    }
  };

  const handleLegacyNativePhoto = async (mode: "camera" | "gallery") => {
    setAnalyzerError("");
    try {
      const captured = await captureNativePhoto(mode, "food_snap");
      if (!captured) return;
      setAnalyzerImageName(captured.fileName);
      setAnalyzerImage({ data: captured.base64, mimeType: captured.mimeType });
    } catch (err: any) {
      setAnalyzerError(err?.message || "Unable to access camera or photos.");
    }
  };

  const handleLegacyAnalyzeFood = async () => {
    if (!analyzerText && !analyzerImage) {
      setAnalyzerError("Please describe your food or upload an image!");
      return;
    }
    setIsAnalyzingLegacy(true);
    setAnalyzerError("");
    setAnalyzerResult(null);
    try {
      const token = auth?.currentUser ? await auth.currentUser.getIdToken() : null;
      const clientTimeContext = buildClientTimeContextPayload(userTimeZone);
      const response = await fetch("/api/gemini/analyze-food", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-User-Timezone": userTimeZone,
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          text: analyzerText,
          image: analyzerImage,
          clientTimeContext
        })
      });
      const data = await response.json().catch(() => ({ success: false }));
      if (!response.ok || !data?.success || !data?.result) {
        throw new Error(data?.error || `Server returned status ${response.status}`);
      }
      const rawResult = data.result;
      const normalizedIngredients: EditableMealIngredient[] =
        Array.isArray(rawResult.ingredients) && rawResult.ingredients.length > 0
          ? rawResult.ingredients
          : [
              {
                name: String(rawResult.foodName || "Meal"),
                portion: String(rawResult.serving || "1 serving"),
                calories: Number(rawResult.calories) || 0,
                proteinG: Number(rawResult.protein) || 0,
                carbsG: Number(rawResult.carbs) || 0,
                fatG: Number(rawResult.fat) || 0,
              },
            ];
      setAnalyzerResult({ ...rawResult, ingredients: normalizedIngredients });
    } catch (err: any) {
      setAnalyzerError(err?.message || "Food Analysis failed.");
    } finally {
      setIsAnalyzingLegacy(false);
    }
  };

  const handleGenerateDailyPlan = async () => {
    setIsGeneratingPlan(true);
    setPlannerError("");
    setGeneratedPlanText(null);
    try {
      const token = auth?.currentUser ? await auth.currentUser.getIdToken() : null;
      const clientTimeContext = buildClientTimeContextPayload(userTimeZone);
      const todayLoggedMeals = dayEntries
        .filter((e) => e.type === "food")
        .map((e) => ({
          mealSlot: e.mealSlot,
          mealName: e.mealName,
          calories: e.calories || 0,
          proteinG: e.proteinG || 0,
          carbsG: e.carbsG || 0,
          fatG: e.fatG || 0,
        }));
      const remainingTargets = {
        calories: Math.max(0, Math.round(activeProfile.calorieTarget - dayTotals.foodCalories)),
        proteinG: Math.max(0, Math.round(activeProfile.proteinTargetG - dayTotals.proteinG)),
        carbsG: Math.max(0, Math.round(activeProfile.carbsTargetG - dayTotals.carbsG)),
        fatG: Math.max(0, Math.round(activeProfile.fatTargetG - dayTotals.fatG)),
      };
      const response = await fetch("/api/gemini/nutrition-planner", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-User-Timezone": userTimeZone,
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          goal: selectedGoal,
          clientTimeContext,
          todayLoggedMeals,
          remainingTargets,
          isWorkoutDay: isWorkoutDayToday,
          workoutTitle: todayWorkoutTitle
        })
      });
      const data = await response.json().catch(() => ({ success: false }));
      if (!response.ok || !data?.success || !data?.text) {
        throw new Error(data?.error || `Server returned status ${response.status}`);
      }
      setGeneratedPlanText(data.text);
    } catch (err: any) {
      setPlannerError(err?.message || "AI Nutrition Planner unavailable.");
    } finally {
      setIsGeneratingPlan(false);
    }
  };

  const handleLogLegacyMealToDiary = async (meal: SeedMeal) => {
    const saved = await saveNutritionEntry(uid, {
      type: "food",
      date: selectedDate,
      mealSlot: meal.type,
      mealName: meal.name,
      ingredients: meal.ingredients.slice(0, 12),
      calories: meal.calories,
      proteinG: meal.protein,
      carbsG: meal.carbs,
      fatG: meal.fat,
      fiberG: meal.fiber
    });
    setRangeEntries((prev) => [saved.entry, ...prev]);
    dispatchDailyProgressUpdated();
    showToast(`Logged "${meal.name}" to ${meal.type}`);
  };

  const isPaidMember = hasPaidAccess(user);

  if (!isPaidMember) {
    return (
      <PremiumPaywall
        title="Unlock Premium Nutrition Hub"
        subtitle="Upgrade to Premium (from ₦6,999/month) for personalized targets, Groq AI daily meal plans, food diary, charts, and nutrition coaching. Cardio Center remains free for everyone."
        badge="Premium Nutrition Hub"
        benefits={[
          "Personal calorie and macro targets from your profile",
          "Groq AI daily meal plans built around your goals and budget",
          "Photo food diary & detailed nutrition charts",
          "Sugar limit & cut-sugar habit tracker",
          "Healthy meals, recipes & barcode scanner",
          "Full access to workouts, challenges & community feed"
        ]}
        disclaimer="Educational guidance, not medical advice."
        onSubscribe={() => redirectToUpgradePricing("Premium Nutrition Hub", setView)}
        onMaybeLater={() => setView("cardio")}
        secondaryAction={{
          label: "Open Free Cardio Center",
          onClick: () => setView("cardio")
        }}
      />
    );
  }

  const nutritionTitle = useMemo(() => {
    switch (subTab) {
      case "diary":
        return "Diary";
      case "charts":
        return "Charts";
      case "more":
        return "More";
      case "recipes":
        return "Find Recipes";
      case "weight":
        return "Weight Tracker";
      case "meals":
        return "Daily Meals";
      case "macros":
        return "Macros";
      case "guide":
        return "Nutrition Guide";
      case "sugar":
        return "Sugar Tracker";
      case "coach":
        return "Nutrition Coach";
      default:
        return "Nutrition";
    }
  }, [subTab]);

  const shellActiveId =
    subTab === "home" || subTab === "diary" || subTab === "charts" ? subTab : "more";

  const isMoreChildTab =
    subTab === "recipes" ||
    subTab === "weight" ||
    subTab === "meals" ||
    subTab === "macros" ||
    subTab === "guide" ||
    subTab === "sugar" ||
    subTab === "coach";

  // Android hardware back closes open Nutrition dialogs first, then steps back through child tabs
  useEffect(() => {
    if (showAddMenu) return registerOverlayBackHandler("nut-add-menu", () => { setShowAddMenu(false); return true; });
    return undefined;
  }, [showAddMenu]);
  useEffect(() => {
    if (showFoodCameraFlow) return registerOverlayBackHandler("nut-camera", () => { setShowFoodCameraFlow(false); return true; });
    return undefined;
  }, [showFoodCameraFlow]);
  useEffect(() => {
    if (showBarcodeModal) return registerOverlayBackHandler("nut-barcode", () => { setShowBarcodeModal(false); return true; });
    return undefined;
  }, [showBarcodeModal]);
  useEffect(() => {
    if (showExerciseModal) return registerOverlayBackHandler("nut-ex-modal", () => { setShowExerciseModal(false); return true; });
    return undefined;
  }, [showExerciseModal]);
  useEffect(() => {
    if (showWeightModal) return registerOverlayBackHandler("nut-wt-modal", () => { setShowWeightModal(false); return true; });
    return undefined;
  }, [showWeightModal]);
  useEffect(() => {
    if (showTargetsModal) return registerOverlayBackHandler("nut-tgt-modal", () => { setShowTargetsModal(false); return true; });
    return undefined;
  }, [showTargetsModal]);
  useEffect(() => {
    if (editingEntry) return registerOverlayBackHandler("nut-edit-modal", () => { setEditingEntry(null); return true; });
    return undefined;
  }, [editingEntry]);
  useEffect(() => {
    if (swapSheetTarget) return registerOverlayBackHandler("nut-swap-sheet", () => { setSwapSheetTarget(null); return true; });
    return undefined;
  }, [swapSheetTarget]);
  useEffect(() => {
    if (subTab === "home") return undefined;
    return registerOverlayBackHandler("nut-subtab", () => {
      if (isMoreChildTab) {
        navigateNutritionTab("more");
      } else {
        navigateNutritionTab("home");
      }
      return true;
    });
  }, [subTab, isMoreChildTab, navigateNutritionTab]);

  const weightEntries = useMemo(
    () =>
      rangeEntries
        .filter((e) => e.type === "weight" && typeof e.weightKg === "number")
        .sort((a, b) => (b.date || "").localeCompare(a.date || "")),
    [rangeEntries]
  );

  const handleModuleNavigate = (item: ModuleNavItem) => {
    if (item.id === "main-home") {
      setView("home");
      return;
    }
    if (item.id === "add") {
      if (!isPaidMember) {
        redirectToUpgradePricing("Food Logging", setView);
        return;
      }
      setShowAddMenu(true);
      return;
    }
    navigateNutritionTab(item.id as NutritionSubTab);
  };

  const handleHeaderBack = () => {
    if (isMoreChildTab) {
      navigateNutritionTab("more");
      return;
    }
    if (subTab !== "home") {
      navigateNutritionTab("home");
      return;
    }
    triggerAppBack();
  };

  return (
    <ModuleShell
      title={nutritionTitle}
      subtitle="Nutrition Hub"
      onBackToMain={handleHeaderBack}
      backLabel={
        isMoreChildTab
          ? "Back to More"
          : subTab !== "home"
            ? "Back to Nutrition"
            : "Back to main site"
      }
      navItems={NUTRITION_NAV_ITEMS}
      activeId={shellActiveId}
      onNavigate={handleModuleNavigate}
      transitionKey={subTab}
      direction={slideDir}
      hideBottomNav={showFoodCameraFlow}
      headerRight={
        <div className="flex items-center gap-1.5">
          {isPaidMember && streakDays > 0 && (
            <span className="hidden xs:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/15 border border-white/25 text-white text-[11px] font-bold tabular-nums">
              <Flame className="w-3.5 h-3.5" />
              {streakDays}d
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              if (!isPaidMember) {
                redirectToUpgradePricing("Food Logging", setView);
                return;
              }
              setShowAddMenu(true);
            }}
            aria-label="Log meal or water"
            className="min-h-[34px] px-2.5 sm:px-3 rounded-xl bg-white text-[#E10600] hover:bg-white/90 text-[11px] sm:text-xs font-black flex items-center gap-1 shadow-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Log</span>
          </button>
          {isPaidMember && (
            <button
              type="button"
              onClick={() => openTargetsModal()}
              aria-label="Open calorie and macro targets"
              className="min-h-[34px] px-2 sm:px-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-bold text-white flex items-center gap-1 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Targets</span>
            </button>
          )}
        </div>
      }
    >
      <div className="max-w-3xl mx-auto px-3 sm:px-5 pt-3 pb-6 space-y-3 w-full">

        {toastMsg && (
          <div className="p-3 rounded-xl bg-emerald-500/12 border border-emerald-500/35 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}

        {syncWarning && (
          <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-300 flex items-center justify-between gap-2">
            <span>{syncWarning}</span>
            <button
              type="button"
              onClick={() => setSyncWarning("")}
              className="text-amber-300/70 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {!hasCompleteProfile && (
          <div className="p-3.5 rounded-2xl bg-[var(--accent-red)]/8 border border-[var(--accent-red)]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-[var(--fg)]">
                Complete your profile for accurate calorie targets
              </p>
              <p className="text-[11px] text-[var(--fg-muted)] mt-0.5">
                Add your height, weight, age, and activity level so your calorie budget matches your body.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setView("onboarding")}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-bold cursor-pointer"
              >
                Complete Profile
              </button>
              <button
                type="button"
                onClick={() => setView("bmiCalculator")}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)] text-xs font-bold cursor-pointer"
              >
                Calculator
              </button>
            </div>
          </div>
        )}

        {/* ======================= TAB 1: HOME ======================= */}
        {subTab === "home" && (
          <div className="space-y-3">
            {/* 1. Hero Calories Overview Card (TOP of Nutrition Page) */}
            <div className="rounded-3xl border border-[var(--line)] dark:border-[#E10600]/35 bg-[var(--surface)] dark:bg-gradient-to-br dark:from-[#1A1214] dark:via-[#141417] dark:to-[#2B0809] p-4 sm:p-5 shadow-lg">
              {!hasCompleteProfile ? (
                <div className="py-5 text-center space-y-3">
                  <p className="text-xs font-bold text-[var(--text)] dark:text-white">
                    Complete your profile to see your daily calorie, macro, and hydration targets.
                  </p>
                  <button
                    type="button"
                    onClick={() => setView("onboarding")}
                    className="min-h-[40px] px-5 rounded-xl bg-[#E10600] hover:bg-red-600 text-white text-xs font-black uppercase tracking-wider cursor-pointer"
                  >
                    Complete Your Profile
                  </button>
                </div>
              ) : (() => {
                const goalKcal = Math.max(1, activeProfile.calorieTarget || 2000);
                const eatenKcal = Math.round(dayTotals.netCalories || 0);
                const remainingKcal = Math.max(0, Math.round(dayTotals.remainingCalories || 0));
                const ringPct = Math.min(1, Math.max(0, eatenKcal / goalKcal));
                const ringR = 54;
                const ringC = 2 * Math.PI * ringR;
                const ringOffset = ringC * (1 - ringPct);
                return (
                  <div className="grid grid-cols-[auto_1px_minmax(0,1fr)] items-center gap-3.5 sm:gap-5">
                    {/* Left Circular Calorie Progress Ring */}
                    <div className="flex flex-col items-center justify-center shrink-0">
                      <div className="relative w-28 h-28 sm:w-36 sm:h-36 flex items-center justify-center">
                        <svg viewBox="0 0 128 128" className="w-full h-full -rotate-90">
                          <circle
                            cx="64"
                            cy="64"
                            r={ringR}
                            fill="none"
                            strokeWidth="10"
                            className="stroke-neutral-200 dark:stroke-white/12"
                          />
                          <circle
                            cx="64"
                            cy="64"
                            r={ringR}
                            fill="none"
                            strokeWidth="10"
                            strokeLinecap="round"
                            stroke={eatenKcal > goalKcal ? "#EF4444" : "#E10600"}
                            strokeDasharray={ringC}
                            strokeDashoffset={ringOffset}
                            className="transition-all duration-500 ease-out"
                          />
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
                          <Flame className="w-4 h-4 sm:w-5 sm:h-5 text-[#E10600] mb-0.5" />
                          <span className="text-xl sm:text-[26px] font-black text-[var(--fg)] dark:text-white leading-none tabular-nums">
                            {eatenKcal}
                          </span>
                          <span className="text-[10px] sm:text-[11px] font-bold text-[var(--fg-muted)] dark:text-neutral-400 tabular-nums mt-0.5">
                            /{goalKcal}
                          </span>
                        </div>
                      </div>
                      <span className="text-[11px] font-bold text-[var(--fg)] dark:text-neutral-200 mt-1">
                        Calories Eaten
                      </span>
                    </div>

                    {/* Vertical Divider */}
                    <div className="self-stretch bg-[var(--line)] dark:bg-white/12 my-2" />

                    {/* Right Remaining + Daily Goal Pill */}
                    <div className="min-w-0 space-y-2">
                      <div>
                        <p className="text-xs font-semibold text-[var(--fg-muted)] dark:text-neutral-300">
                          Remaining Calories
                        </p>
                        <p className="text-2xl sm:text-4xl font-black text-[var(--fg)] dark:text-white tracking-tight tabular-nums leading-tight">
                          {remainingKcal}{" "}
                          <span className="text-sm sm:text-lg font-bold text-[var(--fg-muted)] dark:text-neutral-300">
                            kcal
                          </span>
                        </p>
                      </div>

                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[#E10600]/65 bg-[#E10600]/8 dark:bg-[#E10600]/12 text-[11px] font-bold text-[var(--fg)] dark:text-white max-w-full">
                        <Target className="w-3.5 h-3.5 text-[#E10600] shrink-0" />
                        <span className="truncate tabular-nums">Daily Goal: {goalKcal} kcal</span>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* 2. Compact Responsive Weekly Calendar (Directly Below Calories Overview) */}
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-2.5 sm:p-3">
              <div className="flex items-center justify-between mb-1.5 px-1">
                <button
                  type="button"
                  onClick={() => setSelectedDate(addDaysToDateKey(selectedDate, -7))}
                  aria-label="Previous week"
                  className="p-1.5 rounded-lg bg-[var(--surface-2)] hover:bg-[var(--line)] text-[var(--fg-muted)] cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--fg)] flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[var(--accent-red)]" />
                  {formatShortDayHeader(selectedDate)}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDate(addDaysToDateKey(selectedDate, 7))}
                  aria-label="Next week"
                  className="p-1.5 rounded-lg bg-[var(--surface-2)] hover:bg-[var(--line)] text-[var(--fg-muted)] cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-7 gap-1">
                {homeWeekDates.map((dKey, idx) => {
                  const dayNum = Number(dKey.split("-")[2]);
                  const isSel = dKey === selectedDate;
                  const isToday = dKey === todayKey;
                  const hasLog = loggedDateSet.has(dKey);
                  return (
                    <button
                      key={dKey}
                      type="button"
                      onClick={() => setSelectedDate(dKey)}
                      className={`py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition cursor-pointer ${
                        isSel
                          ? "bg-[var(--accent-red)] text-white shadow-sm"
                          : isToday
                            ? "bg-[var(--surface-2)] text-[var(--fg)] border border-[var(--nav-active)]"
                            : "bg-[var(--surface-2)]/60 text-[var(--fg-muted)] hover:bg-[var(--surface-2)]"
                      }`}
                    >
                      <span className="text-[9px] font-bold uppercase">{WEEKDAY_LABELS[idx]}</span>
                      <span className="text-xs font-black tabular-nums">{dayNum}</span>
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          hasLog
                            ? isSel
                              ? "bg-white"
                              : "bg-[var(--success)]"
                            : "bg-transparent"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Remaining Calories Overview Strip (Directly Underneath Weekly Calendar) */}
            {hasCompleteProfile && (
              <div className="rounded-2xl bg-[var(--surface)] dark:bg-[#141418] border border-[var(--line)] dark:border-white/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-sm">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-[#E10600]/12 text-[#E10600] flex items-center justify-center shrink-0">
                    <Flame className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-black text-[var(--fg)] dark:text-white tabular-nums leading-tight">
                      {Math.max(0, Math.round(dayTotals.remainingCalories || 0))} kcal remaining
                    </p>
                    <p className="text-[10px] font-semibold text-[var(--fg-muted)] dark:text-neutral-400 tabular-nums">
                      Food <strong className="text-emerald-600 dark:text-emerald-400">{dayTotals.foodCalories}</strong>
                      {" · "}
                      Active <strong className="text-sky-600 dark:text-sky-400">-{dayTotals.activeCalories}</strong>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDeductActive((v) => !v)}
                  className={`px-2.5 py-1 rounded-full border text-[10px] font-black cursor-pointer transition shrink-0 ${
                    deductActive
                      ? "bg-[#E10600]/15 border-[#E10600]/45 text-[#E10600]"
                      : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg-muted)]"
                  }`}
                >
                  Exercise calories: {deductActive ? "Included" : "Not included"}
                </button>
              </div>
            )}

            {/* 3 Separate Circular Ring Macro Cards (Protein Red / Carbs Gold / Fats Blue) */}
            {hasCompleteProfile && (
              <div className="grid grid-cols-3 gap-2.5">
                {[
                  {
                    label: "Protein",
                    value: Math.round(dayTotals.proteinG || 0),
                    target: Math.max(1, Math.round(activeProfile.proteinTargetG || 120)),
                    stroke: "#E10600",
                    iconColor: "text-[#E10600]",
                    Icon: Dumbbell
                  },
                  {
                    label: "Carbs",
                    value: Math.round(dayTotals.carbsG || 0),
                    target: Math.max(1, Math.round(activeProfile.carbsTargetG || 220)),
                    stroke: "#F59E0B",
                    iconColor: "text-amber-500",
                    Icon: Leaf
                  },
                  {
                    label: "Fats",
                    value: Math.round(dayTotals.fatG || 0),
                    target: Math.max(1, Math.round(activeProfile.fatTargetG || 65)),
                    stroke: "#2563EB",
                    iconColor: "text-blue-500",
                    Icon: Droplet
                  }
                ].map(({ label, value, target, stroke, iconColor, Icon }) => {
                  const pct = Math.min(1, Math.max(0, value / target));
                  const r = 28;
                  const c = 2 * Math.PI * r;
                  const dashOffset = c * (1 - pct);
                  const rem = Math.max(0, target - value);
                  return (
                    <div
                      key={label}
                      className="rounded-2xl bg-[var(--surface)] dark:bg-[#141418] border border-[var(--line)] dark:border-white/10 p-3 flex flex-col items-center justify-center text-center shadow-sm"
                    >
                      <div className="relative w-16 h-16 sm:w-[72px] sm:h-[72px] flex items-center justify-center mb-1.5">
                        <svg viewBox="0 0 72 72" className="w-full h-full -rotate-90">
                          <circle
                            cx="36"
                            cy="36"
                            r={r}
                            fill="none"
                            strokeWidth="6.5"
                            className="stroke-neutral-200 dark:stroke-white/12"
                          />
                          <circle
                            cx="36"
                            cy="36"
                            r={r}
                            fill="none"
                            strokeWidth="6.5"
                            strokeLinecap="round"
                            stroke={stroke}
                            strokeDasharray={c}
                            strokeDashoffset={dashOffset}
                            className="transition-all duration-500 ease-out"
                          />
                        </svg>
                        <Icon className={`w-5 h-5 absolute ${iconColor}`} />
                      </div>
                      <div className="text-xs sm:text-sm font-black text-[var(--fg)] dark:text-white tabular-nums leading-tight">
                        {value}
                        <span className="text-[11px] font-semibold text-[var(--fg-muted)] dark:text-neutral-400">
                          /{target}g
                        </span>
                      </div>
                      <div className="text-[11px] font-semibold text-[var(--fg-muted)] dark:text-neutral-400 mt-0.5">
                        {label}
                      </div>
                      <div className="text-[9px] font-bold text-[var(--fg-muted)]/80 dark:text-neutral-500 tabular-nums mt-0.5">
                        {rem}g left
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Compact Hydration Strip (Preserves 1-Tap Water Tracking) */}
            {hasCompleteProfile && (
              <div className="rounded-2xl bg-[var(--surface)] dark:bg-[#141418] border border-[var(--line)] dark:border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-sm">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0">
                    <Droplet className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[var(--fg)] dark:text-white truncate">
                      Water: {dayTotals.waterGlasses} / {activeProfile.waterTargetGlasses} glasses
                    </p>
                    <p className="text-[10px] text-[var(--fg-muted)] tabular-nums">
                      {dayTotals.waterGlasses * 250} / {activeProfile.waterTargetGlasses * 250} ml
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleAdjustWater(-1)}
                    disabled={dayTotals.waterGlasses <= 0}
                    className="w-8 h-8 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-xs font-black text-[var(--fg)] disabled:opacity-40 cursor-pointer"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAdjustWater(1)}
                    className="min-h-[32px] px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-black cursor-pointer"
                  >
                    +250ml
                  </button>
                </div>
              </div>
            )}

            {/* Next Meal Card (Order: 1. Calories/Macros/Water -> 2. Next Meal Log & Swap -> 3. Logged Meals -> 4. Tabs) */}
            {(() => {
              void mealPlanTick;
              const nowCtx = getNowTimeContext(userTimeZone);
              const defaultSlot = (nowCtx.suggestedMealSlot || "Lunch") as MealSlot;
              const remainingMacros = {
                calories: Math.max(0, Math.round(activeProfile.calorieTarget - dayTotals.foodCalories)),
                proteinG: Math.max(0, Math.round(activeProfile.proteinTargetG - dayTotals.proteinG)),
                carbsG: Math.max(0, Math.round(activeProfile.carbsTargetG - dayTotals.carbsG)),
                fatG: Math.max(0, Math.round(activeProfile.fatTargetG - dayTotals.fatG)),
              };
              const loggedTodayNames = dayEntries
                .filter((e) => e.type === "food" && e.mealName)
                .map((e) => e.mealName || "");

              const loggedTodayBrief = dayEntries
                .filter((e) => e.type === "food")
                .map((e) => ({
                  mealSlot: e.mealSlot,
                  mealName: e.mealName,
                  calories: e.calories || 0,
                  proteinG: e.proteinG || 0,
                  carbsG: e.carbsG || 0,
                  fatG: e.fatG || 0,
                }));

              const cachedPlan = readCachedMealPlanLocal(uid, selectedDate || todayKey);
              const enrichedPlan = cachedPlan
                ? enrichPlanWithLiveNextMeal(cachedPlan, {
                    timeZone: userTimeZone,
                    loggedToday: loggedTodayBrief,
                    remainingTargets: remainingMacros,
                    isWorkoutDay: true,
                  })
                : null;
              const cachedNext = enrichedPlan?.nextMealSuggestion;

              const activeSlot: MealSlot = swappedNextMeal ? swappedNextMeal.slot : (cachedNext?.slot || defaultSlot);
              const activeSwapped = swappedNextMeal && swappedNextMeal.slot === activeSlot ? swappedNextMeal : null;

              const bestLocal = pickBestMacroFitMeal(
                LOCAL_NAIRA_MEALS,
                remainingMacros,
                activeSlot,
                loggedTodayNames
              );
              const suggestion = bestLocal.meal;

              const activeName = activeSwapped?.dishName || cachedNext?.dishName || suggestion?.name || `${activeSlot} Meal`;
              const activeKcal = activeSwapped?.calories ?? cachedNext?.calories ?? suggestion?.calories ?? 0;
              const activeProt = activeSwapped?.proteinG ?? cachedNext?.proteinG ?? suggestion?.proteinG ?? 0;
              const activeCarbs = activeSwapped?.carbsG ?? cachedNext?.carbsG ?? suggestion?.carbsG ?? 0;
              const activeFat = activeSwapped?.fatG ?? cachedNext?.fatG ?? suggestion?.fatG ?? 0;
              const activeCost = activeSwapped?.estimatedCost || cachedNext?.estimatedCost || (suggestion ? formatNaira(suggestion.priceNaira) : "");
              const activeSub = activeSwapped
                ? activeSwapped.localNote
                : (cachedNext?.reason || bestLocal.fitLabel);

              return (
                <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-3.5 flex items-center justify-between gap-3 shadow-sm select-none">
                  <div className="flex items-center gap-3 min-w-0">
                    <FoodPhotoThumb dishName={activeName} className="w-12 h-12 rounded-xl object-cover shrink-0 border border-[var(--line)] shadow-xs" />
                    <div className="min-w-0">
                      <p className="text-[10px] font-black uppercase tracking-wider text-[#E10600]">
                        Next Meal · {activeSlot}
                      </p>
                      <p className="text-sm font-black text-[var(--fg)] truncate mt-0.5">
                        {activeName}
                      </p>
                      <p className="text-[11px] text-[var(--fg-muted)] tabular-nums truncate">
                        {activeKcal} kcal · {activeProt}g P{activeCost ? ` · ${activeCost}` : ""}
                      </p>
                      {activeSub && (
                        <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 truncate mt-0.5">
                          {activeSub}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSwapSheetTarget({ slot: activeSlot, currentDishName: activeName })}
                      className="min-h-[44px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-[11px] font-bold text-[var(--fg)] hover:border-[#E10600] cursor-pointer"
                    >
                      Swap
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const targetSlot = activeSwapped?.slot || cachedNext?.slot || activeSlot;
                        const targetDish = activeSwapped?.dishName || cachedNext?.dishName || suggestion?.name || `${activeSlot} Meal`;
                        const targetKcal = Math.round(activeSwapped?.calories ?? cachedNext?.calories ?? suggestion?.calories ?? 0);
                        const targetProt = Math.round(activeSwapped?.proteinG ?? cachedNext?.proteinG ?? suggestion?.proteinG ?? 0);
                        const targetCarbs = Math.round(activeSwapped?.carbsG ?? cachedNext?.carbsG ?? suggestion?.carbsG ?? 0);
                        const targetFat = Math.round(activeSwapped?.fatG ?? cachedNext?.fatG ?? suggestion?.fatG ?? 0);
                        const targetNotes = activeSwapped?.localNote || cachedNext?.reason || (suggestion ? `Logged from ${suggestion.name}` : "Next meal recommendation");
                        const targetIngredients = activeSwapped?.ingredients || cachedNext?.ingredients || [];

                        void saveNutritionEntry(uid, {
                          type: "food",
                          date: selectedDate || todayKey,
                          mealSlot: targetSlot,
                          mealName: targetDish,
                          ingredients: targetIngredients,
                          calories: targetKcal,
                          proteinG: targetProt,
                          carbsG: targetCarbs,
                          fatG: targetFat,
                          notes: targetNotes
                        }).then((saved) => {
                          setRangeEntries((prev) => [saved.entry, ...prev]);
                          dispatchDailyProgressUpdated();
                          setSwappedNextMeal(null);
                          showToast(`Logged ${saved.entry.mealName}`);
                        });
                      }}
                      className="min-h-[44px] px-3.5 rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-[11px] font-black uppercase tracking-wider cursor-pointer"
                    >
                      Log
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* 5. Nutrition Shortcuts (Daily Meals, Recipes, Macros, Barcode) */}
            <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-3 shadow-sm">
              <div className="flex items-center justify-between gap-2 mb-2 px-0.5">
                <span className="text-[11px] font-black uppercase tracking-wider text-[var(--fg)]">
                  Shortcuts
                </span>
                <span className="text-[10px] font-semibold text-[var(--fg-muted)] truncate">
                  Meals · Recipes · Macros · Barcode
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    { key: "meals", label: "Daily Meals", Icon: Apple, action: () => navigateNutritionTab("meals") },
                    { key: "recipes", label: "Recipes", Icon: Utensils, action: () => navigateNutritionTab("recipes") },
                    { key: "macros", label: "Macros", Icon: TrendingUp, action: () => navigateNutritionTab("macros") },
                    {
                      key: "barcode",
                      label: "Barcode",
                      Icon: Barcode,
                      action: () => {
                        if (!isPaidMember) {
                          redirectToUpgradePricing("Barcode Scanner", setView);
                          return;
                        }
                        setShowBarcodeModal(true);
                      }
                    }
                  ] as const
                ).map(({ key, label, Icon, action }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={action}
                    className="min-h-[54px] px-1 py-2 rounded-xl border flex flex-col items-center justify-center gap-1 transition cursor-pointer bg-[var(--surface-2)] text-[var(--fg)] border-[var(--line)] hover:border-[var(--primary)]"
                  >
                    <Icon className="w-4 h-4 shrink-0 text-[var(--primary)]" />
                    <span className="text-[10px] font-bold leading-none truncate max-w-full">{label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* AI COACH Entry in Nutrition Hub */}
            <button
              type="button"
              data-testid="nutrition-hub-ai-coach-card"
              onClick={() => {
                if (!isPaidMember) {
                  redirectToUpgradePricing("24/7 AI Nutrition & Fitness Coach", setView);
                  return;
                }
                navigateNutritionTab("coach");
              }}
              className="w-full rounded-2xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] p-3.5 flex items-center justify-between gap-3 text-left transition cursor-pointer shadow-sm"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[var(--primary)]/10 border border-[var(--primary)]/25 flex items-center justify-center shrink-0">
                  {isPaidMember ? (
                    <Sparkles className="w-5 h-5 text-[var(--primary)]" />
                  ) : (
                    <Lock className="w-5 h-5 text-[var(--fg-muted)]" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-black uppercase tracking-tight text-[var(--fg)]">
                      AI COACH
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[var(--surface-2)] border border-[var(--line)] text-[10px] font-black uppercase tracking-wider text-[var(--fg-muted)]">
                      {isPaidMember ? "Synced with Meals" : "Premium"}
                    </span>
                  </div>
                  <p className="text-[11px] font-semibold text-[var(--fg-muted)] truncate">
                    Your personal training &amp; nutrition assistant — log meals, adjust macros &amp; workouts
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--fg-muted)] shrink-0" />
            </button>

            {/* Active Burn & Weight Check-In Strip */}
            {(dayTotals.exercises.length > 0 || dayTotals.latestWeight) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {dayTotals.exercises.length > 0 && (
                  <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-3.5 space-y-2 shadow-sm">
                    <div className="flex items-center justify-between text-xs font-bold text-sky-600 dark:text-sky-400">
                      <span className="flex items-center gap-1.5">
                        <Dumbbell className="w-4 h-4" />
                        Active Exercise
                      </span>
                      <span>-{dayTotals.activeCalories} kcal</span>
                    </div>
                    {dayTotals.exercises.map((ex) => (
                      <div key={ex.id} className="flex items-center justify-between text-xs text-[var(--fg-muted)]">
                        <span className="truncate">{ex.exerciseName || "Activity"}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-[var(--fg)]">{ex.calories} kcal</span>
                          <button
                            type="button"
                            onClick={() => setEditingEntry(ex)}
                            className="text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer"
                            aria-label="Edit exercise"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {dayTotals.latestWeight && (
                  <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-3.5 flex items-center justify-between shadow-sm">
                    <div className="flex items-center gap-2.5">
                      <Scale className="w-4 h-4 text-[var(--accent-green)]" />
                      <div>
                        <div className="text-[11px] text-[var(--fg-muted)]">Logged Weight</div>
                        <div className="text-sm font-black text-[var(--fg)]">
                          {dayTotals.latestWeight.weightKg} kg
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingEntry(dayTotals.latestWeight)}
                      className="text-xs px-2.5 py-1 rounded-lg bg-[var(--surface-2)] hover:bg-[var(--line)] border border-[var(--line)] text-[var(--fg)] font-semibold cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Your Meals Section (Reference Image 1 Style) */}
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-lg sm:text-xl font-black tracking-tight text-[var(--fg)] dark:text-white flex items-center gap-2">
                  <span>{selectedDate === todayKey ? "Your Meals" : `Meals • ${formatShortDayHeader(selectedDate)}`}</span>
                  {isLoadingEntries && <span className="text-[11px] font-normal text-[var(--fg-muted)]">Syncing...</span>}
                </h2>
                <button
                  type="button"
                  onClick={() => openFoodCamera("Lunch")}
                  className="min-h-[38px] px-4 rounded-full bg-[var(--surface)] dark:bg-[#1E1E24] hover:bg-[#E10600] hover:text-white border border-[var(--line)] dark:border-white/15 text-xs font-bold text-[var(--fg)] dark:text-white flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Meal</span>
                </button>
              </div>

              {/* Sleek Horizontal Meal Cards */}
              {(() => {
                const allDayMeals = MEAL_SLOTS.flatMap((slot) =>
                  (dayTotals.foodsBySlot[slot] || []).map((item) => ({ item, slot }))
                );
                if (allDayMeals.length === 0) {
                  return (
                    <div className="rounded-2xl bg-[var(--surface)] dark:bg-[#141418] border border-[var(--line)] dark:border-white/10 p-5 text-center space-y-2.5">
                      <p className="text-xs font-semibold text-[var(--fg-muted)] dark:text-neutral-400">
                        No meals logged yet for {selectedDate === todayKey ? "today" : formatShortDayHeader(selectedDate)}.
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {MEAL_SLOTS.map((slot) => (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => openFoodCamera(slot)}
                            className="min-h-[36px] px-3 rounded-full bg-[#E10600]/10 hover:bg-[#E10600]/20 border border-[#E10600]/35 text-[#E10600] dark:text-[#FF6B6B] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Camera className="w-3 h-3" />
                            <span>+ {slot}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                }
                return (
                  <div className="space-y-2.5">
                    {allDayMeals.map(({ item, slot }) => (
                      <div
                        key={item.id}
                        className="rounded-2xl bg-[var(--surface)] dark:bg-[#141418] border border-[var(--line)] dark:border-white/10 p-2.5 sm:p-3 flex items-center gap-3 shadow-sm"
                      >
                        <button
                          type="button"
                          onClick={() => setEditingEntry(item)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <FoodPhotoThumb
                            name={item.mealName || slot}
                            photoUrl={item.photoDataUrl}
                            className="w-16 h-14 sm:w-20 sm:h-16 rounded-xl"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-black text-[var(--fg)] dark:text-white truncate">
                                {item.mealName || `${slot} Meal`}
                              </span>
                              <span className="text-[10px] font-semibold text-[var(--fg-muted)] dark:text-neutral-400 whitespace-nowrap shrink-0">
                                {slot}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-bold tabular-nums">
                              <span className="inline-flex items-center gap-1 text-[var(--fg)] dark:text-neutral-200">
                                <Flame className="w-3 h-3 text-amber-500" />
                                {item.calories || 0} kcal
                              </span>
                              <span className="inline-flex items-center gap-1 text-[var(--fg)] dark:text-neutral-200">
                                <Dumbbell className="w-3 h-3 text-[#E10600]" />
                                {item.proteinG || 0}g
                              </span>
                              <span className="inline-flex items-center gap-1 text-[var(--fg)] dark:text-neutral-200">
                                <Leaf className="w-3 h-3 text-amber-400" />
                                {item.carbsG || 0}g
                              </span>
                              <span className="inline-flex items-center gap-1 text-[var(--fg)] dark:text-neutral-200">
                                <Droplet className="w-3 h-3 text-blue-500" />
                                {item.fatG || 0}g
                              </span>
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-[var(--fg-muted)] shrink-0" />
                        </button>
                        <div className="flex flex-col items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleAddMealAgain(item)}
                            aria-label="Add meal again"
                            title="Add again today"
                            className="p-1.5 rounded-lg text-[var(--fg-muted)] hover:text-emerald-500 hover:bg-emerald-500/10 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveDishFromEntry(item)}
                            aria-label="Save dish"
                            title="Save dish"
                            className="p-1.5 rounded-lg text-[var(--fg-muted)] hover:text-amber-500 hover:bg-amber-500/10 cursor-pointer"
                          >
                            <Bookmark className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteEntry(item.id)}
                            aria-label="Delete meal"
                            title="Delete meal"
                            className="p-1.5 rounded-lg text-[var(--fg-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}

              {/* Quick Slot Snap Row */}
              <div className="grid grid-cols-4 gap-1.5">
                {MEAL_SLOTS.map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => openFoodCamera(slot)}
                    className="min-h-[36px] px-2 rounded-xl bg-[var(--surface)] dark:bg-[#141418] hover:border-[#E10600]/60 border border-[var(--line)] dark:border-white/10 text-[10px] font-bold text-[var(--fg-muted)] dark:text-neutral-300 flex items-center justify-center gap-1 cursor-pointer transition"
                  >
                    <Camera className="w-3 h-3 text-[#E10600]" />
                    <span className="truncate">{slot}</span>
                  </button>
                ))}
              </div>

              {/* Saved Dishes Quick-Add Bar */}
              {savedDishes.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center gap-1.5 px-1 text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                    <Bookmark className="w-3 h-3 text-amber-500" />
                    <span>Saved Dishes</span>
                  </div>
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {savedDishes.slice(0, 10).map((dish) => (
                      <div
                        key={dish.id}
                        className="shrink-0 rounded-xl bg-[var(--surface)] dark:bg-[#141418] border border-[var(--line)] dark:border-white/10 px-2.5 py-2 flex items-center gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => void handleLogSavedDish(dish)}
                          className="text-left cursor-pointer"
                        >
                          <div className="text-xs font-bold text-[var(--fg)] dark:text-white whitespace-nowrap">
                            {dish.name}
                          </div>
                          <div className="text-[10px] font-mono text-[var(--fg-muted)] tabular-nums">
                            {dish.calories} kcal · + Add
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSavedDish(dish.id)}
                          aria-label={`Remove saved dish ${dish.name}`}
                          className="p-1 text-[var(--fg-muted)] hover:text-rose-500 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* One-Tap Local Foods (₦) */}
              <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <span className="text-xs font-black uppercase tracking-wider text-[var(--fg-muted)]">
                    Local Foods (₦)
                  </span>
                  <span className="text-[11px] font-semibold text-[var(--fg-muted)]">
                    Tap to log
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {LOCAL_NAIRA_MEALS.map((meal) => (
                    <button
                      key={meal.id}
                      type="button"
                      onClick={() => void handleLogLocalNairaMeal(meal)}
                      className="min-h-[54px] rounded-xl bg-[var(--surface-2)] hover:border-[#E10600]/60 border border-[var(--line)] px-3 py-2 flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer active:scale-[0.99]"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[var(--fg)] leading-snug truncate">
                          {meal.name}
                        </p>
                        <p className="text-[11px] text-[var(--fg-muted)] tabular-nums truncate">
                          {meal.serving} · {meal.calories} kcal · {meal.proteinG}g P
                        </p>
                      </div>
                      <span className="shrink-0 text-xs font-black text-[#E10600] tabular-nums">
                        {formatNaira(meal.priceNaira)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Green On Track! Status Banner (Reference Image 1 Style) */}
              {hasCompleteProfile && (() => {
                const isOver = dayTotals.netCalories > activeProfile.calorieTarget;
                return (
                  <button
                    type="button"
                    onClick={() => setSubTab("charts")}
                    className={`w-full rounded-2xl border p-3.5 flex items-center justify-between gap-3 text-left transition cursor-pointer ${
                      isOver
                        ? "border-amber-500/45 bg-amber-500/10 dark:bg-gradient-to-r dark:from-[#2B1F0A] dark:to-[#181414]"
                        : "border-emerald-500/45 bg-emerald-500/10 dark:bg-gradient-to-r dark:from-[#0C2E1E] dark:to-[#171213]"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                          isOver ? "bg-amber-500 text-white" : "bg-emerald-500 text-white"
                        }`}
                      >
                        <Check className="w-5 h-5 stroke-[3]" />
                      </div>
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-black leading-tight ${
                            isOver
                              ? "text-amber-700 dark:text-amber-400"
                              : "text-emerald-700 dark:text-emerald-400"
                          }`}
                        >
                          {isOver ? "Slightly Above Goal" : "On Track!"}
                        </p>
                        <p className="text-[11px] font-medium text-[var(--fg-muted)] dark:text-neutral-300 truncate">
                          {isOver
                            ? "Balance your next meal with lean protein and water."
                            : "You're doing great. Keep going!"}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <BarChart3 className="w-4 h-4 text-[var(--fg-muted)] dark:text-neutral-300" />
                      <ChevronRight className="w-4 h-4 text-[var(--fg-muted)] dark:text-neutral-300" />
                    </div>
                  </button>
                );
              })()}
            </div>

            {/* Voice & Text Quick Meal Logger */}
            <React.Suspense fallback={<div className="h-14 rounded-2xl bg-[var(--surface)] border border-[var(--line)]" />}>
              <VoiceMealLogger
                onLogMeal={(meal) => {
                  void saveNutritionEntry(uid, {
                    type: "food",
                    date: selectedDate,
                    mealSlot: "Snack",
                    mealName: meal.name,
                    calories: Math.round(meal.calories),
                    proteinG: Math.round(meal.proteinG),
                    carbsG: Math.round(meal.carbsG),
                    fatG: Math.round(meal.fatG),
                    confidence: 0.7,
                    notes: "Estimated via voice/text log"
                  }).then((saved) => {
                    setRangeEntries((prev) => [saved.entry, ...prev]);
                    dispatchDailyProgressUpdated();
                    showToast("Meal logged (Estimated)");
                  });
                }}
              />
            </React.Suspense>

            {/* Personalized Country & Budget Daily Meal Plan */}
            <SectionErrorBoundary resetKey={`meal-plan-${selectedDate}`} fallbackTitle="Something went wrong">
              <React.Suspense fallback={<div className="h-36 rounded-2xl bg-[var(--surface)] border border-[var(--line)]" />}>
                <TodayMealPlanSection
                  uid={uid}
                  user={user}
                  targets={hasCompleteProfile ? activeProfile : null}
                  dateKey={selectedDate}
                  todayEntries={dayEntries}
                  consumedTotals={dayTotals}
                  isWorkoutDay={isWorkoutDayToday}
                  workoutTitle={todayWorkoutTitle}
                  onUpdateUserProfile={updateProfileDetails}
                  onMealLogged={refreshRangeEntries}
                  onToast={showToast}
                />
              </React.Suspense>
            </SectionErrorBoundary>

            {/* Lifestyle & Daily Habits — Personalized Nutrition & Activity Tips */}
            <SectionErrorBoundary resetKey={`lifestyle-habits-${uid}`} fallbackTitle="Something went wrong">
              <React.Suspense fallback={<div className="h-28 rounded-2xl bg-[var(--surface)] border border-[var(--line)]" />}>
                <LifestyleHabitsCard
                  uid={uid}
                  user={user}
                  onSaved={(nextHabits) => {
                    void updateProfileDetails({
                      lifestyleHabits: nextHabits,
                    } as any);
                    showToast("Lifestyle habits updated");
                  }}
                  onAskCoach={(prompt) => {
                    try {
                      sessionStorage.setItem("afh_coach_pending_prompt", prompt);
                    } catch {}
                    setView("coach");
                  }}
                />
              </React.Suspense>
            </SectionErrorBoundary>

            {/* Preserved Legacy Meal Plans & Calculators Entry Card */}
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl overflow-hidden shadow-sm">
              <button
                type="button"
                onClick={() => setShowLegacySuite((v) => !v)}
                className="w-full p-4 flex items-center justify-between text-left hover:bg-[var(--surface-2)] transition cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#E10600]/10 border border-[#E10600]/25 flex items-center justify-center shrink-0">
                    <Apple className="w-5 h-5 text-[#E10600]" />
                  </div>
                  <div>
                    <div className="text-sm font-black text-[var(--fg)]">Meal plans &amp; calculators</div>
                    <div className="text-[11px] text-[var(--fg-muted)]">
                      BMR/TDEE calibration, AI meal planner &amp; African/International recipe catalog
                    </div>
                  </div>
                </div>
                {showLegacySuite ? (
                  <ChevronUp className="w-5 h-5 text-[var(--fg-muted)]" />
                ) : (
                  <ChevronDown className="w-5 h-5 text-[var(--fg-muted)]" />
                )}
              </button>

              {showLegacySuite && (
                <div className="p-4 pt-0 border-t border-[var(--line)] space-y-6">
                  {/* Basal Calibration Metrics */}
                  {hasCompleteProfile ? (
                    <div className="pt-4 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                      <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)]">
                        <div className="text-[10px] font-mono text-[var(--fg-muted)]">BMR</div>
                        <div className="text-base font-black text-[var(--fg)]">{activeProfile.bmr} kcal</div>
                      </div>
                      <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)]">
                        <div className="text-[10px] font-mono text-[var(--fg-muted)]">TDEE</div>
                        <div className="text-base font-black text-[var(--fg)]">{activeProfile.tdee} kcal</div>
                      </div>
                      <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)]">
                        <div className="text-[10px] font-mono text-[var(--fg-muted)]">TARGET</div>
                        <div className="text-base font-black text-[var(--accent-green)]">{activeProfile.calorieTarget} kcal</div>
                      </div>
                      <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)]">
                        <div className="text-[10px] font-mono text-[var(--fg-muted)]">WATER</div>
                        <div className="text-base font-black text-sky-600 dark:text-sky-400">{activeProfile.waterTargetMl} ml</div>
                      </div>
                    </div>
                  ) : (
                    <div className="pt-4 text-center text-xs text-[var(--fg-muted)]">
                      Complete your profile in Setup to unlock BMR, TDEE, and calorie targets.
                    </div>
                  )}

                  {/* Preserved AI Food Snap & Calorie Analyzer */}
                  <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-black text-[var(--fg)] flex items-center gap-2">
                        <Camera className="w-4 h-4 text-[#E10600]" />
                        Text &amp; Photo Calorie Analyzer
                      </h3>
                      <span className="text-[10px] font-mono text-amber-600 dark:text-amber-400 font-bold">ESTIMATOR</span>
                    </div>
                    <input
                      type="text"
                      value={analyzerText}
                      onChange={(e) => setAnalyzerText(e.target.value)}
                      placeholder="e.g., 2 boiled eggs with jollof rice and grilled chicken"
                      className="afh-input w-full min-h-[42px] px-3 py-2 rounded-xl text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      {isCapacitorNative() ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleLegacyNativePhoto("camera")}
                            className="px-3 py-2 rounded-xl bg-[#E10600] text-white text-xs font-bold cursor-pointer"
                          >
                            Native Camera
                          </button>
                          <button
                            type="button"
                            onClick={() => handleLegacyNativePhoto("gallery")}
                            className="px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-[var(--fg)] text-xs font-bold cursor-pointer"
                          >
                            Photo Library
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setShowLegacyCameraModal(true)}
                            className="px-3 py-2 rounded-xl bg-[var(--surface)] hover:bg-[var(--line)] border border-[var(--line)] text-[var(--fg)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Camera className="w-3.5 h-3.5 text-[#E10600]" />
                            Camera Modal
                          </button>
                          <label className="px-3 py-2 rounded-xl bg-[var(--surface)] hover:bg-[var(--line)] border border-[var(--line)] text-[var(--fg)] text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                            <UploadCloud className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
                            <span>{analyzerImageName ? analyzerImageName.slice(0, 18) : "Upload Image"}</span>
                            <input type="file" accept="image/*" onChange={handleLegacyImageChange} className="hidden" />
                          </label>
                        </>
                      )}
                      <button
                        type="button"
                        disabled={isAnalyzingLegacy}
                        onClick={handleLegacyAnalyzeFood}
                        className="ml-auto px-4 py-2 rounded-xl bg-[#E10600] hover:bg-red-600 text-white text-xs font-black uppercase cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {isAnalyzingLegacy ? "Analyzing..." : "Analyze"}
                      </button>
                    </div>
                    {analyzerError && <p className="text-xs text-rose-500">{analyzerError}</p>}
                    {analyzerResult && (
                      <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--line)] space-y-2.5 text-xs">
                        <div className="flex justify-between items-center gap-2 font-bold text-[var(--fg)]">
                          <span>{analyzerResult.foodName}</span>
                          <span className="text-[var(--accent-green)] tabular-nums">{analyzerResult.calories} kcal</span>
                        </div>
                        <div className="text-[var(--fg-muted)] tabular-nums">
                          P: {analyzerResult.protein}g • C: {analyzerResult.carbs}g • F: {analyzerResult.fat}g{" "}
                          <span className="text-[10px] font-black uppercase text-[var(--warning)] ml-1">Estimated</span>
                        </div>
                        <EditableEstimatedIngredients
                          items={Array.isArray(analyzerResult.ingredients) ? analyzerResult.ingredients : []}
                          onChange={(nextItems: EditableMealIngredient[]) => {
                            const totals = sumMealIngredients(nextItems);
                            setAnalyzerResult((prev: any) =>
                              prev
                                ? {
                                    ...prev,
                                    ingredients: nextItems,
                                    calories: totals.calories,
                                    protein: totals.proteinG,
                                    carbs: totals.carbsG,
                                    fat: totals.fatG,
                                  }
                                : prev
                            );
                          }}
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            const cleanIngs = (Array.isArray(analyzerResult.ingredients) ? analyzerResult.ingredients : [])
                              .filter((i: EditableMealIngredient) => i.name.trim())
                              .map((i: EditableMealIngredient) => `${i.name.trim()} (${i.portion.trim() || "1 serving"})`)
                              .slice(0, 12);
                            await saveNutritionEntry(uid, {
                              type: "food",
                              date: selectedDate,
                              mealSlot: "Snack",
                              mealName: analyzerResult.foodName || "Analyzed Meal",
                              ...(cleanIngs.length ? { ingredients: cleanIngs } : {}),
                              calories: Number(analyzerResult.calories) || 0,
                              proteinG: Number(analyzerResult.protein) || 0,
                              carbsG: Number(analyzerResult.carbs) || 0,
                              fatG: Number(analyzerResult.fat) || 0,
                              fiberG: Number(analyzerResult.fiber) || 0
                            });
                            void refreshRangeEntries();
                            showToast(`Added "${analyzerResult.foodName}" to today's log`);
                          }}
                          className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <PlusCircle className="w-4 h-4" />
                          Save to Today's Diary
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Preserved AI Daily Meal & Hydration Planner */}
                  <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] space-y-3">
                    <h3 className="text-sm font-black text-[var(--fg)] flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-amber-500" />
                      AI Daily Meal &amp; Hydration Planner
                    </h3>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { key: "loss fat", label: "Loss Fat" },
                        { key: "gain muscles", label: "Gain Muscle" },
                        { key: "build muscles", label: "Build Muscle" }
                      ].map((item) => (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => setSelectedGoal(item.key as any)}
                          className={`py-2 px-2 rounded-xl text-[11px] font-bold uppercase border cursor-pointer ${
                            selectedGoal === item.key
                              ? "bg-[#E10600] border-[#E10600] text-white"
                              : "bg-[var(--surface)] border-[var(--line)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={isGeneratingPlan}
                      onClick={handleGenerateDailyPlan}
                      className="w-full py-2.5 rounded-xl bg-[#E10600] hover:bg-red-600 text-white text-xs font-black uppercase cursor-pointer disabled:opacity-50"
                    >
                      {isGeneratingPlan ? "Generating Plan..." : "Generate Custom Meal Plan"}
                    </button>
                    {plannerError && <p className="text-xs text-rose-500">{plannerError}</p>}
                    {generatedPlanText && (
                      <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-[var(--fg)] max-h-56 overflow-y-auto whitespace-pre-line">
                        {generatedPlanText}
                      </div>
                    )}
                  </div>

                  {/* Preserved West African & International Meal Directory */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-black text-[var(--fg)]">African &amp; International Dishes</h3>
                      <div className="flex gap-1 bg-[var(--surface-2)] p-1 rounded-xl border border-[var(--line)]">
                        {MEAL_SLOTS.map((tab) => (
                          <button
                            key={tab}
                            type="button"
                            onClick={() => setActiveCategory(tab)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase cursor-pointer ${
                              activeCategory === tab ? "bg-[#E10600] text-white" : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                            }`}
                          >
                            {tab}
                          </button>
                        ))}
                      </div>
                    </div>

                    {Object.keys(selectedMeals).length > 0 && (
                      <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-between text-xs text-[var(--fg)]">
                        <span>
                          Menu Selection: <strong>{legacyTotals.calories} kcal</strong> (P {legacyTotals.protein}g / C {legacyTotals.carbs}g)
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedMeals({})}
                          className="text-[var(--fg-muted)] hover:text-[var(--fg)] flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" /> Reset
                        </button>
                      </div>
                    )}

                    <div className="grid sm:grid-cols-2 gap-3">
                      {filteredLegacyMeals.map((meal) => {
                        const isPicked = selectedMeals[meal.type]?.name === meal.name;
                        return (
                          <div
                            key={meal.name}
                            className={`p-3.5 rounded-2xl border space-y-2.5 ${
                              isPicked ? "border-[#E10600] bg-[#E10600]/10" : "border-[var(--line)] bg-[var(--surface-2)]"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="text-xs font-bold text-[var(--fg)]">{meal.name}</div>
                                <div className="text-[10px] text-[var(--fg-muted)]">{meal.serving}</div>
                              </div>
                              <span className="text-xs font-black text-[var(--accent-green)] shrink-0">{meal.calories} kcal</span>
                            </div>
                            <div className="text-[10px] font-mono text-[var(--fg-muted)]">
                              P {meal.protein}g • C {meal.carbs}g • F {meal.fat}g • Fiber {meal.fiber}g
                            </div>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedMeals((prev) => ({
                                    ...prev,
                                    [meal.type]: meal
                                  }))
                                }
                                className="flex-1 py-2 rounded-xl bg-[var(--surface)] hover:bg-[var(--line)] border border-[var(--line)] text-[11px] font-bold text-[var(--fg)] cursor-pointer"
                              >
                                {isPicked ? "In Menu" : "Plan Menu"}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleLogLegacyMealToDiary(meal)}
                                className="flex-1 py-2 rounded-xl bg-[#E10600] hover:bg-red-600 text-[11px] font-bold text-white cursor-pointer"
                              >
                                Log Now
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ======================= TAB 2: DIARY ======================= */}
        {subTab === "diary" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <div>
                <h2 className="text-base font-black text-[var(--header-color)]">Nutrition Diary</h2>
                <p className="text-xs text-[var(--fg-muted)]">Photo meals, hydration &amp; activity entries</p>
              </div>
              <button
                type="button"
                onClick={() => openFoodCamera("Lunch")}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#E10600] hover:bg-red-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>Snap Meal</span>
              </button>
            </div>

            {isLoadingDiary && groupedDiary.length === 0 ? (
              <div className="space-y-2.5" aria-label="Loading diary entries">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-3 flex items-center gap-3 animate-pulse"
                  >
                    <div className="w-12 h-12 rounded-xl bg-[var(--surface-2)] shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-2/3 rounded bg-[var(--surface-2)]" />
                      <div className="h-3 w-1/2 rounded bg-[var(--surface-2)]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : groupedDiary.length === 0 && !isLoadingDiary ? (
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-8 text-center space-y-3 shadow-sm">
                <BookOpen className="w-8 h-8 text-[var(--fg-muted)] mx-auto" />
                <div className="text-sm font-bold text-[var(--fg)]">No diary entries yet</div>
                <p className="text-xs text-[var(--fg-muted)]">Tap the red + button below to snap a meal or log water.</p>
              </div>
            ) : (
              groupedDiary.map(([dateKey, entries]) => (
                <div key={dateKey} className="space-y-2">
                  <div className="text-xs font-black uppercase tracking-wider text-[var(--fg-muted)] px-1">
                    {formatShortDayHeader(dateKey)}
                  </div>
                  <div className="space-y-2">
                    {entries.map((entry) => (
                      <div
                        key={entry.id}
                        className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-3 flex items-center justify-between gap-3 shadow-sm"
                      >
                        <button
                          type="button"
                          onClick={() => setEditingEntry(entry)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          {entry.type === "food" ? (
                            <FoodPhotoThumb
                              name={entry.mealName || entry.mealSlot || "Meal"}
                              photoUrl={entry.photoDataUrl}
                              allowStockFallback={false}
                              className="w-14 h-14 rounded-xl"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-center shrink-0">
                              {entry.type === "water" ? (
                                <Droplet className="w-5 h-5 text-sky-500" />
                              ) : entry.type === "exercise" ? (
                                <Dumbbell className="w-5 h-5 text-sky-500" />
                              ) : (
                                <Scale className="w-5 h-5 text-[var(--accent-green)]" />
                              )}
                            </div>
                          )}

                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-[var(--fg)] truncate">
                                {entry.type === "food"
                                  ? entry.mealName || "Meal"
                                  : entry.type === "water"
                                    ? `Water (${entry.waterMl || 250} ml)`
                                    : entry.type === "exercise"
                                      ? entry.exerciseName || "Exercise"
                                      : `Weight: ${entry.weightKg} kg`}
                              </span>
                              {entry.mealSlot && (
                                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg-muted)]">
                                  {entry.mealSlot}
                                </span>
                              )}
                            </div>
                            {entry.type === "food" && (
                              <div className="text-[11px] font-mono text-[var(--fg-muted)] mt-0.5">
                                {entry.calories || 0} kcal • P {entry.proteinG || 0}g • C {entry.carbsG || 0}g • F {entry.fatG || 0}g
                              </div>
                            )}
                            {entry.type === "exercise" && (
                              <div className="text-[11px] font-mono text-sky-600 dark:text-sky-400 mt-0.5">
                                -{entry.calories || 0} kcal active burn
                              </div>
                            )}
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          {entry.type === "food" && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleAddMealAgain(entry)}
                                aria-label="Add meal again"
                                title="Add again today"
                                className="p-1.5 rounded-lg text-[var(--fg-muted)] hover:text-emerald-500 hover:bg-emerald-500/10 cursor-pointer"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSaveDishFromEntry(entry)}
                                aria-label="Save dish"
                                title="Save dish"
                                className="p-1.5 rounded-lg text-[var(--fg-muted)] hover:text-amber-500 hover:bg-amber-500/10 cursor-pointer"
                              >
                                <Bookmark className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleDeleteEntry(entry.id)}
                            aria-label="Delete entry"
                            className="p-1.5 rounded-lg text-[var(--fg-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}

            {diaryHasMore && (
              <button
                type="button"
                onClick={handleLoadMoreDiary}
                disabled={isLoadingDiary}
                className="w-full min-h-[44px] rounded-xl bg-[var(--surface-2)] hover:bg-[var(--line)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] cursor-pointer disabled:opacity-50"
              >
                {isLoadingDiary ? "Loading..." : "Load More (10 per page)"}
              </button>
            )}
          </div>
        )}

        {/* ======================= TAB 3: CHARTS ======================= */}
        {subTab === "charts" && (
          <div className="space-y-4">
            {/* Week Nav */}
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-3 flex items-center justify-between shadow-sm">
              <button
                type="button"
                onClick={() => setChartsWeekStart(addDaysToDateKey(chartsWeekStart, -7))}
                aria-label="Previous chart week"
                className="p-2 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--line)] text-[var(--fg)] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="text-sm font-black text-[var(--fg)]">{weeklyChartData.rangeLabel}</div>
              <button
                type="button"
                onClick={() => setChartsWeekStart(addDaysToDateKey(chartsWeekStart, 7))}
                aria-label="Next chart week"
                className="p-2 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--line)] text-[var(--fg)] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* KPI Row */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-3.5 text-center shadow-sm">
                <div className="text-[10px] font-mono uppercase text-[var(--fg-muted)]">Days Logged</div>
                <div className="text-xl font-black text-[var(--fg)] mt-1 tabular-nums">
                  {weeklyChartData.daysLoggedCount}/7
                </div>
              </div>
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-3.5 text-center shadow-sm">
                <div className="text-[10px] font-mono uppercase text-[var(--fg-muted)]">Daily Avg</div>
                <div className="text-xl font-black text-[#E10600] mt-1 tabular-nums">
                  {weeklyChartData.avgKcal}
                </div>
              </div>
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-3.5 text-center shadow-sm">
                <div className="text-[10px] font-mono uppercase text-[var(--fg-muted)]">Daily Goal</div>
                <div className="text-xl font-black text-[var(--accent-green)] mt-1 tabular-nums">
                  {hasCompleteProfile ? activeProfile.calorieTarget : "—"}
                </div>
              </div>
            </div>

            {/* Deduct Active Calories Toggle */}
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl px-4 py-3 flex items-center justify-between shadow-sm">
              <div>
                <div className="text-xs font-bold text-[var(--fg)]">Exercise Calories</div>
                <div className="text-[11px] text-[var(--fg-muted)]">
                  Exercise calories: {deductActive ? "Included" : "Not included"}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeductActive((v) => !v)}
                aria-pressed={deductActive}
                className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer ${
                  deductActive ? "bg-[#E10600]" : "bg-[var(--line)]"
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    deductActive ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            {/* Stacked 7-Day + AVG Macro Calorie Chart */}
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-4 space-y-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-[var(--fg)]">
                  Calorie &amp; Macro Breakdown
                </span>
                <div className="flex items-center gap-3 text-[10px] font-bold">
                  <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                    <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" /> Protein
                  </span>
                  <span className="flex items-center gap-1 text-amber-600 dark:text-amber-300">
                    <span className="w-2.5 h-2.5 rounded-xs bg-amber-400" /> Carbs
                  </span>
                  <span className="flex items-center gap-1 text-rose-600 dark:text-rose-400">
                    <span className="w-2.5 h-2.5 rounded-xs bg-rose-500" /> Fat
                  </span>
                </div>
              </div>

              <div className="relative h-56 pt-6 pb-7">
                {/* Horizontal Goal Line */}
                {hasCompleteProfile && (
                  <div
                    className="absolute inset-x-0 border-t border-dashed border-[var(--fg-muted)]/50 pointer-events-none flex justify-end"
                    style={{
                      bottom: `${28 + Math.min(180, (activeProfile.calorieTarget / weeklyChartData.maxScale) * 180)}px`
                    }}
                  >
                    <span className="text-[9px] font-mono text-[var(--fg-muted)] bg-[var(--surface)] px-1 -mt-2.5">
                      Goal {activeProfile.calorieTarget}
                    </span>
                  </div>
                )}

                <div className="h-full grid grid-cols-8 gap-2 items-end">
                  {[
                    ...weeklyChartData.days.map((d) => ({
                      key: d.dateKey,
                      label: d.label,
                      total: d.totalKcal,
                      p: d.pKcal,
                      c: d.cKcal,
                      f: d.fKcal,
                      isAvg: false
                    })),
                    {
                      key: "AVG",
                      label: "AVG",
                      total: weeklyChartData.avgKcal,
                      p: weeklyChartData.avgPKcal,
                      c: weeklyChartData.avgCKcal,
                      f: weeklyChartData.avgFKcal,
                      isAvg: true
                    }
                  ].map((col) => {
                    const hTotal = Math.round((col.total / weeklyChartData.maxScale) * 176);
                    const sum = Math.max(1, col.p + col.c + col.f);
                    const hP = col.total > 0 ? Math.round((col.p / sum) * hTotal) : 0;
                    const hC = col.total > 0 ? Math.round((col.c / sum) * hTotal) : 0;
                    const hF = Math.max(0, hTotal - hP - hC);
                    return (
                      <div key={col.key} className="flex flex-col items-center justify-end h-full">
                        <span className="text-[9px] font-mono text-[var(--fg-muted)] mb-1 tabular-nums">
                          {col.total > 0 ? col.total : ""}
                        </span>
                        <div
                          className={`w-full max-w-[26px] rounded-t-lg overflow-hidden flex flex-col-reverse bg-[var(--surface-2)] ${
                            col.isAvg ? "ring-1 ring-[#E10600]/60" : ""
                          }`}
                          style={{ height: `${Math.max(4, hTotal)}px` }}
                        >
                          <div className="bg-emerald-500 w-full" style={{ height: `${hP}px` }} />
                          <div className="bg-amber-400 w-full" style={{ height: `${hC}px` }} />
                          <div className="bg-rose-500 w-full" style={{ height: `${hF}px` }} />
                        </div>
                        <span
                          className={`text-[10px] font-bold mt-2 ${
                            col.isAvg ? "text-[#E10600]" : "text-[var(--fg-muted)]"
                          }`}
                        >
                          {col.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Export Data Button */}
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 flex items-center justify-between gap-3 shadow-sm">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--fg)]">Export Nutrition Data</p>
                <p className="text-[11px] text-[var(--fg-muted)]">
                  Download your logged meals, water, workouts &amp; weigh-ins as CSV
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportNutritionCsv}
                className="min-h-[42px] px-3.5 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--line)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[var(--primary)]" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>
        )}

        {/* ======================= TAB 4: GUIDE (PILLARS + NATURAL FOODS + CHALLENGES) ======================= */}
        {subTab === "guide" && (
          <SectionErrorBoundary resetKey="nutrition-guide" fallbackTitle="Something went wrong">
            <React.Suspense fallback={<div className="h-48 rounded-2xl bg-[var(--surface)] border border-[var(--line)]" />}>
              <NutritionGuideTab
                uid={uid}
                entries={rangeEntries}
                joinedChallengeIds={user?.nutritionChallengesJoined || []}
                onToggleJoinChallenge={async (chId) => {
                  const current = user?.nutritionChallengesJoined || [];
                  const next = current.includes(chId)
                    ? current.filter((id) => id !== chId)
                    : [...current, chId];
                  await updateProfileDetails({ nutritionChallengesJoined: next }).catch(() => {});
                }}
                onFoodLogged={refreshRangeEntries}
                onToast={showToast}
              />
            </React.Suspense>
          </SectionErrorBoundary>
        )}

        {/* ======================= TAB 5: SUGAR TRACKER ======================= */}
        {subTab === "sugar" && (
          <SectionErrorBoundary resetKey="nutrition-sugar" fallbackTitle="Something went wrong">
            <React.Suspense fallback={<div className="h-48 rounded-2xl bg-[var(--surface)] border border-[var(--line)]" />}>
              <SugarTrackerTab
                uid={uid}
                user={user}
                entries={rangeEntries}
                onUpdateUserProfile={updateProfileDetails}
                onEntriesChanged={refreshRangeEntries}
                onToast={showToast}
              />
            </React.Suspense>
          </SectionErrorBoundary>
        )}

        {/* ======================= TAB 6: 24/7 AI COACH ======================= */}
        {subTab === "coach" && (
          <SectionErrorBoundary resetKey="nutrition-coach" fallbackTitle="Something went wrong">
            <React.Suspense fallback={<div className="h-64 rounded-2xl bg-[var(--surface)] border border-[var(--line)]" />}>
              <AiCoachChatPanel
                uid={uid}
                user={user}
                coachContext={buildAiCoachUserContext({
                  user,
                  activeProgramId,
                  programProgress,
                  activityLogs,
                  weightLogs,
                  vitalsLogs,
                  nutritionEntries: rangeEntries
                })}
                nutritionEntries={rangeEntries}
                onLogMeal={async (meal) => {
                  const saved = await saveNutritionEntry(uid, {
                    type: "food",
                    date: selectedDate,
                    mealSlot: (meal.mealSlot as MealSlot) || "Lunch",
                    mealName: meal.dishName,
                    calories: Math.max(0, Math.round(meal.calories || 0)),
                    proteinG: Math.max(0, Math.round(meal.proteinG || 0)),
                    carbsG: Math.max(0, Math.round(meal.carbsG || 0)),
                    fatG: Math.max(0, Math.round(meal.fatG || 0)),
                    notes: "Logged via AI Coach"
                  });
                  setRangeEntries((prev) => [saved.entry, ...prev]);
                  dispatchDailyProgressUpdated();
                  showToast(`Logged "${saved.entry.mealName}" (${saved.entry.calories} kcal)`);
                }}
                onAddWater={async () => {
                  await handleAdjustWater(1);
                }}
                onOpenSettings={() => setView("settings")}
                onOpenWorkout={(viewName) => setView(viewName || "challenges")}
                onRequireUpgrade={() => redirectToUpgradePricing("24/7 AI Nutrition & Fitness Coach", setView)}
              />
            </React.Suspense>
          </SectionErrorBoundary>
        )}

        {/* ======================= PART 2: HEALTHY MEALS ======================= */}
        {subTab === "meals" && (
          <SectionErrorBoundary resetKey="nutrition-meals" fallbackTitle="Something went wrong">
            <React.Suspense fallback={<div className="h-48 rounded-2xl bg-[var(--surface)] border border-[var(--line)]" />}>
              <HealthyMealsPanel
                onQuickLog={(meal) => {
                  void saveNutritionEntry(uid, {
                    type: "food",
                    date: selectedDate,
                    mealSlot: "Lunch",
                    mealName: meal.name,
                    calories: Math.round(meal.calories),
                    proteinG: Math.round(meal.proteinG),
                    carbsG: Math.round(meal.carbsG),
                    fatG: Math.round(meal.fatG),
                    notes: "Estimated healthy meal idea"
                  }).then((saved) => {
                    setRangeEntries((prev) => [saved.entry, ...prev]);
                    dispatchDailyProgressUpdated();
                    showToast("Meal logged (Estimated)");
                  });
                }}
              />
            </React.Suspense>
          </SectionErrorBoundary>
        )}

        {/* ======================= PART 2: RECIPES & SHOPPING LIST ======================= */}
        {subTab === "recipes" && (
          <SectionErrorBoundary resetKey="nutrition-recipes" fallbackTitle="Something went wrong">
            <React.Suspense fallback={<div className="h-48 rounded-2xl bg-[var(--surface)] border border-[var(--line)]" />}>
              <RecipesPanel userId={uid} />
            </React.Suspense>
          </SectionErrorBoundary>
        )}

        {/* ======================= PART 2: LEARN ABOUT MACROS ======================= */}
        {subTab === "macros" && (
          <SectionErrorBoundary resetKey="nutrition-macros" fallbackTitle="Something went wrong">
            <React.Suspense fallback={<div className="h-48 rounded-2xl bg-[var(--surface)] border border-[var(--line)]" />}>
              <MacrosEducationPanel
                user={user}
                todayProteinG={dayTotals.proteinG}
                todayCarbsG={dayTotals.carbsG}
                todayFatG={dayTotals.fatG}
                targetProteinG={activeProfile?.proteinTargetG || 120}
                targetCarbsG={activeProfile?.carbsTargetG || 220}
                targetFatG={activeProfile?.fatTargetG || 65}
              />
            </React.Suspense>
          </SectionErrorBoundary>
        )}
        {/* ======================= MORE MENU (EXACTLY 4 ITEMS) ======================= */}
        {subTab === "more" && (
          <section className="space-y-3" aria-label="More Nutrition tools">
            <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] divide-y divide-[var(--line)] overflow-hidden">
              {[
                {
                  id: "recipes",
                  title: "Find Recipes",
                  subtitle: "Browse healthy meals and build your shopping list",
                  Icon: Utensils,
                  onClick: () => navigateNutritionTab("recipes")
                },
                {
                  id: "weight",
                  title: "Weight Tracker",
                  subtitle: user?.weight
                    ? `Current weight: ${formatWeightValue(user.weight)} · view trend & log`
                    : "Log your weigh-ins, goal weight & trend chart",
                  Icon: Scale,
                  onClick: () => navigateNutritionTab("weight")
                },
                {
                  id: "targets",
                  title: "Calorie and Macro Targets",
                  subtitle: `${activeProfile.calorieTarget} kcal · P ${activeProfile.proteinTargetG}g · C ${activeProfile.carbsTargetG}g · F ${activeProfile.fatTargetG}g`,
                  Icon: Target,
                  onClick: () => openTargetsModal()
                },
                {
                  id: "charts",
                  title: "Nutrition Charts",
                  subtitle: "Calories, macros and progress trends",
                  Icon: BarChart3,
                  onClick: () => navigateNutritionTab("charts")
                },
                {
                  id: "meals",
                  title: "Daily Meals",
                  subtitle: "Explore balanced daily meal ideas & quick-log",
                  Icon: Apple,
                  onClick: () => navigateNutritionTab("meals")
                }
              ].map(({ id, title, subtitle, Icon, onClick }) => (
                <button
                  key={id}
                  type="button"
                  onClick={onClick}
                  className="w-full min-h-[68px] px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-2)]/70 transition cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-center text-[var(--primary)] shrink-0">
                      <Icon className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[var(--fg)] leading-tight">{title}</p>
                      <p className="text-xs text-[var(--fg-muted)] truncate mt-0.5">{subtitle}</p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--fg-muted)] shrink-0" />
                </button>
              ))}
            </div>
          </section>
        )}

        {/* ======================= WEIGHT TRACKER ======================= */}
        {subTab === "weight" && (() => {
          const latestKg = weightEntries[0]?.weightKg ?? user?.weight ?? null;
          const goalKg = typeof user?.targetWeight === "number" && user.targetWeight > 0 ? user.targetWeight : null;
          const deltaKg = latestKg !== null && goalKg !== null ? Math.round((latestKg - goalKg) * 10) / 10 : null;
          const chronWeights = [...weightEntries]
            .slice(0, 20)
            .reverse()
            .filter((e): e is NutritionEntry & { weightKg: number } => typeof e.weightKg === "number");
          const chartValues = [
            ...chronWeights.map((e) => (weightUnit === "lb" ? kgToLbs(e.weightKg) : e.weightKg)),
            ...(goalKg !== null ? [weightUnit === "lb" ? kgToLbs(goalKg) : goalKg] : [])
          ];
          const minVal = chartValues.length > 0 ? Math.min(...chartValues) : 0;
          const maxVal = chartValues.length > 0 ? Math.max(...chartValues) : 100;
          const pad = Math.max(1, (maxVal - minVal) * 0.18);
          const lo = minVal - pad;
          const hi = maxVal + pad;
          const range = Math.max(0.5, hi - lo);
          const svgW = 320;
          const svgH = 140;
          const px = 22;
          const py = 18;
          const toX = (idx: number, len: number) =>
            len <= 1 ? svgW / 2 : px + (idx / (len - 1)) * (svgW - px * 2);
          const toY = (val: number) => py + (1 - (val - lo) / range) * (svgH - py * 2);
          const linePath = chronWeights
            .map((e, i) => {
              const v = weightUnit === "lb" ? kgToLbs(e.weightKg) : e.weightKg;
              return `${i === 0 ? "M" : "L"} ${toX(i, chronWeights.length).toFixed(1)} ${toY(v).toFixed(1)}`;
            })
            .join(" ");
          const goalDisplayVal = goalKg !== null ? (weightUnit === "lb" ? kgToLbs(goalKg) : goalKg) : null;

          return (
            <section className="space-y-3">
              {/* Current Weight + Unit Switch */}
              <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                    Current Weight
                  </p>
                  <div
                    role="group"
                    aria-label="Weight unit"
                    className="inline-flex rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-0.5"
                  >
                    {(["kg", "lb"] as const).map((unit) => (
                      <button
                        key={unit}
                        type="button"
                        onClick={() => switchWeightUnit(unit)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-black uppercase cursor-pointer transition-colors ${
                          weightUnit === unit
                            ? "bg-[var(--primary)] text-white"
                            : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                        }`}
                      >
                        {unit}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-3xl font-black text-[var(--fg)] tabular-nums leading-none">
                    {formatWeightValue(latestKg)}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (latestKg) {
                        setWeightKgInput(String(weightUnit === "lb" ? kgToLbs(latestKg) : latestKg));
                      }
                      setShowWeightModal(true);
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-[var(--primary)] hover:opacity-90 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Log Weight</span>
                  </button>
                </div>
              </div>

              {/* Goal Weight Card */}
              <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                      Goal Weight
                    </p>
                    <p className="text-xl font-black text-[var(--fg)] tabular-nums mt-0.5">
                      {goalKg !== null ? formatWeightValue(goalKg) : "Not set"}
                    </p>
                    {deltaKg !== null && (
                      <p className="text-xs font-semibold text-[var(--fg-muted)] mt-0.5 tabular-nums">
                        {Math.abs(deltaKg) < 0.2
                          ? "At your goal weight"
                          : deltaKg > 0
                          ? `${formatWeightValue(deltaKg)} to lose`
                          : `${formatWeightValue(Math.abs(deltaKg))} to gain`}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setGoalWeightInput(
                        goalKg !== null
                          ? String(weightUnit === "lb" ? kgToLbs(goalKg) : goalKg)
                          : ""
                      );
                      setIsEditingGoalWeight((prev) => !prev);
                    }}
                    className="min-h-[38px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] cursor-pointer shrink-0"
                  >
                    {isEditingGoalWeight ? "Cancel" : goalKg !== null ? "Edit Goal" : "Set Goal"}
                  </button>
                </div>

                {isEditingGoalWeight && (
                  <form onSubmit={handleSaveGoalWeight} className="flex items-center gap-2 pt-2 border-t border-[var(--line)]">
                    <input
                      type="number"
                      step="0.1"
                      min={weightUnit === "lb" ? 66 : 30}
                      max={weightUnit === "lb" ? 551 : 250}
                      value={goalWeightInput}
                      onChange={(e) => setGoalWeightInput(e.target.value)}
                      placeholder={`Goal (${weightUnit})`}
                      className="flex-1 min-h-[42px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm font-bold text-[var(--fg)] tabular-nums"
                    />
                    <button
                      type="submit"
                      disabled={isSavingGoalWeight}
                      className="min-h-[42px] px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
                    >
                      {isSavingGoalWeight ? "Saving..." : "Save"}
                    </button>
                  </form>
                )}
              </div>

              {/* Weight Trend Chart */}
              <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-black uppercase tracking-wider text-[var(--fg)]">
                    Weight Trend
                  </h2>
                  {chronWeights.length >= 2 && (
                    <span className="text-[11px] font-semibold text-[var(--fg-muted)] tabular-nums">
                      Last {chronWeights.length} weigh-ins ({weightUnit})
                    </span>
                  )}
                </div>

                {chronWeights.length < 2 ? (
                  <div className="p-5 rounded-xl bg-[var(--surface-2)] border border-dashed border-[var(--line)] text-center space-y-1">
                    <p className="text-sm font-bold text-[var(--fg)]">Trend chart needs 2+ weigh-ins</p>
                    <p className="text-xs text-[var(--fg-muted)]">
                      Log another weigh-in to visualize your progress line{goalKg !== null ? " against your goal." : "."}
                    </p>
                  </div>
                ) : (
                  <div className="w-full overflow-hidden">
                    <svg
                      viewBox={`0 0 ${svgW} ${svgH}`}
                      className="w-full h-36 overflow-visible"
                      role="img"
                      aria-label={`Weight trend chart in ${weightUnit}`}
                    >
                      {goalDisplayVal !== null && (
                        <>
                          <line
                            x1={px}
                            x2={svgW - px}
                            y1={toY(goalDisplayVal)}
                            y2={toY(goalDisplayVal)}
                            stroke="var(--accent-green)"
                            strokeWidth="1.5"
                            strokeDasharray="4 4"
                          />
                          <text
                            x={svgW - px}
                            y={Math.max(10, toY(goalDisplayVal) - 4)}
                            textAnchor="end"
                            fontSize="9"
                            fill="var(--accent-green)"
                            fontWeight="700"
                          >
                            Goal {goalDisplayVal}
                          </text>
                        </>
                      )}
                      <path
                        d={linePath}
                        fill="none"
                        stroke="var(--primary)"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {chronWeights.map((e, i) => {
                        const v = weightUnit === "lb" ? kgToLbs(e.weightKg) : e.weightKg;
                        const cx = toX(i, chronWeights.length);
                        const cy = toY(v);
                        return (
                          <circle
                            key={e.id}
                            cx={cx}
                            cy={cy}
                            r={i === chronWeights.length - 1 ? 4.5 : 3}
                            fill="var(--primary)"
                            stroke="var(--surface)"
                            strokeWidth="1.5"
                          />
                        );
                      })}
                    </svg>
                    <div className="flex items-center justify-between text-[10px] font-mono text-[var(--fg-muted)] px-1">
                      <span>{formatShortDayHeader(chronWeights[0].date)}</span>
                      <span>
                        Range: {Math.round(minVal * 10) / 10}–{Math.round(maxVal * 10) / 10} {weightUnit}
                      </span>
                      <span>{formatShortDayHeader(chronWeights[chronWeights.length - 1].date)}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Recent Weigh-Ins */}
              <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-2.5">
                <h2 className="text-xs font-black uppercase tracking-wider text-[var(--fg)]">
                  Recent Weigh-Ins
                </h2>
                {weightEntries.length === 0 ? (
                  <div className="p-5 rounded-xl bg-[var(--surface-2)] border border-dashed border-[var(--line)] text-center space-y-1">
                    <p className="text-sm font-bold text-[var(--fg)]">No weight logs yet</p>
                    <p className="text-xs text-[var(--fg-muted)]">
                      Tap Log Weight to record your first check-in and keep your calorie goals accurate.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--line)]">
                    {weightEntries.slice(0, 12).map((entry) => (
                      <div key={entry.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[var(--fg)] tabular-nums">
                            {formatWeightValue(entry.weightKg)}
                          </p>
                          {entry.notes && (
                            <p className="text-xs text-[var(--fg-muted)] truncate">{entry.notes}</p>
                          )}
                        </div>
                        <span className="text-xs font-mono text-[var(--fg-muted)] shrink-0">
                          {formatShortDayHeader(entry.date)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          );
        })()}
      </div>

      {/* Note: ModuleShell owns the single fixed 5-item bottom menu (Home, Diary, +, Charts, More). */}
      {/* Guide & Sugar components/data remain intact in the repository and removed from menus per Phase 8. */}

      {showBarcodeModal && (
        <React.Suspense fallback={null}>
          <BarcodeScannerModal
            open={showBarcodeModal}
            onClose={() => setShowBarcodeModal(false)}
            onLogFood={(meal) => {
              void saveNutritionEntry(uid, {
                type: "food",
                date: selectedDate,
                mealSlot: "Snack",
                mealName: meal.name,
                calories: Math.round(meal.calories),
                proteinG: Math.round(meal.proteinG),
                carbsG: Math.round(meal.carbsG),
                fatG: Math.round(meal.fatG),
                notes: "Scanned via Open Food Facts barcode lookup"
              }).then((saved) => {
                setRangeEntries((prev) => [saved.entry, ...prev]);
                dispatchDailyProgressUpdated();
                showToast("Scanned food added to diary");
              });
            }}
          />
        </React.Suspense>
      )}

      {swapSheetTarget && (
        <React.Suspense fallback={null}>
          <MacroMealSwapSheet
            open={Boolean(swapSheetTarget)}
            onClose={() => setSwapSheetTarget(null)}
            slot={swapSheetTarget.slot}
            currentDishName={swapSheetTarget.currentDishName}
            remainingTargets={{
              calories: Math.max(0, Math.round(activeProfile.calorieTarget - dayTotals.foodCalories)),
              proteinG: Math.max(0, Math.round(activeProfile.proteinTargetG - dayTotals.proteinG)),
              carbsG: Math.max(0, Math.round(activeProfile.carbsTargetG - dayTotals.carbsG)),
              fatG: Math.max(0, Math.round(activeProfile.fatTargetG - dayTotals.fatG)),
            }}
            loggedToday={dayEntries
              .filter((e) => e.type === "food")
              .map((e) => ({
                mealSlot: e.mealSlot,
                mealName: e.mealName,
                calories: e.calories || 0,
                proteinG: e.proteinG || 0,
                carbsG: e.carbsG || 0,
                fatG: e.fatG || 0,
              }))}
            user={user}
            isWorkoutDay={isWorkoutDayToday}
            workoutTitle={todayWorkoutTitle}
            onSelectAsNextMeal={(meal) => {
              setSwappedNextMeal(meal);
              showToast(`Updated ${meal.slot} pick to "${meal.dishName}"`);
            }}
            onLogSwapMeal={async (meal) => {
              const saved = await saveNutritionEntry(uid, {
                type: "food",
                date: selectedDate || todayKey,
                mealSlot: meal.slot,
                mealName: meal.dishName,
                calories: Math.round(meal.calories),
                proteinG: Math.round(meal.proteinG),
                carbsG: Math.round(meal.carbsG),
                fatG: Math.round(meal.fatG),
                notes: meal.localNote || "Logged via Macro Meal Swap"
              });
              setRangeEntries((prev) => [saved.entry, ...prev]);
              if (subTab === "diary") {
                setDiaryEntries((prev) => [saved.entry, ...prev]);
              }
              dispatchDailyProgressUpdated();
              showToast(`Logged "${saved.entry.mealName}" (${saved.entry.calories} kcal)`);
            }}
            onOpenCamera={(slot) => openFoodCamera(slot)}
          />
        </React.Suspense>
      )}

      {/* ======================= + ACTION MENU OVERLAY ======================= */}
      {showAddMenu && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
          onClick={() => setShowAddMenu(false)}
        >
          <div
            className="w-full max-w-sm bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black uppercase tracking-wider text-[var(--fg)]">Quick Log</h3>
              <button
                type="button"
                onClick={() => setShowAddMenu(false)}
                className="w-8 h-8 rounded-full bg-[var(--surface-2)] flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => openFoodCamera(cameraDefaultSlot)}
                className="p-4 rounded-2xl bg-[#E10600]/10 hover:bg-[#E10600]/20 border border-[#E10600]/35 flex flex-col items-center gap-2 cursor-pointer"
              >
                <Camera className="w-6 h-6 text-[#E10600]" />
                <span className="text-xs font-black text-[var(--fg)]">Food (Camera)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddMenu(false);
                  setShowExerciseModal(true);
                }}
                className="p-4 rounded-2xl bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/35 flex flex-col items-center gap-2 cursor-pointer"
              >
                <Dumbbell className="w-6 h-6 text-sky-500" />
                <span className="text-xs font-black text-[var(--fg)]">Exercise</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddMenu(false);
                  void handleAdjustWater(1);
                }}
                className="p-4 rounded-2xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/35 flex flex-col items-center gap-2 cursor-pointer"
              >
                <Droplet className="w-6 h-6 text-cyan-500" />
                <span className="text-xs font-black text-[var(--fg)]">Water (+250ml)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddMenu(false);
                  setShowWeightModal(true);
                }}
                className="p-4 rounded-2xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/35 flex flex-col items-center gap-2 cursor-pointer"
              >
                <Scale className="w-6 h-6 text-[var(--accent-green)]" />
                <span className="text-xs font-black text-[var(--fg)]">Weight</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================= FULLSCREEN REAR MEAL CAMERA FLOW ======================= */}
      {showFoodCameraFlow && (
        <div className="fixed inset-0 z-[130] bg-[var(--bg)] text-[var(--fg)] flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--line)] bg-[var(--surface)]">
            <button
              type="button"
              onClick={() => {
                stopMealCameraStream();
                setShowFoodCameraFlow(false);
              }}
              aria-label="Close meal camera"
              className="w-10 h-10 rounded-full bg-[var(--surface-2)] flex items-center justify-center text-[var(--fg)] cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <h2 className="text-sm font-black uppercase tracking-wider text-[var(--header-color)]">
              {mealDraft ? "Confirm Meal Nutrition" : capturedPhoto ? "Review Meal Photo" : "Snap Meal"}
            </h2>
            <div className="w-10" />
          </div>

          <input
            ref={mealFileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleMealFilePick}
            className="hidden"
          />

          <div className="flex-1 overflow-y-auto p-4 max-w-xl w-full mx-auto space-y-4">
            {!capturedPhoto && !mealDraft && (
              <div className="space-y-4">
                <div className="relative aspect-[3/4] max-h-[58vh] w-full rounded-3xl overflow-hidden bg-black border border-[var(--line)] flex items-center justify-center">
                  {cameraStreamError ? (
                    <div className="p-6 text-center space-y-3">
                      <Camera className="w-10 h-10 text-[#E10600] mx-auto" />
                      <p className="text-xs text-neutral-300 leading-relaxed">{cameraStreamError}</p>
                    </div>
                  ) : (
                    <>
                      <video
                        ref={mealVideoRef}
                        autoPlay
                        playsInline
                        muted
                        className="w-full h-full object-cover"
                      />
                      {isStartingMealCam && (
                        <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center gap-2">
                          <RefreshCw className="w-6 h-6 text-[#E10600] animate-spin" />
                          <span className="text-xs font-mono text-neutral-300">Starting Rear Camera...</span>
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div className="flex flex-col gap-2.5">
                  {!cameraStreamError && (
                    <button
                      type="button"
                      onClick={handleCaptureVideoMeal}
                      className="w-full min-h-[52px] rounded-2xl bg-[#E10600] hover:bg-red-600 text-white text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-[#E10600]/30 cursor-pointer"
                    >
                      <Camera className="w-5 h-5" />
                      <span>Capture Meal Photo</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => mealFileInputRef.current?.click()}
                    className="w-full min-h-[46px] rounded-2xl bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ImageIcon className="w-4 h-4 text-[var(--fg-muted)]" />
                    <span>Choose Photo / Device Camera</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopMealCameraStream();
                      setMealDraft({
                        mealName: `${mealSlotInput} Meal`,
                        ingredientsText: "",
                        calories: 400,
                        proteinG: 25,
                        carbsG: 45,
                        fatG: 12,
                        fiberG: 5
                      });
                    }}
                    className="w-full min-h-[40px] rounded-xl text-xs font-semibold text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer"
                  >
                    Enter meal manually without photo
                  </button>
                </div>
              </div>
            )}

            {capturedPhoto && !mealDraft && (
              <div className="space-y-4">
                <div className="relative rounded-2xl overflow-hidden border border-[var(--line)] bg-black">
                  <img
                    src={capturedPhoto.dataUrl}
                    alt="Meal preview"
                    className="w-full max-h-64 object-contain"
                  />
                  <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/75 text-[10px] font-mono text-neutral-300">
                    {Math.round(capturedPhoto.byteLength / 1024)} KB JPEG
                  </span>
                </div>

                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)] block mb-1.5">
                    Meal Slot
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {MEAL_SLOTS.map((slot) => (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setMealSlotInput(slot)}
                        className={`min-h-[40px] rounded-xl text-xs font-bold border cursor-pointer ${
                          mealSlotInput === slot
                            ? "bg-[#E10600] border-[#E10600] text-white"
                            : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg-muted)]"
                        }`}
                      >
                        {slot}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)] block mb-1.5">
                    Notes (optional)
                  </label>
                  <input
                    type="text"
                    value={mealNotesInput}
                    onChange={(e) => setMealNotesInput(e.target.value)}
                    placeholder="e.g., Jollof rice with grilled chicken and plantain"
                    className="afh-input w-full min-h-[44px] px-3.5 rounded-xl text-sm"
                  />
                </div>

                <div className="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setCapturedPhoto(null)}
                    className="min-h-[48px] px-4 rounded-2xl bg-[var(--surface-2)] hover:bg-[var(--line)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] cursor-pointer"
                  >
                    Retake
                  </button>
                  <button
                    type="button"
                    disabled={isAnalyzingMeal}
                    onClick={handleAnalyzeAndPrepareSave}
                    className="flex-1 min-h-[48px] rounded-2xl bg-[#E10600] hover:bg-red-600 text-white text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>{isAnalyzingMeal ? "Analyzing Meal..." : "Analyze & Save"}</span>
                  </button>
                </div>
              </div>
            )}

            {mealDraft && (
              <div className="space-y-4">
                {mealAnalyzeNotice && (
                  <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300">
                    {mealAnalyzeNotice}
                  </div>
                )}

                <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 space-y-3 shadow-sm">
                  <div>
                    <label className="text-[11px] font-bold uppercase text-[var(--fg-muted)] block mb-1">
                      Meal Name
                    </label>
                    <input
                      type="text"
                      value={mealDraft.mealName}
                      onChange={(e) => setMealDraft({ ...mealDraft, mealName: e.target.value })}
                      className="afh-input w-full min-h-[42px] px-3 rounded-xl text-sm font-bold"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold uppercase text-[var(--fg-muted)] block mb-1">
                      Ingredients (comma separated)
                    </label>
                    <input
                      type="text"
                      value={mealDraft.ingredientsText}
                      onChange={(e) => setMealDraft({ ...mealDraft, ingredientsText: e.target.value })}
                      placeholder="e.g., Rice, Grilled Chicken, Tomatoes"
                      className="afh-input w-full min-h-[40px] px-3 rounded-xl text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {[
                      { key: "calories", label: "Calories (kcal)" },
                      { key: "proteinG", label: "Protein (g)" },
                      { key: "carbsG", label: "Carbs (g)" },
                      { key: "fatG", label: "Fat (g)" },
                      { key: "fiberG", label: "Fiber (g)" }
                    ].map((field) => (
                      <div key={field.key}>
                        <label className="text-[10px] font-mono uppercase text-[var(--fg-muted)] block mb-1">
                          {field.label}
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={(mealDraft as any)[field.key]}
                          onChange={(e) =>
                            setMealDraft({
                              ...mealDraft,
                              [field.key]: Math.max(0, Number(e.target.value) || 0)
                            })
                          }
                          className="afh-input w-full min-h-[40px] px-3 rounded-xl text-sm font-bold tabular-nums"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isSavingEntry}
                  onClick={handleConfirmSaveMeal}
                  className="w-full min-h-[48px] rounded-2xl bg-[#E10600] hover:bg-red-600 text-white text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  <span>{isSavingEntry ? "Saving..." : `Save to ${mealSlotInput}`}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ======================= EXERCISE MODAL ======================= */}
      {showExerciseModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveExercise}
            className="w-full max-w-sm bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black uppercase text-[var(--fg)] flex items-center gap-2">
                <Dumbbell className="w-4 h-4 text-sky-500" />
                Log Active Exercise
              </h3>
              <button
                type="button"
                onClick={() => setShowExerciseModal(false)}
                className="w-8 h-8 rounded-full bg-[var(--surface-2)] flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-[var(--fg-muted)] block mb-1">Activity Name</label>
                <input
                  type="text"
                  value={exerciseNameInput}
                  onChange={(e) => setExerciseNameInput(e.target.value)}
                  placeholder="e.g., 5km Run / Strength Circuit"
                  className="afh-input w-full min-h-[42px] px-3 rounded-xl text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-bold text-[var(--fg-muted)] block mb-1">Calories Burned</label>
                  <input
                    type="number"
                    min={1}
                    value={exerciseCaloriesInput}
                    onChange={(e) => setExerciseCaloriesInput(e.target.value)}
                    className="afh-input w-full min-h-[42px] px-3 rounded-xl text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-[var(--fg-muted)] block mb-1">Minutes</label>
                  <input
                    type="number"
                    min={1}
                    value={exerciseDurationInput}
                    onChange={(e) => setExerciseDurationInput(e.target.value)}
                    className="afh-input w-full min-h-[42px] px-3 rounded-xl text-sm font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="text-[11px] font-bold text-[var(--fg-muted)] block mb-1">Notes</label>
                <input
                  type="text"
                  value={exerciseNotesInput}
                  onChange={(e) => setExerciseNotesInput(e.target.value)}
                  placeholder="Optional notes"
                  className="afh-input w-full min-h-[40px] px-3 rounded-xl text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSavingEntry}
              className="w-full min-h-[46px] rounded-2xl bg-[#E10600] hover:bg-red-600 text-white text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
            >
              {isSavingEntry ? "Saving..." : "Save Exercise"}
            </button>
          </form>
        </div>
      )}

      {/* ======================= WEIGHT MODAL ======================= */}
      {showWeightModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveWeight}
            className="w-full max-w-sm bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black uppercase text-[var(--fg)] flex items-center gap-2">
                <Scale className="w-4 h-4 text-[var(--accent-green)]" />
                Log Weight
              </h3>
              <button
                type="button"
                onClick={() => setShowWeightModal(false)}
                className="w-8 h-8 rounded-full bg-[var(--surface-2)] flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--fg-muted)]">
              Updating your weight automatically recalculates your calorie, protein &amp; water goals.
            </p>
            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-[var(--fg-muted)]">
                    Weight ({weightUnit})
                  </label>
                  <div className="inline-flex rounded-lg bg-[var(--surface-2)] border border-[var(--line)] p-0.5">
                    {(["kg", "lb"] as const).map((unit) => (
                      <button
                        key={unit}
                        type="button"
                        onClick={() => switchWeightUnit(unit)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase cursor-pointer ${
                          weightUnit === unit
                            ? "bg-[var(--primary)] text-white"
                            : "text-[var(--fg-muted)]"
                        }`}
                      >
                        {unit}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  step="0.1"
                  min={weightUnit === "lb" ? 66 : 30}
                  max={weightUnit === "lb" ? 551 : 250}
                  value={weightKgInput}
                  onChange={(e) => setWeightKgInput(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-base font-black text-[var(--fg)] tabular-nums"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-[var(--fg-muted)] block mb-1">Notes</label>
                <input
                  type="text"
                  value={weightNotesInput}
                  onChange={(e) => setWeightNotesInput(e.target.value)}
                  placeholder="Morning weigh-in"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs text-[var(--fg)]"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={isSavingEntry}
              className="w-full min-h-[46px] rounded-2xl bg-[var(--primary)] hover:opacity-90 text-white text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
            >
              {isSavingEntry ? "Saving..." : "Save Weight & Recalibrate"}
            </button>
          </form>
        </div>
      )}

      {/* ======================= TARGETS MODAL (GUIDED + MANUAL) ======================= */}
      {showTargetsModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black uppercase text-[var(--fg)] flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[var(--primary)]" />
                Daily Nutrition Targets
              </h3>
              <button
                type="button"
                onClick={() => setShowTargetsModal(false)}
                aria-label="Close targets modal"
                className="w-8 h-8 rounded-full bg-[var(--surface-2)] flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-1">
              <button
                type="button"
                onClick={() => {
                  setTargetsModalMode("guided");
                  setGuidedStep(1);
                }}
                className={`py-2 rounded-lg text-xs font-bold cursor-pointer ${
                  targetsModalMode === "guided"
                    ? "bg-[var(--primary)] text-white"
                    : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                }`}
              >
                Guided Setup
              </button>
              <button
                type="button"
                onClick={() => setTargetsModalMode("manual")}
                className={`py-2 rounded-lg text-xs font-bold cursor-pointer ${
                  targetsModalMode === "manual"
                    ? "bg-[var(--primary)] text-white"
                    : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                }`}
              >
                Manual Targets
              </button>
            </div>

            {targetsModalMode === "guided" ? (
              <div className="space-y-4">
                <div className="flex items-center gap-1.5" aria-label={`Step ${guidedStep} of 3`}>
                  {[1, 2, 3].map((step) => (
                    <div
                      key={step}
                      className={`h-1.5 flex-1 rounded-full ${
                        step <= guidedStep ? "bg-[var(--primary)]" : "bg-[var(--line)]"
                      }`}
                    />
                  ))}
                </div>

                {guidedStep === 1 && (
                  <div className="space-y-3">
                    <div>
                      <p className="text-xs font-bold text-[var(--fg)] mb-2">1. What is your main goal?</p>
                      <div className="grid grid-cols-3 gap-2">
                        {([
                          { key: "lose", label: "Lose fat" },
                          { key: "maintain", label: "Maintain" },
                          { key: "gain", label: "Build muscle" }
                        ] as Array<{ key: NutritionGoalKey; label: string }>).map((opt) => (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => setGuidedForm((prev) => ({ ...prev, goal: opt.key }))}
                            className={`py-3 px-2 rounded-xl text-xs font-bold border cursor-pointer ${
                              guidedForm.goal === opt.key
                                ? "bg-[var(--primary)] border-[var(--primary)] text-white"
                                : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg)]"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {guidedForm.goal !== "maintain" && (
                      <div>
                        <p className="text-xs font-bold text-[var(--fg)] mb-2">Choose your pace</p>
                        <div className="grid grid-cols-3 gap-2">
                          {([
                            { key: "slow", label: "Slow" },
                            { key: "steady", label: "Steady" },
                            { key: "fast", label: "Focused" }
                          ] as Array<{ key: NutritionPaceKey; label: string }>).map((opt) => (
                            <button
                              key={opt.key}
                              type="button"
                              onClick={() => setGuidedForm((prev) => ({ ...prev, pace: opt.key }))}
                              className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${
                                guidedForm.pace === opt.key
                                  ? "bg-[var(--fg)] border-[var(--fg)] text-[var(--bg)]"
                                  : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg-muted)]"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {guidedStep === 2 && (
                  <div className="space-y-3">
                    <p className="text-xs font-bold text-[var(--fg)]">2. Tell us your current measurements</p>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-semibold text-[var(--fg-muted)]">
                            Weight ({weightUnit})
                          </label>
                          <button
                            type="button"
                            onClick={() => switchWeightUnit(weightUnit === "kg" ? "lb" : "kg")}
                            className="text-[10px] font-bold text-[var(--primary)] cursor-pointer"
                          >
                            Use {weightUnit === "kg" ? "lb" : "kg"}
                          </button>
                        </div>
                        <input
                          type="number"
                          step="0.1"
                          value={guidedForm.weightInput}
                          onChange={(e) =>
                            setGuidedForm((prev) => ({ ...prev, weightInput: e.target.value }))
                          }
                          placeholder={weightUnit === "lb" ? "165" : "75"}
                          className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm font-bold text-[var(--fg)] tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-[var(--fg-muted)] block mb-1">
                          Height (cm)
                        </label>
                        <input
                          type="number"
                          value={guidedForm.heightCm}
                          onChange={(e) =>
                            setGuidedForm((prev) => ({ ...prev, heightCm: e.target.value }))
                          }
                          placeholder="175"
                          className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm font-bold text-[var(--fg)] tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-[var(--fg-muted)] block mb-1">
                          Age
                        </label>
                        <input
                          type="number"
                          min={12}
                          max={100}
                          value={guidedForm.age}
                          onChange={(e) =>
                            setGuidedForm((prev) => ({ ...prev, age: e.target.value }))
                          }
                          placeholder="28"
                          className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm font-bold text-[var(--fg)] tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-[var(--fg-muted)] block mb-1">
                          Gender
                        </label>
                        <select
                          value={guidedForm.gender}
                          onChange={(e) =>
                            setGuidedForm((prev) => ({ ...prev, gender: e.target.value }))
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm font-bold text-[var(--fg)]"
                        >
                          <option value="Male">Male</option>
                          <option value="Female">Female</option>
                          <option value="Prefer not to say">Other</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {guidedStep === 3 && (
                  <div className="space-y-3">
                    <p className="text-xs font-bold text-[var(--fg)]">3. Activity level &amp; your targets</p>
                    <div className="space-y-1.5">
                      {ACTIVITY_OPTIONS.map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() =>
                            setGuidedForm((prev) => ({ ...prev, activityLevel: opt.key }))
                          }
                          className={`w-full text-left rounded-xl p-2.5 border cursor-pointer transition-colors ${
                            guidedForm.activityLevel === opt.key
                              ? "bg-[var(--surface-2)] border-[var(--primary)]"
                              : "bg-[var(--surface)] border-[var(--line)]"
                          }`}
                        >
                          <p className="text-xs font-bold text-[var(--fg)]">{opt.label}</p>
                          <p className="text-[11px] text-[var(--fg-muted)]">{opt.description}</p>
                        </button>
                      ))}
                    </div>

                    {guidedPreviewTargets ? (
                      <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] p-3.5 space-y-2">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent-green)]">
                          Calculated Daily Target
                        </p>
                        <p className="text-2xl font-black text-[var(--fg)] tabular-nums">
                          {guidedPreviewTargets.calorieTarget} kcal
                        </p>
                        <div className="grid grid-cols-4 gap-2 text-center pt-1">
                          <div>
                            <p className="text-[10px] text-[var(--fg-muted)]">Protein</p>
                            <p className="text-xs font-bold text-[var(--fg)] tabular-nums">
                              {guidedPreviewTargets.proteinTargetG}g
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-[var(--fg-muted)]">Carbs</p>
                            <p className="text-xs font-bold text-[var(--fg)] tabular-nums">
                              {guidedPreviewTargets.carbsTargetG}g
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-[var(--fg-muted)]">Fat</p>
                            <p className="text-xs font-bold text-[var(--fg)] tabular-nums">
                              {guidedPreviewTargets.fatTargetG}g
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-[var(--fg-muted)]">Water</p>
                            <p className="text-xs font-bold text-[var(--fg)] tabular-nums">
                              {guidedPreviewTargets.waterTargetGlasses} gl
                            </p>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3 text-xs text-[var(--fg-muted)]">
                        Go back to Step 2 and enter valid weight, height, and age to calculate your targets.
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--line)]">
                  <button
                    type="button"
                    disabled={guidedStep === 1}
                    onClick={() => setGuidedStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3) : 1))}
                    className="min-h-[44px] px-4 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] cursor-pointer disabled:opacity-40"
                  >
                    Back
                  </button>
                  {guidedStep < 3 ? (
                    <button
                      type="button"
                      onClick={() => setGuidedStep((prev) => (prev < 3 ? ((prev + 1) as 1 | 2 | 3) : 3))}
                      className="min-h-[44px] px-5 rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
                    >
                      Next
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!guidedPreviewTargets}
                      onClick={() => void handleSaveGuidedTargets()}
                      className="min-h-[44px] px-5 rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-40"
                    >
                      Use These Targets
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleSaveTargets} className="space-y-4">
                <div className="grid grid-cols-3 gap-2">
                  {(["lose", "maintain", "gain"] as NutritionGoalKey[]).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => {
                        const recalc = recalculateNutritionProfileForUser(user || {}, undefined, { goal: g });
                        setTargetForm({
                          goal: g,
                          calorieTarget: String(recalc.calorieTarget),
                          proteinTargetG: String(recalc.proteinTargetG),
                          carbsTargetG: String(recalc.carbsTargetG),
                          fatTargetG: String(recalc.fatTargetG),
                          waterTargetGlasses: String(recalc.waterTargetGlasses)
                        });
                      }}
                      className={`py-2 rounded-xl text-xs font-bold uppercase border cursor-pointer ${
                        targetForm.goal === g
                          ? "bg-[var(--primary)] border-[var(--primary)] text-white"
                          : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg-muted)]"
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {[
                    { key: "calorieTarget", label: "Daily Calories" },
                    { key: "waterTargetGlasses", label: "Water (250ml glasses)" },
                    { key: "proteinTargetG", label: "Protein (g)" },
                    { key: "carbsTargetG", label: "Carbs (g)" },
                    { key: "fatTargetG", label: "Fat (g)" }
                  ].map((item) => (
                    <div key={item.key}>
                      <label className="text-[10px] font-mono uppercase text-[var(--fg-muted)] block mb-1">
                        {item.label}
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={(targetForm as any)[item.key]}
                        onChange={(e) =>
                          setTargetForm({ ...targetForm, [item.key]: e.target.value })
                        }
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm font-bold text-[var(--fg)] tabular-nums"
                      />
                    </div>
                  ))}
                </div>

                <button
                  type="submit"
                  className="w-full min-h-[46px] rounded-2xl bg-[var(--primary)] hover:opacity-90 text-white text-xs font-black uppercase tracking-wider cursor-pointer"
                >
                  Save Targets
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ======================= EDIT ENTRY MODAL ======================= */}
      {editingEntry && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleUpdateEditedEntry}
            className="w-full max-w-sm bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black uppercase text-[var(--fg)]">Edit Entry</h3>
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="w-8 h-8 rounded-full bg-[var(--surface-2)] flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editingEntry.type === "food" && (
              <div className="space-y-3">
                <div>
                  <label className="text-[11px] text-[var(--fg-muted)] block mb-1">Meal Name</label>
                  <input
                    type="text"
                    value={editingEntry.mealName || ""}
                    onChange={(e) => setEditingEntry({ ...editingEntry, mealName: e.target.value })}
                    className="afh-input w-full min-h-[40px] px-3 rounded-xl text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-[var(--fg-muted)] block mb-1">Calories</label>
                    <input
                      type="number"
                      value={editingEntry.calories ?? 0}
                      onChange={(e) =>
                        setEditingEntry({ ...editingEntry, calories: Number(e.target.value) || 0 })
                      }
                      className="afh-input w-full min-h-[40px] px-3 rounded-xl text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-[var(--fg-muted)] block mb-1">Protein (g)</label>
                    <input
                      type="number"
                      value={editingEntry.proteinG ?? 0}
                      onChange={(e) =>
                        setEditingEntry({ ...editingEntry, proteinG: Number(e.target.value) || 0 })
                      }
                      className="afh-input w-full min-h-[40px] px-3 rounded-xl text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-[var(--fg-muted)] block mb-1">Carbs (g)</label>
                    <input
                      type="number"
                      value={editingEntry.carbsG ?? 0}
                      onChange={(e) =>
                        setEditingEntry({ ...editingEntry, carbsG: Number(e.target.value) || 0 })
                      }
                      className="afh-input w-full min-h-[40px] px-3 rounded-xl text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-[var(--fg-muted)] block mb-1">Fat (g)</label>
                    <input
                      type="number"
                      value={editingEntry.fatG ?? 0}
                      onChange={(e) =>
                        setEditingEntry({ ...editingEntry, fatG: Number(e.target.value) || 0 })
                      }
                      className="afh-input w-full min-h-[40px] px-3 rounded-xl text-sm"
                    />
                  </div>
                </div>
              </div>
            )}

            {editingEntry.type === "exercise" && (
              <div className="space-y-3">
                <div>
                  <label className="text-[11px] text-[var(--fg-muted)] block mb-1">Exercise Name</label>
                  <input
                    type="text"
                    value={editingEntry.exerciseName || ""}
                    onChange={(e) =>
                      setEditingEntry({ ...editingEntry, exerciseName: e.target.value })
                    }
                    className="afh-input w-full min-h-[40px] px-3 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[var(--fg-muted)] block mb-1">Calories Burned</label>
                  <input
                    type="number"
                    value={editingEntry.calories ?? 0}
                    onChange={(e) =>
                      setEditingEntry({ ...editingEntry, calories: Number(e.target.value) || 0 })
                    }
                    className="afh-input w-full min-h-[40px] px-3 rounded-xl text-sm"
                  />
                </div>
              </div>
            )}

            {editingEntry.type === "weight" && (
              <div>
                <label className="text-[11px] text-[var(--fg-muted)] block mb-1">Weight (kg)</label>
                <input
                  type="number"
                  step="0.1"
                  value={editingEntry.weightKg ?? ""}
                  onChange={(e) =>
                    setEditingEntry({
                      ...editingEntry,
                      weightKg: e.target.value ? Number(e.target.value) : undefined
                    })
                  }
                  className="afh-input w-full min-h-[40px] px-3 rounded-xl text-sm"
                />
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleDeleteEntry(editingEntry.id)}
                className="min-h-[44px] px-4 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs font-bold text-rose-600 dark:text-rose-400 cursor-pointer"
              >
                Delete
              </button>
              <button
                type="submit"
                disabled={isSavingEntry}
                className="flex-1 min-h-[44px] rounded-xl bg-[#E10600] hover:bg-red-600 text-white text-xs font-black uppercase cursor-pointer"
              >
                {isSavingEntry ? "Saving..." : "Update Entry"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Preserved Legacy Camera Modal inside Legacy Suite */}
      {showLegacyCameraModal && (
        <React.Suspense fallback={null}>
          <CameraCaptureModal
            isOpen={showLegacyCameraModal}
            title="AI Food Snap Camera"
            defaultFacingMode="environment"
            onClose={() => setShowLegacyCameraModal(false)}
            onCapture={(result) => {
              setAnalyzerImageName(result.file.name || "camera_meal.jpg");
              setAnalyzerImage({ data: result.base64, mimeType: result.mimeType });
              setAnalyzerError("");
            }}
          />
        </React.Suspense>
      )}
    </ModuleShell>
  );
}
