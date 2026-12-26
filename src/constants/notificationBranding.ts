export type NotificationCategoryKey =
  | "hydration"
  | "workout"
  | "nutrition"
  | "cardio"
  | "dailyHabit"
  | "challenge"
  | "progress";

export type NotificationFrequency = "daily" | "weekdays" | "weekends" | "custom" | "weekly";

export interface CategoryReminderSchedule {
  enabled: boolean;
  time: string; // HH:mm 24h
  frequency: NotificationFrequency;
  days: number[]; // 0=Sun..6=Sat
  soundEnabled: boolean;
}

export interface BrandedCategoryMeta {
  key: NotificationCategoryKey;
  legacyKeys?: string[];
  label: string;
  title: string;
  body: string;
  defaultTime: string;
  channelId: string;
  channelName: string;
  channelDescription: string;
  url: string;
  freeFallbackUrl: string;
  actionTitle: string;
  nativeChannelNumericBase: number;
}

export const APP_NOTIFICATION_BRAND = "ALEXFITNESSHUB";
export const APP_NOTIFICATION_ICON = "/icons/icon-192.png";
export const APP_NOTIFICATION_BADGE = "/favicon.png";
export const APP_NOTIFICATION_COLOR = "#E53935";

export const BRANDED_NOTIFICATION_CATEGORIES: Record<NotificationCategoryKey, BrandedCategoryMeta> = {
  hydration: {
    key: "hydration",
    legacyKeys: ["water", "hydration"],
    label: "Water reminders",
    title: "WATER REMINDER",
    body: "Time to hydrate. Keep up with your daily water goal.",
    defaultTime: "10:00",
    channelId: "afh_water",
    channelName: "Water Reminders",
    channelDescription: "Daily hydration alerts from ALEXFITNESSHUB",
    url: "/progress-tracker?tab=hydration",
    freeFallbackUrl: "/progress-tracker?tab=hydration",
    actionTitle: "Log Water",
    nativeChannelNumericBase: 4200
  },
  workout: {
    key: "workout",
    legacyKeys: ["workout"],
    label: "Workout reminders",
    title: "WORKOUT REMINDER",
    body: "Your scheduled workout is ready. Open ALEXFITNESSHUB.",
    defaultTime: "08:00",
    channelId: "afh_workout",
    channelName: "Workout Reminders",
    channelDescription: "Scheduled workout session reminders from ALEXFITNESSHUB",
    url: "/challenges",
    freeFallbackUrl: "/free-workout",
    actionTitle: "Start Workout",
    nativeChannelNumericBase: 4100
  },
  nutrition: {
    key: "nutrition",
    legacyKeys: ["meal", "nutrition"],
    label: "Meal reminders",
    title: "MEAL REMINDER",
    body: "It's time for your scheduled meal.",
    defaultTime: "13:00",
    channelId: "afh_meal",
    channelName: "Meal Reminders",
    channelDescription: "Meal and nutrition logging alerts from ALEXFITNESSHUB",
    url: "/nutrition",
    freeFallbackUrl: "/progress-tracker",
    actionTitle: "Open Meals",
    nativeChannelNumericBase: 4300
  },
  cardio: {
    key: "cardio",
    legacyKeys: ["cardio"],
    label: "Cardio reminders",
    title: "CARDIO REMINDER",
    body: "Your cardio session is waiting. Start tracking your activity.",
    defaultTime: "17:00",
    channelId: "afh_cardio",
    channelName: "Cardio Reminders",
    channelDescription: "Cardio Center activity reminders from ALEXFITNESSHUB",
    url: "/cardio",
    freeFallbackUrl: "/cardio",
    actionTitle: "Open Cardio",
    nativeChannelNumericBase: 4400
  },
  dailyHabit: {
    key: "dailyHabit",
    legacyKeys: ["daily_habit", "dailyHabit", "motivation"],
    label: "Daily habit reminders",
    title: "DAILY HABIT REMINDER",
    body: "Check your daily habits and update your progress.",
    defaultTime: "20:00",
    channelId: "afh_daily_habit",
    channelName: "Daily Habit Reminders",
    channelDescription: "Daily habit checklist reminders from ALEXFITNESSHUB",
    url: "/daily-habit-tracker",
    freeFallbackUrl: "/daily-habit-tracker",
    actionTitle: "Check Habits",
    nativeChannelNumericBase: 4500
  },
  challenge: {
    key: "challenge",
    legacyKeys: ["challenge", "challenges"],
    label: "Challenge reminders",
    title: "CHALLENGE REMINDER",
    body: "Your challenge day is active. Keep your streak moving in ALEXFITNESSHUB.",
    defaultTime: "09:00",
    channelId: "afh_challenge",
    channelName: "Challenge Reminders",
    channelDescription: "Fitness challenge streak reminders from ALEXFITNESSHUB",
    url: "/challenges",
    freeFallbackUrl: "/free-workout",
    actionTitle: "Open Challenge",
    nativeChannelNumericBase: 4600
  },
  progress: {
    key: "progress",
    legacyKeys: ["progress"],
    label: "Progress reminders",
    title: "PROGRESS REMINDER",
    body: "Log your progress check-in and review your weekly momentum.",
    defaultTime: "19:00",
    channelId: "afh_progress",
    channelName: "Progress Reminders",
    channelDescription: "Weekly and daily progress check-ins from ALEXFITNESSHUB",
    url: "/progress-tracker",
    freeFallbackUrl: "/progress-tracker",
    actionTitle: "View Progress",
    nativeChannelNumericBase: 4700
  }
};

