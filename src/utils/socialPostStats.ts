import type { CommunityPost } from "../types";

export const WORKOUT_TYPE_OPTIONS = [
  "Strength",
  "Hypertrophy",
  "Cardio",
  "HIIT",
  "CrossFit",
  "Mobility",
  "Recovery",
  "Nutrition",
  "Progress",
] as const;

export type WorkoutTypeOption = (typeof WORKOUT_TYPE_OPTIONS)[number];

export interface ManualWorkoutStatsInput {
  tonnageKg?: string;
  timeHours?: string;
  timeMinutes?: string;
  calories?: string;
}

export interface ManualPRInput {
  exerciseName: string;
  oneRmKg: string;
}

export interface NormalizedManualStats {
  tonnageKg?: number;
  timeHours?: number;
  timeMinutes?: number;
  totalMinutes?: number;
  calories?: number;
}

export interface NormalizedManualPR {
  exerciseName: string;
  oneRmKg: number;
}

/**
 * Formats numbers with thousands commas while preserving decimals when present.
 * Example: 23500 -> "23,500", 12500.5 -> "12,500.5"
 */
export function formatStatWithCommas(val: number | undefined | null): string {
  if (val === undefined || val === null || !Number.isFinite(val)) return "";
  if (Number.isInteger(val)) {
    return val.toLocaleString("en-US");
  }
  return val.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

/**
 * Formats manually entered hours/minutes into a clean display label ("1h 10m", "45m", "2h").
 */
export function formatManualTimeLabel(stats?: {
  timeHours?: number;
  timeMinutes?: number;
  totalMinutes?: number;
}): string {
  if (!stats) return "";
  let total = 0;
  if (typeof stats.totalMinutes === "number" && Number.isFinite(stats.totalMinutes) && stats.totalMinutes > 0) {
    total = Math.round(stats.totalMinutes);
  } else {
    const h = Math.max(0, Math.floor(Number(stats.timeHours) || 0));
    const m = Math.max(0, Math.floor(Number(stats.timeMinutes) || 0));
    total = h * 60 + m;
  }
  if (total <= 0) return "";
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (hours > 0 && mins > 0) return `${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h`;
  return `${mins}m`;
}

/**
 * Formats a post date as "Today", "Yesterday", or short local date ("Dec 28").
 */
export function formatFeedRelativeDate(iso?: string): string {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startPost = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
  const dayDiff = Math.round((startToday - startPost) / 86400000);
  if (dayDiff === 0) return "Today";
  if (dayDiff === 1) return "Yesterday";
  if (dayDiff > 1 && dayDiff < 7) return `${dayDiff}d ago`;
  return dt.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/**
 * Validates and normalizes user-entered manual workout stats verbatim.
 * Never auto-calculates or overwrites missing stats.
 */
export function validateAndNormalizeManualStats(
  input: ManualWorkoutStatsInput
): { ok: boolean; error?: string; stats?: NormalizedManualStats } {
  const result: NormalizedManualStats = {};

  const rawTonnage = (input.tonnageKg ?? "").trim();
  if (rawTonnage !== "") {
    if (!/^\d+(\.\d+)?$/.test(rawTonnage)) {
      return { ok: false, error: "Tonnage must be a valid non-negative number." };
    }
    const num = Number(rawTonnage);
    if (!Number.isFinite(num) || num < 0) {
      return { ok: false, error: "Tonnage cannot be negative." };
    }
    if (num > 0) {
      result.tonnageKg = Math.round(num * 100) / 100;
    }
  }

  const rawHours = (input.timeHours ?? "").trim();
  const rawMinutes = (input.timeMinutes ?? "").trim();
  let hoursVal = 0;
  let minsVal = 0;

  if (rawHours !== "") {
    if (!/^\d+$/.test(rawHours)) {
      return { ok: false, error: "Hours must be a whole non-negative number." };
    }
    hoursVal = parseInt(rawHours, 10);
    if (hoursVal < 0 || hoursVal > 48) {
      return { ok: false, error: "Hours must be between 0 and 48." };
    }
  }

  if (rawMinutes !== "") {
    if (!/^\d+$/.test(rawMinutes)) {
      return { ok: false, error: "Minutes must be a whole number between 0 and 59." };
    }
    minsVal = parseInt(rawMinutes, 10);
    if (minsVal < 0 || minsVal > 59) {
      return { ok: false, error: "Minutes must be between 0 and 59." };
    }
  }

  const totalMin = hoursVal * 60 + minsVal;
  if (totalMin > 0) {
    result.timeHours = hoursVal;
    result.timeMinutes = minsVal;
    result.totalMinutes = totalMin;
  }

  const rawCalories = (input.calories ?? "").trim();
  if (rawCalories !== "") {
    if (!/^\d+$/.test(rawCalories)) {
      return { ok: false, error: "Calories must be a whole non-negative number." };
    }
    const cal = parseInt(rawCalories, 10);
    if (!Number.isFinite(cal) || cal < 0) {
      return { ok: false, error: "Calories cannot be negative." };
    }
    if (cal > 0) {
      result.calories = cal;
    }
  }

  return {
    ok: true,
    stats: Object.keys(result).length > 0 ? result : undefined,
  };
}

/**
 * Validates and normalizes optional personal record entries.
 */
export function validateAndNormalizeManualPRs(
  rows: ManualPRInput[]
): { ok: boolean; error?: string; prs: NormalizedManualPR[] } {
  const prs: NormalizedManualPR[] = [];
  for (const row of rows) {
    const name = row.exerciseName.trim();
    const rawKg = row.oneRmKg.trim();
    if (!name && !rawKg) continue;
    if (!name) {
      return { ok: false, error: "Enter an exercise name for each personal record.", prs: [] };
    }
    if (!rawKg || !/^\d+(\.\d+)?$/.test(rawKg)) {
      return { ok: false, error: `Enter a valid non-negative 1RM weight for ${name}.`, prs: [] };
    }
    const kg = Number(rawKg);
    if (!Number.isFinite(kg) || kg <= 0) {
      return { ok: false, error: `1RM weight for ${name} must be greater than 0.`, prs: [] };
    }
    prs.push({
      exerciseName: name.slice(0, 80),
      oneRmKg: Math.round(kg * 100) / 100,
    });
  }
  return { ok: true, prs };
}

export function isSamplePost(post: CommunityPost): boolean {
  return String(post.id || "").startsWith("sample_");
}

/**
 * Placeholder showcase posts shown only when no live Firestore posts exist yet.
 * Never overwrites real posts or writes fake records to Firestore.
 */
export function buildSampleShowcasePosts(): CommunityPost[] {
  const now = Date.now();
  return [
    {
      id: "sample_pr_1",
      userId: "sample_user_1",
      userDisplayName: "Marcus Cole",
      userUsername: "marcus_lifts",
      userPhotoUrl: "https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?w=200&q=80",
      userEmail: "",
      authorVerified: true,
      authorTier: "premium",
      authorBadgeTitle: "IRON TITAN",
      authorBadgeVariant: "gold",
      authorStreakDays: 24,
      title: "Heavy Upper Pull & Back Day",
      content: "Locked in on form today and finally moved past my old plateau on deadlifts. Consistency pays off every single week.",
      category: "Workout Result",
      workoutType: "Strength",
      mediaType: "image",
      imageUrl: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=1080&q=85",
      mediaUrls: [
        "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=1080&q=85",
        "https://images.unsplash.com/photo-1583454110551-21f2fa2afe61?w=1080&q=85",
      ],
      mediaItems: [
        { url: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=1080&q=85", type: "image" },
        { url: "https://images.unsplash.com/photo-1583454110551-21f2fa2afe61?w=1080&q=85", type: "image" },
      ],
      manualStats: {
        tonnageKg: 12500,
        timeHours: 1,
        timeMinutes: 10,
        totalMinutes: 70,
        calories: 380,
      },
      manualPRs: [
        { exerciseName: "Barbell Deadlift", oneRmKg: 185 },
        { exerciseName: "Weighted Pull-Up", oneRmKg: 112.5 },
      ],
      likeCount: 142,
      commentCount: 18,
      sharesCount: 7,
      likes: [],
      likedByPreview: [
        { name: "elena_fit", avatarUrl: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100&q=80" },
        { name: "devon_k", avatarUrl: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&q=80" },
        { name: "nina_r", avatarUrl: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=100&q=80" },
      ],
      comments: [],
      visibility: "public",
      status: "active",
      createdAt: new Date(now - 2 * 3600 * 1000).toISOString(),
    },
    {
      id: "sample_pr_2",
      userId: "sample_user_2",
      userDisplayName: "Elena Brooks",
      userUsername: "elena_moves",
      userPhotoUrl: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=200&q=80",
      userEmail: "",
      authorVerified: true,
      authorBadgeTitle: "SILVER ATHLETE",
      authorBadgeVariant: "silver",
      authorStreakDays: 14,
      title: "Glutes & Lower Body Hypertrophy",
      content: "Slow eccentrics and full pauses at the bottom. Legs were shaking walking out to the car.",
      category: "Progress Picture",
      workoutType: "Hypertrophy",
      mediaType: "image",
      imageUrl: "https://images.unsplash.com/photo-1518611012118-696072aa579a?w=1080&q=85",
      mediaUrls: ["https://images.unsplash.com/photo-1518611012118-696072aa579a?w=1080&q=85"],
      mediaItems: [{ url: "https://images.unsplash.com/photo-1518611012118-696072aa579a?w=1080&q=85", type: "image" }],
      manualStats: {
        tonnageKg: 23500,
        timeHours: 0,
        timeMinutes: 55,
        totalMinutes: 55,
        calories: 420,
      },
      manualPRs: [{ exerciseName: "Hip Thrust", oneRmKg: 140 }],
      likeCount: 94,
      commentCount: 9,
      sharesCount: 4,
      likes: [],
      likedByPreview: [
        { name: "marcus_lifts", avatarUrl: "https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?w=100&q=80" },
        { name: "troy_runs", avatarUrl: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100&q=80" },
        { name: "nina_r", avatarUrl: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=100&q=80" },
      ],
      comments: [],
      visibility: "public",
      status: "active",
      createdAt: new Date(now - 26 * 3600 * 1000).toISOString(),
    },
  ];
}