export const ANNOUNCEMENT_ANDROID_CHANNEL = {
  id: "afh_announcements",
  name: "ALEXFITNESSHUB Updates",
  description: "Coaching announcements and important platform notices",
  importance: 4 as const
};

export function resolveBrandedCategory(rawCategory?: string): BrandedCategoryMeta {
  const normalized = String(rawCategory || "").trim().toLowerCase();
  if (normalized === "water" || normalized === "hydration") {
    return BRANDED_NOTIFICATION_CATEGORIES.hydration;
  }
  if (normalized === "meal" || normalized === "nutrition") {
    return BRANDED_NOTIFICATION_CATEGORIES.nutrition;
  }
  if (normalized === "cardio") {
    return BRANDED_NOTIFICATION_CATEGORIES.cardio;
  }
  if (normalized === "dailyhabit" || normalized === "daily_habit" || normalized === "motivation" || normalized === "habit") {
    return BRANDED_NOTIFICATION_CATEGORIES.dailyHabit;
  }
  if (normalized === "challenge" || normalized === "challenges") {
    return BRANDED_NOTIFICATION_CATEGORIES.challenge;
  }
  if (normalized === "progress") {
    return BRANDED_NOTIFICATION_CATEGORIES.progress;
  }
  return BRANDED_NOTIFICATION_CATEGORIES.workout;
}

export function getAndroidChannelIdForCategory(rawCategory?: string): string {
  const norm = String(rawCategory || "").trim().toLowerCase();
  if (norm === "announcements" || norm === "announcement" || norm === "test") {
    return ANNOUNCEMENT_ANDROID_CHANNEL.id;
  }
  return resolveBrandedCategory(rawCategory).channelId;
}

export function buildDefaultCategorySchedules(): Record<NotificationCategoryKey, CategoryReminderSchedule> {
  return {
    hydration: { enabled: true, time: "10:00", frequency: "daily", days: [0, 1, 2, 3, 4, 5, 6], soundEnabled: true },
    workout: { enabled: true, time: "08:00", frequency: "weekdays", days: [1, 2, 3, 4, 5, 6], soundEnabled: true },
    nutrition: { enabled: true, time: "13:00", frequency: "daily", days: [0, 1, 2, 3, 4, 5, 6], soundEnabled: true },
    cardio: { enabled: true, time: "17:00", frequency: "custom", days: [1, 3, 5], soundEnabled: true },
    dailyHabit: { enabled: true, time: "20:00", frequency: "daily", days: [0, 1, 2, 3, 4, 5, 6], soundEnabled: true },
    challenge: { enabled: true, time: "09:00", frequency: "daily", days: [1, 2, 3, 4, 5, 6], soundEnabled: true },
    progress: { enabled: true, time: "19:00", frequency: "weekly", days: [0], soundEnabled: true }
  };
}
